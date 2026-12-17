/**
 * 量子五子棋联机通信层（双传输支持）
 * - 模式 1：免服务器 P2P（基于 PeerJS / WebRTC，GitHub Pages 开箱即用）
 * - 模式 2：自建 WebSocket 服务器（ws:// 或 wss://，内网/弱网 100% 稳定）
 */
(function (global) {
  const ROOM_LETTERS = "ABCDEFGHJKLMNPQRSTUVWXYZ";
  const ROOM_DIGITS = "23456789";
  const ROOM_ALPHABET = ROOM_LETTERS + ROOM_DIGITS;
  const PEER_PREFIX = "qgomoku-v1-";

  const ICE_SERVERS = [
    { urls: "stun:stun.miwifi.com:3478" },
    { urls: "stun:stun.qq.com:3478" },
    { urls: "stun:stun.cloudflare.com:3478" },
    { urls: "stun:stun.l.google.com:19302" },
    { urls: "stun:stun1.l.google.com:19302" },
  ];

  function generateRoomCode() {
    const chars = [];
    // 保证 5 位房间号包含大写字母与数字
    chars.push(ROOM_LETTERS[Math.floor(Math.random() * ROOM_LETTERS.length)]);
    chars.push(ROOM_DIGITS[Math.floor(Math.random() * ROOM_DIGITS.length)]);
    for (let i = 0; i < 3; i++) {
      chars.push(ROOM_ALPHABET[Math.floor(Math.random() * ROOM_ALPHABET.length)]);
    }
    // Fisher-Yates 洗牌
    for (let i = chars.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [chars[i], chars[j]] = [chars[j], chars[i]];
    }
    return chars.join("");
  }

  function normalizeRoomCode(raw) {
    return String(raw || "")
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, "")
      .slice(0, 5);
  }

  function isValidRoomCode(code) {
    return /^[A-Z0-9]{5}$/.test(code);
  }

  class QuantumNetClient {
    constructor() {
      this.transport = "p2p"; // 'p2p' | 'ws'
      this.wsUrl = "";
      this.role = null; // 'host' | 'guest'
      this.roomCode = null;
      this.myColor = null; // 'B' | 'W'
      this.connected = false;
      this.inRoom = false;

      // 房主建房偏好
      this.hostOptions = { size: 15, hostSide: "B" };

      // 底层连接句柄
      this.peer = null;
      this.conn = null;
      this.ws = null;
      this.connectTimer = null;
      this.heartbeatTimer = null;

      // 事件回调集合
      this.handlers = {};
      // 由 app.js 注入，供 P2P 房主生成权威随机坍缩盘面
      this.collapseGenerator = null;
    }

    on(event, fn) {
      this.handlers[event] = fn;
    }

    emit(event, payload) {
      if (typeof this.handlers[event] === "function") {
        this.handlers[event](payload);
      }
    }

    setTransport(transport, wsUrl = "") {
      this.transport = transport === "ws" ? "ws" : "p2p";
      if (wsUrl !== undefined) {
        this.wsUrl = String(wsUrl || "").trim();
      }
    }

    buildShareUrl(code = this.roomCode) {
      const url = new URL(window.location.href);
      url.search = "";
      url.hash = "";
      url.searchParams.set("room", code);
      if (this.transport === "ws" && this.wsUrl) {
        // 仅当不是同源默认 /ws 时才附带 ws 参数
        const sameOriginWs = this.getDefaultSameOriginWsUrl();
        if (this.wsUrl !== sameOriginWs) {
          url.searchParams.set("ws", this.wsUrl);
        }
      }
      return url.toString();
    }

    getDefaultSameOriginWsUrl() {
      if (!window.location.host) return "";
      const proto = window.location.protocol === "https:" ? "wss:" : "ws:";
      return `${proto}//${window.location.host}/ws`;
    }

    /** 探测当前页面是否由自带的 Node.js 联机服务端托管 */
    async detectSelfHostedServer() {
      if (
        window.location.protocol !== "http:" &&
        window.location.protocol !== "https:"
      ) {
        return null;
      }
      try {
        const res = await fetch("/api/config", { cache: "no-store" });
        if (!res.ok) return null;
        const data = await res.json();
        if (data && data.wsServer) {
          return this.getDefaultSameOriginWsUrl();
        }
      } catch (_) {
        // 静态托管（如 GitHub Pages）没有 /api/config，静默忽略
      }
      return null;
    }

    disconnect(silent = false) {
      const wasInRoom = this.inRoom;
      if (this.connectTimer) {
        clearTimeout(this.connectTimer);
        this.connectTimer = null;
      }
      if (this.heartbeatTimer) {
        clearInterval(this.heartbeatTimer);
        this.heartbeatTimer = null;
      }
      if (this.conn) {
        try {
          if (this.conn.open) this.conn.send({ type: "leave" });
          this.conn.close();
        } catch (_) {}
        this.conn = null;
      }
      if (this.peer) {
        try {
          this.peer.destroy();
        } catch (_) {}
        this.peer = null;
      }
      if (this.ws) {
        try {
          this.ws.onclose = null;
          this.ws.close();
        } catch (_) {}
        this.ws = null;
      }

      this.role = null;
      this.roomCode = null;
      this.myColor = null;
      this.connected = false;
      this.inRoom = false;

      if (!silent && wasInRoom) {
        this.emit("disconnected", { reason: "已主动离开房间" });
      }
    }

    // ==================== 创建房间 ====================
    createRoom(options = {}) {
      this.disconnect(true);
      this.hostOptions = {
        size: options.size === 19 ? 19 : 15,
        hostSide: options.hostSide || "B", // 'B' | 'W' | 'random'
      };
      this.role = "host";

      if (this.transport === "ws") {
        this._wsCreateRoom();
      } else {
        this._p2pCreateRoom(0);
      }
    }

    // ==================== 加入房间 ====================
    joinRoom(rawCode) {
      const code = normalizeRoomCode(rawCode);
      if (!isValidRoomCode(code)) {
        this.emit("error", { message: "请输入 5 位大写字母和数字组合的房间号" });
        return;
      }
      this.disconnect(true);
      this.role = "guest";
      this.roomCode = code;

      if (this.transport === "ws") {
        this._wsJoinRoom(code);
      } else {
        this._p2pJoinRoom(code);
      }
    }

    // ==================== 游戏动作发送 ====================
    sendPlace(r, c, prob) {
      this._send({ type: "place", r, c, prob });
    }

    sendEndTurn() {
      this._send({ type: "end_turn" });
    }

    sendObserveRequest() {
      if (this.transport === "p2p") {
        if (this.role === "host") {
          // 房主直接权威抽签并下发结果
          if (typeof this.collapseGenerator === "function") {
            const collapsed = this.collapseGenerator();
            if (collapsed) {
              this._send({ type: "observe_result", collapsed });
              this.emit("observe_result", { collapsed });
            }
          }
        } else {
          // 客机请求房主权威抽签
          this._send({ type: "observe_request" });
        }
      } else {
        // WS 模式由服务端权威抽签并广播给双方
        this._send({ type: "observe" });
      }
    }

    sendRestore() {
      this._send({ type: "restore" });
    }

    sendRematch(swapColors = true) {
      if (this.transport === "p2p") {
        if (this.role === "host") {
          const nextHostColor = swapColors
            ? this.myColor === "B"
              ? "W"
              : "B"
            : this.myColor;
          const nextGuestColor = nextHostColor === "B" ? "W" : "B";
          this.myColor = nextHostColor;
          this._send({
            type: "game_start",
            code: this.roomCode,
            size: this.hostOptions.size,
            hostColor: nextHostColor,
            guestColor: nextGuestColor,
            isRematch: true,
          });
          this.emit("game_start", {
            code: this.roomCode,
            size: this.hostOptions.size,
            myColor: nextHostColor,
            role: "host",
            isRematch: true,
          });
        } else {
          this._send({ type: "rematch_request", swapColors });
        }
      } else {
        this._send({ type: "rematch", swapColors });
      }
    }

    sendEmote(text) {
      this._send({ type: "emote", text });
    }

    _send(msg) {
      if (this.transport === "p2p") {
        if (this.conn && this.conn.open) {
          this.conn.send(msg);
        }
      } else if (this.ws && this.ws.readyState === WebSocket.OPEN) {
        this.ws.send(JSON.stringify(msg));
      }
    }

    // ==================== PeerJS P2P 实现 ====================
    _ensurePeerJS() {
      if (typeof global.Peer !== "function") {
        this.emit("error", {
          message:
            "P2P 组件未加载成功，请检查网络或切换至「自建 WebSocket 服务器」模式。",
        });
        return false;
      }
      return true;
    }

    _p2pCreateRoom(attempt) {
      if (!this._ensurePeerJS()) return;
      if (attempt > 5) {
        this.emit("error", { message: "生成房间号失败，请重试。" });
        return;
      }

      const code = generateRoomCode();
      this.roomCode = code;
      this.emit("status", { message: "正在连接 P2P 信令网络，创建房间…" });

      const peer = new global.Peer(PEER_PREFIX + code, {
        debug: 0,
        config: { iceServers: ICE_SERVERS },
      });
      this.peer = peer;

      this.connectTimer = setTimeout(() => {
        if (!this.inRoom) {
          this.disconnect(true);
          this.emit("error", {
            message:
              "连接公共 P2P 信令超时。如当前网络限制 WebRTC，可切换至「自建 WebSocket 服务器」。",
          });
        }
      }, 15000);

      peer.on("open", () => {
        clearTimeout(this.connectTimer);
        this.connectTimer = null;
        this.inRoom = true;
        this.emit("room_created", {
          code,
          shareUrl: this.buildShareUrl(code),
          transport: "p2p",
        });
      });

      peer.on("connection", (incoming) => {
        if (this.conn && this.conn.open) {
          incoming.on("open", () => {
            incoming.send({ type: "room_full" });
            setTimeout(() => incoming.close(), 200);
          });
          return;
        }
        this._attachP2PConn(incoming);
      });

      peer.on("error", (err) => {
        if (err && err.type === "unavailable-id") {
          peer.destroy();
          this.peer = null;
          this._p2pCreateRoom(attempt + 1);
          return;
        }
        clearTimeout(this.connectTimer);
        this.disconnect(true);
        this.emit("error", {
          message: this._friendlyPeerError(err),
        });
      });
    }

    _p2pJoinRoom(code) {
      if (!this._ensurePeerJS()) return;
      this.emit("status", { message: `正在加入房间 ${code}…` });

      const peer = new global.Peer(undefined, {
        debug: 0,
        config: { iceServers: ICE_SERVERS },
      });
      this.peer = peer;

      this.connectTimer = setTimeout(() => {
        if (!this.connected) {
          this.disconnect(true);
          this.emit("error", {
            message: `加入房间 ${code} 超时，请核对房间号或确认房主在线（若受 NAT 限制可改用自建 WebSocket 服务器）。`,
          });
        }
      }, 16000);

      peer.on("open", () => {
        const conn = peer.connect(PEER_PREFIX + code, { reliable: true });
        this._attachP2PConn(conn);
      });

      peer.on("error", (err) => {
        clearTimeout(this.connectTimer);
        this.disconnect(true);
        this.emit("error", {
          message: this._friendlyPeerError(err, code),
        });
      });
    }

    _attachP2PConn(conn) {
      this.conn = conn;

      conn.on("open", () => {
        clearTimeout(this.connectTimer);
        this.connectTimer = null;
        this.connected = true;
        this.inRoom = true;

        if (this.role === "guest") {
          conn.send({ type: "hello" });
        }

        // 启动心跳检测
        if (this.heartbeatTimer) clearInterval(this.heartbeatTimer);
        this.heartbeatTimer = setInterval(() => {
          if (this.conn && this.conn.open) {
            this.conn.send({ type: "ping" });
          }
        }, 8000);
      });

      conn.on("data", (msg) => {
        if (!msg || typeof msg !== "object") return;
        if (msg.type === "ping" || msg.type === "pong") return;

        if (msg.type === "room_full") {
          this.disconnect(true);
          this.emit("error", { message: "该房间已满（2/2 人），无法加入。" });
          return;
        }

        if (msg.type === "hello" && this.role === "host") {
          const hostSide = this.hostOptions.hostSide;
          const hostColor =
            hostSide === "random"
              ? Math.random() < 0.5
                ? "B"
                : "W"
              : hostSide;
          const guestColor = hostColor === "B" ? "W" : "B";
          this.myColor = hostColor;

          conn.send({
            type: "game_start",
            code: this.roomCode,
            size: this.hostOptions.size,
            hostColor,
            guestColor,
            isRematch: false,
          });
          this.emit("game_start", {
            code: this.roomCode,
            size: this.hostOptions.size,
            myColor: hostColor,
            role: "host",
            isRematch: false,
          });
          return;
        }

        if (msg.type === "game_start" && this.role === "guest") {
          this.myColor = msg.guestColor;
          this.emit("game_start", {
            code: msg.code || this.roomCode,
            size: msg.size,
            myColor: msg.guestColor,
            role: "guest",
            isRematch: Boolean(msg.isRematch),
          });
          return;
        }

        if (msg.type === "observe_request" && this.role === "host") {
          if (typeof this.collapseGenerator === "function") {
            const collapsed = this.collapseGenerator();
            if (collapsed) {
              conn.send({ type: "observe_result", collapsed });
              this.emit("observe_result", { collapsed });
            }
          }
          return;
        }

        if (msg.type === "observe_result") {
          this.emit("observe_result", { collapsed: msg.collapsed });
          return;
        }

        if (msg.type === "rematch_request") {
          this.emit("rematch_request", { swapColors: msg.swapColors !== false });
          return;
        }

        if (msg.type === "leave") {
          this.connected = false;
          this.emit("peer_disconnected", { message: "对手已离开房间。" });
          return;
        }

        this.emit("peer_action", msg);
      });

      conn.on("close", () => {
        if (this.connected) {
          this.connected = false;
          this.emit("peer_disconnected", { message: "与对手的连接已断开。" });
        }
      });

      conn.on("error", () => {
        if (this.connected) {
          this.connected = false;
          this.emit("peer_disconnected", { message: "联机通道异常断开。" });
        }
      });
    }

    _friendlyPeerError(err, code = "") {
      const t = err && err.type ? err.type : "";
      if (t === "peer-unavailable") {
        return `未找到房间 ${code}，请确认房间号正确且房主正在等待。`;
      }
      if (t === "network" || t === "server-error" || t === "socket-error") {
        return "无法连接 P2P 信令服务器，请检查网络或切换至「自建 WebSocket 服务器」。";
      }
      return `联机失败（${t || "未知错误"}），请重试或改用自建服务器。`;
    }

    // ==================== WebSocket 服务端模式实现 ====================
    _validateWsUrl() {
      let url = this.wsUrl;
      if (!url) {
        url = this.getDefaultSameOriginWsUrl();
      }
      if (!/^wss?:\/\/.+/i.test(url)) {
        this.emit("error", {
          message: "请输入有效的 WebSocket 地址（以 ws:// 或 wss:// 开头）。",
        });
        return null;
      }
      if (
        window.location.protocol === "https:" &&
        url.toLowerCase().startsWith("ws://") &&
        !/^ws:\/\/(localhost|127\.0\.0\.1)/i.test(url)
      ) {
        this.emit("error", {
          message:
            "当前页面为 HTTPS，浏览器要求联机服务器使用加密的 wss:// 地址（或直接从您的服务器访问页面）。",
        });
        return null;
      }
      return url;
    }

    _wsOpen(onOpenCallback) {
      const url = this._validateWsUrl();
      if (!url) return;

      this.emit("status", { message: `正在连接服务器 ${url}…` });
      let ws;
      try {
        ws = new WebSocket(url);
      } catch (_) {
        this.emit("error", { message: "无法创建 WebSocket 连接，请检查地址格式。" });
        return;
      }
      this.ws = ws;

      this.connectTimer = setTimeout(() => {
        if (ws.readyState !== WebSocket.OPEN) {
          try { ws.close(); } catch (_) {}
          this.emit("error", { message: `连接服务器超时：${url}` });
        }
      }, 10000);

      ws.onopen = () => {
        clearTimeout(this.connectTimer);
        this.connectTimer = null;
        if (this.heartbeatTimer) clearInterval(this.heartbeatTimer);
        this.heartbeatTimer = setInterval(() => {
          if (this.ws && this.ws.readyState === WebSocket.OPEN) {
            this.ws.send(JSON.stringify({ type: "ping" }));
          }
        }, 15000);
        onOpenCallback(ws);
      };

      ws.onmessage = (ev) => {
        let msg;
        try {
          msg = JSON.parse(ev.data);
        } catch (_) {
          return;
        }
        if (!msg || msg.type === "pong") return;

        if (msg.type === "room_created") {
          this.roomCode = msg.code;
          this.inRoom = true;
          this.emit("room_created", {
            code: msg.code,
            shareUrl: this.buildShareUrl(msg.code),
            transport: "ws",
          });
        } else if (msg.type === "game_start") {
          this.roomCode = msg.code;
          this.myColor = msg.myColor;
          this.connected = true;
          this.inRoom = true;
          this.emit("game_start", {
            code: msg.code,
            size: msg.size,
            myColor: msg.myColor,
            role: this.role,
            isRematch: Boolean(msg.isRematch),
          });
        } else if (msg.type === "observe_result") {
          this.emit("observe_result", { collapsed: msg.collapsed });
        } else if (msg.type === "rematch_request") {
          this.emit("rematch_request", { swapColors: msg.swapColors !== false });
        } else if (msg.type === "peer_disconnected") {
          this.connected = false;
          this.emit("peer_disconnected", {
            message: msg.message || "对手已断开连接。",
          });
        } else if (msg.type === "error") {
          this.emit("error", { message: msg.message || "服务器返回错误" });
        } else {
          this.emit("peer_action", msg);
        }
      };

      ws.onerror = () => {
        clearTimeout(this.connectTimer);
        if (!this.inRoom) {
          this.emit("error", { message: `无法连接到服务器 ${url}` });
        }
      };

      ws.onclose = () => {
        clearTimeout(this.connectTimer);
        if (this.heartbeatTimer) {
          clearInterval(this.heartbeatTimer);
          this.heartbeatTimer = null;
        }
        if (this.connected || this.inRoom) {
          this.connected = false;
          this.inRoom = false;
          this.emit("peer_disconnected", { message: "与联机服务器的连接已断开。" });
        }
      };
    }

    _wsCreateRoom() {
      this._wsOpen((ws) => {
        ws.send(
          JSON.stringify({
            type: "create_room",
            size: this.hostOptions.size,
            hostSide: this.hostOptions.hostSide,
          })
        );
      });
    }

    _wsJoinRoom(code) {
      this._wsOpen((ws) => {
        ws.send(JSON.stringify({ type: "join_room", code }));
      });
    }
  }

  global.QuantumNet = {
    Client: QuantumNetClient,
    generateRoomCode,
    normalizeRoomCode,
    isValidRoomCode,
  };
})(window);
