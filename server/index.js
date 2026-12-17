/**
 * 量子五子棋轻量联机服务端（静态托管 + WebSocket 权威房间同步）
 * 运行方式：
 *   cd server && npm install && npm start
 * 环境变量：
 *   PORT=3000  HOST=0.0.0.0
 */
const http = require("http");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const { WebSocketServer } = require("ws");

// 复用前端核心规则引擎作为服务端权威状态机
const engineSandbox = {};
const engineSrc = fs.readFileSync(
  path.join(__dirname, "..", "js", "engine.js"),
  "utf8"
);
new Function("window", engineSrc)(engineSandbox);
const QuantumGomokuEngine = engineSandbox.QuantumGomokuEngine;

const PORT = Number(process.env.PORT || 3000);
const HOST = process.env.HOST || "0.0.0.0";
const PUBLIC_ROOT = path.resolve(__dirname, "..");

const ROOM_LETTERS = "ABCDEFGHJKLMNPQRSTUVWXYZ";
const ROOM_DIGITS = "23456789";
const ROOM_ALPHABET = ROOM_LETTERS + ROOM_DIGITS;

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".ico": "image/x-icon",
};

// rooms: Map<code, Room>
const rooms = new Map();

function generateUniqueRoomCode() {
  for (let tries = 0; tries < 50; tries++) {
    const chars = [
      ROOM_LETTERS[crypto.randomInt(ROOM_LETTERS.length)],
      ROOM_DIGITS[crypto.randomInt(ROOM_DIGITS.length)],
    ];
    for (let i = 0; i < 3; i++) {
      chars.push(ROOM_ALPHABET[crypto.randomInt(ROOM_ALPHABET.length)]);
    }
    for (let i = chars.length - 1; i > 0; i--) {
      const j = crypto.randomInt(i + 1);
      [chars[i], chars[j]] = [chars[j], chars[i]];
    }
    const code = chars.join("");
    if (!rooms.has(code)) return code;
  }
  return null;
}

function sendJson(ws, payload) {
  if (ws && ws.readyState === 1) {
    ws.send(JSON.stringify(payload));
  }
}

function getOtherPlayer(room, ws) {
  if (room.host && room.host.ws === ws) return room.guest;
  if (room.guest && room.guest.ws === ws) return room.host;
  return null;
}

function getPlayer(room, ws) {
  if (room.host && room.host.ws === ws) return room.host;
  if (room.guest && room.guest.ws === ws) return room.guest;
  return null;
}

function removeFromRoom(ws) {
  const code = ws._roomCode;
  if (!code) return;
  ws._roomCode = null;
  const room = rooms.get(code);
  if (!room) return;

  const other = getOtherPlayer(room, ws);
  if (other) {
    sendJson(other.ws, {
      type: "peer_disconnected",
      message: "对手已离开房间。",
    });
    other.ws._roomCode = null;
  }
  rooms.delete(code);
}

// ==================== HTTP 静态文件 & 健康检查 ====================
const server = http.createServer((req, res) => {
  const urlPath = (req.url || "/").split("?")[0];

  if (urlPath === "/health") {
    res.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
    res.end(JSON.stringify({ ok: true, rooms: rooms.size }));
    return;
  }

  if (urlPath === "/api/config") {
    res.writeHead(200, {
      "Content-Type": "application/json; charset=utf-8",
      "Access-Control-Allow-Origin": "*",
    });
    res.end(JSON.stringify({ wsServer: true }));
    return;
  }

  // 仅放行前端静态白名单路径，避免暴露 server/ 或视频等文件
  let rel = urlPath === "/" ? "index.html" : urlPath.replace(/^\/+/, "");
  const allowed =
    rel === "index.html" ||
    rel === "styles.css" ||
    /^js\/[a-zA-Z0-9_-]+\.js$/.test(rel);

  if (!allowed) {
    res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
    res.end("Not Found");
    return;
  }

  const fullPath = path.join(PUBLIC_ROOT, rel);
  fs.readFile(fullPath, (err, data) => {
    if (err) {
      res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
      res.end("Not Found");
      return;
    }
    const ext = path.extname(fullPath);
    res.writeHead(200, {
      "Content-Type": MIME[ext] || "application/octet-stream",
      "Cache-Control": "no-cache",
    });
    res.end(data);
  });
});

// ==================== WebSocket 联机逻辑 ====================
const wss = new WebSocketServer({ server, path: "/ws" });

wss.on("connection", (ws) => {
  ws.isAlive = true;
  ws._roomCode = null;

  ws.on("pong", () => {
    ws.isAlive = true;
  });

  ws.on("message", (raw) => {
    let msg;
    try {
      msg = JSON.parse(String(raw));
    } catch (_) {
      return;
    }
    if (!msg || typeof msg.type !== "string") return;

    if (msg.type === "ping") {
      sendJson(ws, { type: "pong" });
      return;
    }

    if (msg.type === "create_room") {
      removeFromRoom(ws);
      const code = generateUniqueRoomCode();
      if (!code) {
        sendJson(ws, { type: "error", message: "服务器房间数量已满，请稍后再试。" });
        return;
      }
      const size = msg.size === 19 ? 19 : 15;
      const hostSide =
        msg.hostSide === "W" || msg.hostSide === "random" ? msg.hostSide : "B";

      rooms.set(code, {
        code,
        size,
        hostSide,
        host: { ws, color: null },
        guest: null,
        engine: new QuantumGomokuEngine(size),
        createdAt: Date.now(),
      });
      ws._roomCode = code;

      sendJson(ws, { type: "room_created", code });
      return;
    }

    if (msg.type === "join_room") {
      removeFromRoom(ws);
      const code = String(msg.code || "")
        .toUpperCase()
        .replace(/[^A-Z0-9]/g, "")
        .slice(0, 5);
      const room = rooms.get(code);
      if (!room) {
        sendJson(ws, {
          type: "error",
          message: `房间 ${code} 不存在或已关闭，请核对房间号。`,
        });
        return;
      }
      if (room.guest) {
        sendJson(ws, { type: "error", message: "该房间已满（2/2 人）。" });
        return;
      }

      const hostColor =
        room.hostSide === "random"
          ? crypto.randomInt(2) === 0
            ? "B"
            : "W"
          : room.hostSide;
      const guestColor = hostColor === "B" ? "W" : "B";

      room.host.color = hostColor;
      room.guest = { ws, color: guestColor };
      room.engine.reset(room.size);
      ws._roomCode = code;

      sendJson(room.host.ws, {
        type: "game_start",
        code,
        size: room.size,
        myColor: hostColor,
        isRematch: false,
      });
      sendJson(room.guest.ws, {
        type: "game_start",
        code,
        size: room.size,
        myColor: guestColor,
        isRematch: false,
      });
      return;
    }

    // 房间内对局指令
    const room = ws._roomCode ? rooms.get(ws._roomCode) : null;
    if (!room || !room.guest) return;
    const me = getPlayer(room, ws);
    const other = getOtherPlayer(room, ws);
    if (!me || !other) return;

    if (msg.type === "place") {
      if (
        room.engine.phase !== "place" ||
        room.engine.currentPlayer !== me.color
      ) {
        return;
      }
      const placed = room.engine.placeStone(msg.r, msg.c, msg.prob);
      if (placed) {
        sendJson(other.ws, {
          type: "place",
          r: placed.r,
          c: placed.c,
          prob: placed.prob,
        });
      }
      return;
    }

    if (msg.type === "end_turn") {
      if (
        room.engine.phase !== "decide" ||
        room.engine.currentPlayer !== me.color
      ) {
        return;
      }
      if (room.engine.endTurnWithoutObserve()) {
        sendJson(other.ws, { type: "end_turn" });
      }
      return;
    }

    if (msg.type === "observe") {
      if (
        room.engine.phase !== "decide" ||
        room.engine.currentPlayer !== me.color
      ) {
        return;
      }
      // 使用密码学安全随机数在服务端权威生成坍缩结果
      const n = room.engine.size;
      const collapsed = Array.from({ length: n }, () => Array(n).fill(null));
      for (const st of room.engine.moveHistory) {
        const roll = crypto.randomInt(100);
        collapsed[st.r][st.c] = roll < st.prob ? "B" : "W";
      }
      const rec = room.engine.observe(collapsed);
      if (rec) {
        sendJson(room.host.ws, { type: "observe_result", collapsed });
        sendJson(room.guest.ws, { type: "observe_result", collapsed });
      }
      return;
    }

    if (msg.type === "restore") {
      if (room.engine.phase !== "observed") return;
      if (room.engine.restoreQuantumState()) {
        sendJson(other.ws, { type: "restore" });
      }
      return;
    }

    if (msg.type === "rematch") {
      if (room.engine.phase !== "gameover") return;
      const swap = msg.swapColors !== false;
      if (swap) {
        const prevHost = room.host.color;
        room.host.color = room.guest.color;
        room.guest.color = prevHost;
      }
      room.engine.reset(room.size);
      sendJson(room.host.ws, {
        type: "game_start",
        code: room.code,
        size: room.size,
        myColor: room.host.color,
        isRematch: true,
      });
      sendJson(room.guest.ws, {
        type: "game_start",
        code: room.code,
        size: room.size,
        myColor: room.guest.color,
        isRematch: true,
      });
      return;
    }

    if (msg.type === "emote" && typeof msg.text === "string") {
      sendJson(other.ws, { type: "emote", text: msg.text.slice(0, 24) });
    }
  });

  ws.on("close", () => {
    removeFromRoom(ws);
  });
});

// 定时心跳与僵尸房间清理
setInterval(() => {
  wss.clients.forEach((ws) => {
    if (!ws.isAlive) {
      removeFromRoom(ws);
      ws.terminate();
      return;
    }
    ws.isAlive = false;
    ws.ping();
  });
}, 30000);

server.listen(PORT, HOST, () => {
  console.log(`Quantum Gomoku server listening on http://${HOST}:${PORT}`);
  console.log(`WebSocket endpoint: ws://${HOST}:${PORT}/ws`);
});
