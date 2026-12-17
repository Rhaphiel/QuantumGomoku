/**
 * 量子五子棋前端渲染、交互与联机控制器
 */
(function () {
  const canvas = document.getElementById("boardCanvas");
  const ctx = canvas.getContext("2d");

  // UI 元素引用
  const boardFrame = document.getElementById("boardFrame");
  const boardSizeGroup = document.getElementById("boardSizeGroup");
  const collapseFlash = document.getElementById("collapseFlash");
  const toastStack = document.getElementById("toastStack");
  const phasePill = document.getElementById("phasePill");
  const phaseLabel = document.getElementById("phaseLabel");
  const turnPrompt = document.getElementById("turnPrompt");
  const btnUndo = document.getElementById("btnUndo");

  // 联机状态条
  const onlineBar = document.getElementById("onlineBar");
  const connDot = document.getElementById("connDot");
  const onlineRoomPill = document.getElementById("onlineRoomPill");
  const onlineRolePill = document.getElementById("onlineRolePill");
  const onlineTransportPill = document.getElementById("onlineTransportPill");
  const btnLeaveRoom = document.getElementById("btnLeaveRoom");

  // 联机大厅弹窗
  const onlineModal = document.getElementById("onlineModal");
  const btnCloseOnline = document.getElementById("btnCloseOnline");
  const netAlert = document.getElementById("netAlert");
  const lobbyFormView = document.getElementById("lobbyFormView");
  const lobbyWaitingView = document.getElementById("lobbyWaitingView");
  const btnCreateRoom = document.getElementById("btnCreateRoom");
  const inputRoomCode = document.getElementById("inputRoomCode");
  const btnJoinRoom = document.getElementById("btnJoinRoom");
  const p2pNote = document.getElementById("p2pNote");
  const wsConfig = document.getElementById("wsConfig");
  const inputWsUrl = document.getElementById("inputWsUrl");
  const bigRoomCode = document.getElementById("bigRoomCode");
  const btnCopyCode = document.getElementById("btnCopyCode");
  const btnCopyLink = document.getElementById("btnCopyLink");
  const waitingStatusText = document.getElementById("waitingStatusText");
  const btnCancelWait = document.getElementById("btnCancelWait");

  // 底部动作栏
  const dockPlace = document.getElementById("dockPlace");
  const dockPlaceHint = document.getElementById("dockPlaceHint");
  const dockDecide = document.getElementById("dockDecide");
  const dockDecideText = document.getElementById("dockDecideText");
  const dockDecideSub = document.getElementById("dockDecideSub");
  const btnObserve = document.getElementById("btnObserve");
  const observeRemainBadge = document.getElementById("observeRemainBadge");
  const btnEndTurn = document.getElementById("btnEndTurn");

  const dockObserved = document.getElementById("dockObserved");
  const dockObservedTitle = document.getElementById("dockObservedTitle");
  const dockObservedSub = document.getElementById("dockObservedSub");
  const btnPeekQuantum = document.getElementById("btnPeekQuantum");
  const btnRestoreQuantum = document.getElementById("btnRestoreQuantum");

  const dockGameOver = document.getElementById("dockGameOver");
  const dockGameOverText = document.getElementById("dockGameOverText");
  const dockGameOverSub = document.getElementById("dockGameOverSub");
  const btnPeekGameOver = document.getElementById("btnPeekGameOver");
  const btnRestartDock = document.getElementById("btnRestartDock");

  const victoryOverlay = document.getElementById("victoryOverlay");
  const victoryBadge = document.getElementById("victoryBadge");
  const victoryTitle = document.getElementById("victoryTitle");
  const victoryDesc = document.getElementById("victoryDesc");
  const btnInspectBoard = document.getElementById("btnInspectBoard");
  const btnPlayAgain = document.getElementById("btnPlayAgain");

  const cardBlack = document.getElementById("cardBlack");
  const cardWhite = document.getElementById("cardWhite");
  const nameBlack = document.getElementById("nameBlack");
  const nameWhite = document.getElementById("nameWhite");
  const tagBlack = document.getElementById("tagBlack");
  const tagWhite = document.getElementById("tagWhite");
  const chipB90 = document.getElementById("chipB90");
  const chipB70 = document.getElementById("chipB70");
  const chipW10 = document.getElementById("chipW10");
  const chipW30 = document.getElementById("chipW30");
  const obsCountBlack = document.getElementById("obsCountBlack");
  const obsCountWhite = document.getElementById("obsCountWhite");
  const obsPipsBlack = document.getElementById("obsPipsBlack");
  const obsPipsWhite = document.getElementById("obsPipsWhite");

  const toggleProbHelper = document.getElementById("toggleProbHelper");
  const probBody = document.getElementById("probBody");
  const probCaption = document.getElementById("probCaption");
  const barBlack = document.getElementById("barBlack");
  const barNone = document.getElementById("barNone");
  const barWhite = document.getElementById("barWhite");
  const valProbBlack = document.getElementById("valProbBlack");
  const valProbNone = document.getElementById("valProbNone");
  const valProbWhite = document.getElementById("valProbWhite");
  const topLinesEl = document.getElementById("topLines");

  const toggleBetrayers = document.getElementById("toggleBetrayers");
  const toggleCoords = document.getElementById("toggleCoords");
  const moveCounter = document.getElementById("moveCounter");
  const historyList = document.getElementById("historyList");

  const btnSound = document.getElementById("btnSound");
  const btnRules = document.getElementById("btnRules");
  const btnNewGame = document.getElementById("btnNewGame");
  const rulesModal = document.getElementById("rulesModal");
  const btnCloseRules = document.getElementById("btnCloseRules");
  const btnGotIt = document.getElementById("btnGotIt");

  // 应用状态
  const engine = new window.QuantumGomokuEngine(15);
  const net = new window.QuantumNet.Client();

  let gameMode = "pvp"; // 'pvp' | 'ai-white' | 'ai-black' | 'online'
  let prevOfflineMode = "pvp";
  let boardSize = 15;
  let hoverCell = null;
  let highlightedLine = null;
  let peekQuantum = false;
  let gameOverPeek = false;
  let aiBusy = false;
  let aiTimer = null;

  // 联机状态
  let onlineState = {
    active: false,
    connected: false,
    code: null,
    myColor: null,
    role: null,
    shareUrl: "",
    transport: "p2p",
    observingPending: false,
    peerRematchRequested: false,
  };
  let lobbyOptions = {
    size: 15,
    side: "B",
    transport: "p2p",
  };

  // 画布布局参数（逻辑像素）
  const LOGICAL_SIZE = 680;
  let metrics = { pad: 38, cell: 40 };

  function setupCanvasDPI() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = LOGICAL_SIZE * dpr;
    canvas.height = LOGICAL_SIZE * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    recalcMetrics();
  }

  function recalcMetrics() {
    const pad = toggleCoords.checked ? (engine.size === 19 ? 34 : 38) : 24;
    const cell = (LOGICAL_SIZE - pad * 2) / (engine.size - 1);
    metrics = { pad, cell };
  }

  function cellToXY(r, c) {
    return {
      x: metrics.pad + c * metrics.cell,
      y: metrics.pad + r * metrics.cell,
    };
  }

  function xyToCell(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    const lx = ((clientX - rect.left) / rect.width) * LOGICAL_SIZE;
    const ly = ((clientY - rect.top) / rect.height) * LOGICAL_SIZE;
    const c = Math.round((lx - metrics.pad) / metrics.cell);
    const r = Math.round((ly - metrics.pad) / metrics.cell);
    if (r < 0 || r >= engine.size || c < 0 || c >= engine.size) return null;
    const pos = cellToXY(r, c);
    if (Math.hypot(lx - pos.x, ly - pos.y) > metrics.cell * 0.48) return null;
    return { r, c };
  }

  function isAIPlayer(player) {
    return (
      (gameMode === "ai-white" && player === "W") ||
      (gameMode === "ai-black" && player === "B")
    );
  }

  function isOnlineMode() {
    return gameMode === "online" && onlineState.active;
  }

  function isMyTurn() {
    if (isOnlineMode()) {
      return (
        onlineState.connected &&
        !onlineState.observingPending &&
        engine.currentPlayer === onlineState.myColor
      );
    }
    return !aiBusy && !isAIPlayer(engine.currentPlayer);
  }

  function isShowingCollapsed() {
    if (!engine.collapsedGrid) return false;
    if (engine.phase === "observed") return !peekQuantum;
    if (engine.phase === "gameover") return !gameOverPeek;
    return false;
  }

  function showToast(text) {
    const el = document.createElement("div");
    el.className = "board-toast";
    el.textContent = text;
    toastStack.appendChild(el);
    setTimeout(() => {
      el.remove();
    }, 2500);
  }

  function setNetAlert(message, type = "info") {
    if (!message) {
      netAlert.classList.add("hidden");
      netAlert.textContent = "";
      return;
    }
    netAlert.className = `net-alert ${type}`;
    netAlert.textContent = message;
    netAlert.classList.remove("hidden");
  }

  function syncModeButtons(mode) {
    document.querySelectorAll("[data-mode]").forEach((b) => {
      b.classList.toggle("active", b.dataset.mode === mode);
    });
  }

  function syncSizeButtons(size) {
    document.querySelectorAll("[data-size]").forEach((b) => {
      b.classList.toggle("active", Number(b.dataset.size) === size);
    });
  }

  function copyToClipboard(text, btn, doneText) {
    const fallback = () => {
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      try { document.execCommand("copy"); } catch (_) {}
      ta.remove();
    };

    const flash = () => {
      if (!btn) {
        showToast(doneText || "已复制");
        return;
      }
      const orig = btn.textContent;
      btn.textContent = doneText || "已复制 ✓";
      setTimeout(() => {
        btn.textContent = orig;
      }, 1600);
    };

    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(flash).catch(() => {
        fallback();
        flash();
      });
    } else {
      fallback();
      flash();
    }
  }

  // ==================== 棋盘绘制 ====================
  function getStarPoints(size) {
    if (size === 19) {
      return [
        [3, 3], [3, 9], [3, 15],
        [9, 3], [9, 9], [9, 15],
        [15, 3], [15, 9], [15, 15],
      ];
    }
    return [
      [3, 3], [3, 11],
      [7, 7],
      [11, 3], [11, 11],
    ];
  }

  function drawBoard() {
    const n = engine.size;
    const { pad, cell } = metrics;
    const collapsedMode = isShowingCollapsed();

    ctx.clearRect(0, 0, LOGICAL_SIZE, LOGICAL_SIZE);

    if (collapsedMode) {
      const grad = ctx.createLinearGradient(0, 0, LOGICAL_SIZE, LOGICAL_SIZE);
      grad.addColorStop(0, "#e9c487");
      grad.addColorStop(0.5, "#e0b56d");
      grad.addColorStop(1, "#d5a357");
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, LOGICAL_SIZE, LOGICAL_SIZE);
    } else {
      const grad = ctx.createLinearGradient(0, 0, LOGICAL_SIZE, LOGICAL_SIZE);
      grad.addColorStop(0, "#d2e69c");
      grad.addColorStop(0.5, "#c5dd87");
      grad.addColorStop(1, "#b8d477");
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, LOGICAL_SIZE, LOGICAL_SIZE);
    }

    ctx.strokeStyle = collapsedMode
      ? "rgba(92, 58, 18, 0.22)"
      : "rgba(38, 66, 22, 0.22)";
    ctx.lineWidth = 2;
    ctx.strokeRect(1, 1, LOGICAL_SIZE - 2, LOGICAL_SIZE - 2);

    ctx.strokeStyle = collapsedMode ? "#4c3518" : "#2b3b1e";
    ctx.lineWidth = 1.15;
    ctx.beginPath();
    for (let i = 0; i < n; i++) {
      const p = pad + i * cell;
      ctx.moveTo(pad, p);
      ctx.lineTo(pad + (n - 1) * cell, p);
      ctx.moveTo(p, pad);
      ctx.lineTo(p, pad + (n - 1) * cell);
    }
    ctx.stroke();

    ctx.lineWidth = 2;
    ctx.strokeRect(pad, pad, (n - 1) * cell, (n - 1) * cell);

    ctx.fillStyle = collapsedMode ? "#3e2a11" : "#1f2e15";
    for (const [sr, sc] of getStarPoints(n)) {
      const pt = cellToXY(sr, sc);
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, n === 19 ? 3.2 : 3.8, 0, Math.PI * 2);
      ctx.fill();
    }

    if (toggleCoords.checked) {
      ctx.fillStyle = collapsedMode ? "#593d1b" : "#2f4420";
      ctx.font = `700 ${n === 19 ? 11 : 12}px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";

      for (let i = 0; i < n; i++) {
        const colChar = String.fromCharCode(65 + i);
        const rowNum = n === 19 ? String(i) : String(i + 1);
        const pos = pad + i * cell;
        ctx.fillText(colChar, pos, pad * 0.44);
        ctx.fillText(rowNum, pad * 0.44, pos);
      }
    }

    if (!collapsedMode && highlightedLine && highlightedLine.cells.length >= 2) {
      drawLineCapsule(
        highlightedLine.cells,
        highlightedLine.color === "B" ? "#2563eb" : "#dc2626",
        0.26
      );
    }

    if (
      !collapsedMode &&
      hoverCell &&
      engine.phase === "place" &&
      isMyTurn() &&
      engine.canPlace(hoverCell.r, hoverCell.c)
    ) {
      const pt = cellToXY(hoverCell.r, hoverCell.c);
      const prob = engine.getNextProb(engine.currentPlayer);
      ctx.save();
      ctx.globalAlpha = 0.52;
      drawQuantumStone(pt.x, pt.y, cell * 0.44, prob, null);
      ctx.restore();
    }

    const radius = cell * 0.445;
    for (const st of engine.moveHistory) {
      const pt = cellToXY(st.r, st.c);
      const isLast =
        engine.lastMove &&
        engine.lastMove.r === st.r &&
        engine.lastMove.c === st.c;

      if (collapsedMode) {
        const actual = engine.collapsedGrid[st.r][st.c];
        const expected = st.prob >= 50 ? "B" : "W";
        const isBetrayer = actual !== expected;
        drawCollapsedStone(
          pt.x,
          pt.y,
          radius,
          actual,
          st.prob,
          isBetrayer && toggleBetrayers.checked
        );
      } else {
        const ringColor = isLast
          ? st.owner === "B"
            ? "#2563eb"
            : "#dc2626"
          : null;
        drawQuantumStone(pt.x, pt.y, radius, st.prob, ringColor);
      }
    }

    if (collapsedMode && engine.winningLines) {
      for (const line of engine.winningLines.B) {
        drawLineCapsule(line, "#2563eb", 0.14);
      }
      for (const line of engine.winningLines.W) {
        drawLineCapsule(line, "#dc2626", 0.14);
      }
    }
  }

  function drawQuantumStone(x, y, r, prob, ringColor) {
    ctx.save();
    ctx.beginPath();
    ctx.arc(x + 1.2, y + 2, r, 0, Math.PI * 2);
    ctx.fillStyle = "rgba(0, 0, 0, 0.24)";
    ctx.fill();

    const grad = ctx.createRadialGradient(
      x - r * 0.3,
      y - r * 0.32,
      r * 0.1,
      x,
      y,
      r
    );

    let textColor = "#ffffff";
    let strokeColor = "#111111";

    if (prob === 90) {
      grad.addColorStop(0, "#434343");
      grad.addColorStop(0.55, "#171717");
      grad.addColorStop(1, "#050505");
      textColor = "#ffffff";
      strokeColor = "#000000";
    } else if (prob === 70) {
      grad.addColorStop(0, "#757575");
      grad.addColorStop(0.6, "#4d4d4d");
      grad.addColorStop(1, "#353535");
      textColor = "#ffffff";
      strokeColor = "#242424";
    } else if (prob === 30) {
      grad.addColorStop(0, "#e5e5e5");
      grad.addColorStop(0.65, "#bebebe");
      grad.addColorStop(1, "#9a9a9a");
      textColor = "#111111";
      strokeColor = "#666666";
    } else {
      grad.addColorStop(0, "#ffffff");
      grad.addColorStop(0.75, "#f3f3f3");
      grad.addColorStop(1, "#dcdcdc");
      textColor = "#111111";
      strokeColor = "#777777";
    }

    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fillStyle = grad;
    ctx.fill();
    ctx.lineWidth = ringColor ? 3.2 : 1.3;
    ctx.strokeStyle = ringColor || strokeColor;
    ctx.stroke();

    ctx.fillStyle = textColor;
    const fontSize = Math.max(11, Math.round(r * 0.92));
    ctx.font = `800 ${fontSize}px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(String(prob), x, y + 0.6);
    ctx.restore();
  }

  function drawCollapsedStone(x, y, r, color, origProb, showBetrayer) {
    ctx.save();
    ctx.beginPath();
    ctx.arc(x + 1.4, y + 2.2, r, 0, Math.PI * 2);
    ctx.fillStyle = "rgba(0, 0, 0, 0.28)";
    ctx.fill();

    const grad = ctx.createRadialGradient(
      x - r * 0.32,
      y - r * 0.35,
      r * 0.08,
      x,
      y,
      r
    );

    if (color === "B") {
      grad.addColorStop(0, "#525252");
      grad.addColorStop(0.45, "#171717");
      grad.addColorStop(1, "#000000");
    } else {
      grad.addColorStop(0, "#ffffff");
      grad.addColorStop(0.7, "#f4f4f4");
      grad.addColorStop(1, "#d4d4d4");
    }

    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fillStyle = grad;
    ctx.fill();

    if (showBetrayer) {
      ctx.lineWidth = 3.2;
      ctx.strokeStyle = color === "B" ? "#ef4444" : "#2563eb";
      ctx.stroke();

      ctx.fillStyle =
        color === "B" ? "rgba(255, 210, 210, 0.92)" : "rgba(37, 99, 235, 0.9)";
      const fontSize = Math.max(10, Math.round(r * 0.72));
      ctx.font = `800 ${fontSize}px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(String(origProb), x, y + 0.5);
    } else {
      ctx.lineWidth = 1.2;
      ctx.strokeStyle = color === "B" ? "#000000" : "#8b7a62";
      ctx.stroke();
    }

    ctx.restore();
  }

  function drawLineCapsule(cells, strokeColor, fillAlpha) {
    if (!cells || cells.length < 2) return;
    const first = cellToXY(cells[0].r, cells[0].c);
    const last = cellToXY(cells[cells.length - 1].r, cells[cells.length - 1].c);
    const angle = Math.atan2(last.y - first.y, last.x - first.x);
    const len = Math.hypot(last.x - first.x, last.y - first.y);
    const capR = metrics.cell * 0.53;

    ctx.save();
    ctx.translate(first.x, first.y);
    ctx.rotate(angle);

    ctx.beginPath();
    ctx.moveTo(0, -capR);
    ctx.lineTo(len, -capR);
    ctx.arc(len, 0, capR, -Math.PI / 2, Math.PI / 2);
    ctx.lineTo(0, capR);
    ctx.arc(0, 0, capR, Math.PI / 2, (Math.PI * 3) / 2);
    ctx.closePath();

    ctx.fillStyle = strokeColor;
    ctx.globalAlpha = fillAlpha;
    ctx.fill();

    ctx.globalAlpha = 0.92;
    ctx.lineWidth = 3.5;
    ctx.strokeStyle = strokeColor;
    ctx.stroke();
    ctx.restore();
  }

  // ==================== UI 渲染 ====================
  function renderUI() {
    recalcMetrics();
    drawBoard();

    const collapsedMode = isShowingCollapsed();
    const online = isOnlineMode();
    boardFrame.classList.toggle("observed-mode", collapsedMode);

    // 棋盘手势反馈
    canvas.style.cursor =
      engine.phase === "place" && isMyTurn() ? "pointer" : "default";

    // 联机状态条
    if (online) {
      onlineBar.classList.remove("hidden");
      connDot.classList.toggle("offline", !onlineState.connected);
      onlineRoomPill.textContent = `房间 ${onlineState.code}`;
      onlineRolePill.textContent =
        onlineState.myColor === "B" ? "你执黑（先手）" : "你执白（后手）";
      onlineTransportPill.textContent =
        onlineState.transport === "ws" ? "WS" : "P2P";
      boardSizeGroup.style.opacity = "0.5";
      boardSizeGroup.style.pointerEvents = "none";
      btnNewGame.textContent = "联机房间";
    } else {
      onlineBar.classList.add("hidden");
      boardSizeGroup.style.opacity = "";
      boardSizeGroup.style.pointerEvents = "";
      btnNewGame.textContent = "新开一局";
    }

    // 阶段徽章
    if (collapsedMode) {
      phasePill.className = "phase-pill collapsed";
      phaseLabel.textContent =
        engine.phase === "gameover" ? "终局观测结果" : "观测坍缩态";
    } else {
      phasePill.className = "phase-pill quantum";
      phaseLabel.textContent = "量子叠加态";
    }

    // 玩家名称
    if (online) {
      nameBlack.textContent =
        onlineState.myColor === "B" ? "黑方（你 · 先手）" : "黑方（对手 · 先手）";
      nameWhite.textContent =
        onlineState.myColor === "W" ? "白方（你 · 后手）" : "白方（对手 · 后手）";
    } else {
      nameBlack.textContent =
        gameMode === "ai-black" ? "黑方（AI 先手）" : "黑方（先手）";
      nameWhite.textContent =
        gameMode === "ai-white" ? "白方（AI 后手）" : "白方（后手）";
    }

    const isBlackTurn = engine.currentPlayer === "B";
    cardBlack.classList.toggle(
      "active",
      engine.phase !== "gameover" && isBlackTurn
    );
    cardWhite.classList.toggle(
      "active",
      engine.phase !== "gameover" && !isBlackTurn
    );

    if (engine.phase === "gameover") {
      tagBlack.textContent =
        engine.winner === "B" ? "胜者" : engine.winner === "D" ? "平局" : "败北";
      tagWhite.textContent =
        engine.winner === "W" ? "胜者" : engine.winner === "D" ? "平局" : "败北";
    } else {
      tagBlack.textContent = isBlackTurn
        ? engine.phase === "decide"
          ? "决定观测"
          : engine.phase === "observed"
          ? "查看坍缩"
          : "落子中"
        : "等待中";
      tagWhite.textContent = !isBlackTurn
        ? engine.phase === "decide"
          ? "决定观测"
          : engine.phase === "observed"
          ? "查看坍缩"
          : "落子中"
        : "等待中";
    }

    chipB90.classList.toggle("active", engine.nextIsStrong.B);
    chipB70.classList.toggle("active", !engine.nextIsStrong.B);
    chipW10.classList.toggle("active", engine.nextIsStrong.W);
    chipW30.classList.toggle("active", !engine.nextIsStrong.W);

    renderObsPips(obsPipsBlack, engine.observationsLeft.B);
    renderObsPips(obsPipsWhite, engine.observationsLeft.W);
    obsCountBlack.textContent = engine.observationsLeft.B;
    obsCountWhite.textContent = engine.observationsLeft.W;

    moveCounter.textContent = `第 ${engine.moveHistory.length} 手`;

    // 联机模式禁用悔棋
    btnUndo.disabled = online || aiBusy || !engine.canUndo();

    // 顶部提示
    const curName = isBlackTurn ? "黑方" : "白方";
    const nextProb = engine.getNextProb(engine.currentPlayer);
    if (online && !onlineState.connected && engine.phase !== "gameover") {
      turnPrompt.innerHTML = `<strong style="color:#b91c1c;">对手已断线</strong> · 可离开房间重新创建`;
    } else if (engine.phase === "place") {
      if (online) {
        if (engine.currentPlayer === onlineState.myColor) {
          turnPrompt.innerHTML = `轮到 <strong>你（${curName}）</strong> 落子 · 本手落 <span class="inline-stone s${nextProb}">${nextProb}</span>`;
        } else {
          turnPrompt.innerHTML = `等待 <strong>对手（${curName}）</strong> 落下 <span class="inline-stone s${nextProb}">${nextProb}</span>…`;
        }
      } else if (isAIPlayer(engine.currentPlayer)) {
        turnPrompt.innerHTML = `<strong>${curName} (AI)</strong> 正在计算概率落子…`;
      } else {
        turnPrompt.innerHTML = `${
          isBlackTurn ? "先手" : "后手"
        } <strong>${curName}</strong> 回合 · 本手落 <span class="inline-stone s${nextProb}">${nextProb}</span>`;
      }
    } else if (engine.phase === "decide") {
      const coord = engine.formatCoord(engine.lastMove.r, engine.lastMove.c);
      if (online && engine.currentPlayer !== onlineState.myColor) {
        turnPrompt.innerHTML = `<strong>对手（${curName}）</strong> 落子于 <strong>${coord}</strong> · 等待其决定是否观测…`;
      } else {
        turnPrompt.innerHTML = `<strong>${
          online ? "你" : curName
        }</strong> 已落子于 <strong>${coord}</strong> · 是否发起量子观测？`;
      }
    } else if (engine.phase === "observed") {
      const obs = engine.lastObservation;
      turnPrompt.innerHTML = `<strong>${
        obs.observer === "B" ? "黑方" : "白方"
      }</strong> 第 ${obs.observerAttempt} 次观测完成 · 未出现五连`;
    } else {
      turnPrompt.innerHTML =
        engine.winner === "D"
          ? `<strong>平局</strong> · ${engine.winReason}`
          : `<strong>${engine.winner === "B" ? "黑方" : "白方"}获胜！</strong>`;
    }

    // 底部动作停靠栏
    dockPlace.classList.add("hidden");
    dockDecide.classList.add("hidden");
    dockObserved.classList.add("hidden");
    dockGameOver.classList.add("hidden");

    if (engine.phase === "place") {
      dockPlace.classList.remove("hidden");
      const count = engine.getStoneCount();
      if (online && engine.currentPlayer !== onlineState.myColor) {
        dockPlaceHint.textContent = `当前为对手（${curName}）回合，请等待对手落子。`;
      } else if (count < 4) {
        dockPlaceHint.textContent = `点击交叉点落子（满 5 颗棋子后将解锁「量子观测」选项）。`;
      } else if (engine.observationsLeft[engine.currentPlayer] === 0) {
        dockPlaceHint.textContent = `${curName}已用尽 5 次观测机会，本手落子后将自动切换回合（仍可在对方观测时获胜）。`;
      } else {
        dockPlaceHint.textContent = `点击棋盘交叉点落下 ${nextProb} 棋子，落子后可选择是否进行「量子观测」。`;
      }
    } else if (engine.phase === "decide") {
      dockDecide.classList.remove("hidden");
      const rem = engine.observationsLeft[engine.currentPlayer];
      observeRemainBadge.textContent = rem;
      const canAct = isMyTurn() && rem > 0;
      btnObserve.disabled = !canAct;
      btnEndTurn.disabled = !isMyTurn();

      if (online && engine.currentPlayer !== onlineState.myColor) {
        dockDecideText.textContent = `等待对手（${curName}）决定是否发起量子观测…`;
        dockDecideSub.textContent = `对手剩余 ${rem} 次观测机会`;
      } else if (onlineState.observingPending) {
        dockDecideText.textContent = `正在同步量子波函数坍缩结果…`;
        dockDecideSub.textContent = `请稍候`;
      } else {
        dockDecideText.textContent = `${
          online ? "你已" : `${curName}`
        }落子完成！是否消耗 1 次机会进行量子观测？`;
        dockDecideSub.textContent = `剩余 ${rem} 次机会 · 若双方同时五连，由${curName}（观测方）获胜`;
      }
    } else if (engine.phase === "observed") {
      dockObserved.classList.remove("hidden");
      const obs = engine.lastObservation;
      dockObservedTitle.textContent = `未连成五子！（本次最长：黑 ${obs.blackMaxRun} 连 / 白 ${obs.whiteMaxRun} 连）`;
      dockObservedSub.textContent =
        obs.betrayerCount > 0
          ? `本轮共有 ${obs.betrayerCount} 颗棋子发生“叛变”！点击右侧恢复叠加态继续对局。`
          : `所有棋子均按多数概率坍缩。点击右侧恢复叠加态继续对局。`;
      btnRestoreQuantum.disabled = online && !onlineState.connected;
    } else if (engine.phase === "gameover") {
      dockGameOver.classList.remove("hidden");
      dockGameOverText.textContent =
        engine.winner === "D"
          ? "本局平局"
          : `${engine.winner === "B" ? "黑方" : "白方"}获胜！`;
      dockGameOverSub.textContent = engine.winReason;
      btnPeekGameOver.textContent = gameOverPeek
        ? "返回终局坍缩视图"
        : "查看终局量子态";

      if (online) {
        btnRestartDock.disabled = !onlineState.connected;
        btnPlayAgain.disabled = !onlineState.connected;
        if (onlineState.transport === "p2p" && onlineState.role === "guest") {
          btnRestartDock.textContent = "请求再来一局";
          btnPlayAgain.textContent = "请求再来一局";
        } else if (onlineState.peerRematchRequested) {
          btnRestartDock.textContent = "同意再来一局（互换先后手）";
          btnPlayAgain.textContent = "同意再来一局（互换先后手）";
        } else {
          btnRestartDock.textContent = "再来一局（互换先后手）";
          btnPlayAgain.textContent = "再来一局（互换先后手）";
        }
      } else {
        btnRestartDock.disabled = false;
        btnPlayAgain.disabled = false;
        btnRestartDock.textContent = "新开一局";
        btnPlayAgain.textContent = "再来一局";
      }
    }

    renderProbPanel();
    renderHistory();
  }

  function renderObsPips(container, remain) {
    container.innerHTML = "";
    for (let i = 0; i < 5; i++) {
      const pip = document.createElement("span");
      pip.className = "obs-pip" + (i >= remain ? " used" : "");
      pip.title = i < remain ? "可用观测次数" : "已消耗";
      container.appendChild(pip);
    }
  }

  function renderProbPanel() {
    if (!toggleProbHelper.checked) {
      probBody.classList.add("hidden");
      return;
    }
    probBody.classList.remove("hidden");

    const observer = engine.currentPlayer;
    const obsName = observer === "B" ? "黑方" : "白方";
    probCaption.textContent = `若此刻由${obsName}发起观测，单次胜率估算（含同时五连观测方胜）：`;

    const odds = engine.estimateObservationOdds(observer, 2600);
    barBlack.style.width = `${odds.blackWin * 100}%`;
    barNone.style.width = `${odds.none * 100}%`;
    barWhite.style.width = `${odds.whiteWin * 100}%`;

    valProbBlack.textContent = `${(odds.blackWin * 100).toFixed(1)}%`;
    valProbNone.textContent = `${(odds.none * 100).toFixed(1)}%`;
    valProbWhite.textContent = `${(odds.whiteWin * 100).toFixed(1)}%`;

    const lines = engine.findTopCandidateLines(4);
    if (lines.length === 0) {
      topLinesEl.innerHTML = `<div class="empty-muted">${
        engine.getStoneCount() < 5
          ? "至少落满 5 颗棋子后将显示五连候选线概率。"
          : "当前盘面尚无连成 5 颗棋子的完整线段。"
      }</div>`;
      return;
    }

    topLinesEl.innerHTML = "";
    lines.forEach((ln) => {
      const el = document.createElement("div");
      el.className = "line-chip";
      const probsStr = ln.cells.map((c) => c.prob).join("·");
      el.innerHTML = `
        <div class="line-left">
          <span class="line-tag ${ln.color === "B" ? "b" : "w"}">${
        ln.color === "B" ? "黑五连" : "白五连"
      }</span>
          <span>${ln.label}</span>
          <span style="color:#788573;font-size:0.72rem;">(${probsStr})</span>
        </div>
        <span class="line-prob">${(ln.prob * 100).toFixed(1)}%</span>
      `;
      el.addEventListener("mouseenter", () => {
        highlightedLine = ln;
        drawBoard();
      });
      el.addEventListener("mouseleave", () => {
        highlightedLine = null;
        drawBoard();
      });
      topLinesEl.appendChild(el);
    });
  }

  function renderHistory() {
    if (engine.observationLog.length === 0) {
      historyList.innerHTML = `<div class="empty-muted">尚未进行任何量子观测。</div>`;
      return;
    }

    historyList.innerHTML = "";
    for (const rec of engine.observationLog) {
      const div = document.createElement("div");
      div.className = "hist-item";
      const obsWho = rec.observer === "B" ? "黑方" : "白方";
      let badgeCls = "miss";
      let badgeTxt = "未连成";
      if (rec.winner === "B") {
        badgeCls = "win-b";
        badgeTxt = rec.blackWon && rec.whiteWon ? "双五连·黑胜" : "黑方胜";
      } else if (rec.winner === "W") {
        badgeCls = "win-w";
        badgeTxt = rec.blackWon && rec.whiteWon ? "双五连·白胜" : "白方胜";
      }

      const betrayText =
        rec.betrayerCount > 0
          ? `叛变 ${rec.betrayerCount} 子（${rec.betrayers
              .slice(0, 3)
              .map((b) => `${b.coord}:${b.prob}→${b.actual === "B" ? "黑" : "白"}`)
              .join("、")}${rec.betrayerCount > 3 ? "…" : ""}）`
          : "无棋子叛变";

      div.innerHTML = `
        <div class="hist-top">
          <span>#${rec.id} ${obsWho}第${rec.observerAttempt}次观测（第${rec.moveNumber}手）</span>
          <span class="hist-outcome ${badgeCls}">${badgeTxt}</span>
        </div>
        <div class="hist-meta">最长连子：黑 ${rec.blackMaxRun} / 白 ${rec.whiteMaxRun} · ${betrayText}</div>
      `;
      historyList.appendChild(div);
    }
  }

  function triggerCollapseEffect(hasWinner) {
    collapseFlash.classList.remove("active");
    void collapseFlash.offsetWidth;
    collapseFlash.classList.add("active");
    window.QuantumAudio.playObserve(hasWinner);
  }

  function showVictoryModal() {
    if (engine.winner === "D") {
      victoryBadge.textContent = "对局结束";
      victoryTitle.textContent = "平局！";
    } else if (isOnlineMode()) {
      victoryBadge.textContent = "联机观测决胜";
      victoryTitle.textContent =
        engine.winner === onlineState.myColor ? "🎉 你获胜了！" : "对手获胜";
    } else {
      victoryBadge.textContent = "波函数坍缩决胜";
      victoryTitle.textContent =
        engine.winner === "B" ? "黑方获胜！" : "白方获胜！";
    }
    victoryDesc.textContent = engine.winReason;
    victoryOverlay.classList.remove("hidden");
  }

  function performObserve(precomputedCollapsed = null) {
    const rec = engine.observe(precomputedCollapsed);
    if (!rec) return;
    onlineState.observingPending = false;
    peekQuantum = false;
    gameOverPeek = false;
    highlightedLine = null;
    triggerCollapseEffect(Boolean(rec.winner));
    renderUI();

    if (engine.phase === "gameover") {
      setTimeout(showVictoryModal, 420);
    }
  }

  function startNewGame() {
    if (isOnlineMode()) {
      openOnlineModal();
      return;
    }
    if (aiTimer) {
      clearTimeout(aiTimer);
      aiTimer = null;
    }
    aiBusy = false;
    peekQuantum = false;
    gameOverPeek = false;
    highlightedLine = null;
    victoryOverlay.classList.add("hidden");
    engine.reset(boardSize);
    renderUI();
    scheduleAIIfNeeded();
  }

  function scheduleAIIfNeeded() {
    if (isOnlineMode()) return;
    if (engine.phase === "gameover" || engine.phase === "observed") return;
    if (!isAIPlayer(engine.currentPlayer)) return;

    aiBusy = true;
    renderUI();

    aiTimer = setTimeout(() => {
      if (engine.phase === "place" && isAIPlayer(engine.currentPlayer)) {
        const move = window.QuantumAI.chooseMove(engine, engine.currentPlayer);
        if (move) {
          const prob = engine.getNextProb(engine.currentPlayer);
          engine.placeStone(move.r, move.c);
          window.QuantumAudio.playPlace(prob === 90 || prob === 10);
          renderUI();

          if (engine.phase === "decide" && isAIPlayer(engine.currentPlayer)) {
            aiTimer = setTimeout(() => {
              const wantObs = window.QuantumAI.shouldObserve(
                engine,
                engine.currentPlayer
              );
              aiBusy = false;
              if (wantObs) {
                performObserve();
              } else {
                engine.endTurnWithoutObserve();
                renderUI();
              }
            }, 520);
            return;
          }
        }
      }
      aiBusy = false;
      renderUI();
    }, 480);
  }

  // ==================== 联机逻辑与弹窗管理 ====================
  // 为 P2P 房主注入权威随机坍缩生成器
  net.collapseGenerator = () => {
    if (engine.phase !== "decide") return null;
    const collapsed = Array.from({ length: engine.size }, () =>
      Array(engine.size).fill(null)
    );
    for (const st of engine.moveHistory) {
      collapsed[st.r][st.c] = Math.random() * 100 < st.prob ? "B" : "W";
    }
    return collapsed;
  };

  function openOnlineModal() {
    setNetAlert("");
    if (onlineState.active && onlineState.connected) {
      // 已经在联机房间内 -> 显示当前房间号与分享链接
      lobbyFormView.classList.add("hidden");
      lobbyWaitingView.classList.remove("hidden");
      bigRoomCode.textContent = onlineState.code;
      waitingStatusText.textContent = `当前正在房间 ${onlineState.code} 中对局（2/2）`;
      btnCancelWait.textContent = "离开房间";
    } else if (!net.inRoom) {
      lobbyFormView.classList.remove("hidden");
      lobbyWaitingView.classList.add("hidden");
      btnCancelWait.textContent = "取消房间";
    }
    onlineModal.classList.remove("hidden");
  }

  function closeOnlineModal() {
    // 若正在建房等待但未开局，关闭弹窗时保留等待或取消？
    // 取消未开局的等待避免产生僵尸房间
    if (net.inRoom && !onlineState.connected) {
      net.disconnect(true);
      lobbyFormView.classList.remove("hidden");
      lobbyWaitingView.classList.add("hidden");
    }
    onlineModal.classList.add("hidden");
    if (!onlineState.active) {
      gameMode = prevOfflineMode;
      syncModeButtons(gameMode);
    }
  }

  function leaveOnlineRoom(targetMode = prevOfflineMode) {
    net.disconnect(true);
    onlineState = {
      active: false,
      connected: false,
      code: null,
      myColor: null,
      role: null,
      shareUrl: "",
      transport: lobbyOptions.transport,
      observingPending: false,
      peerRematchRequested: false,
    };
    onlineModal.classList.add("hidden");
    lobbyFormView.classList.remove("hidden");
    lobbyWaitingView.classList.add("hidden");
    victoryOverlay.classList.add("hidden");

    // 清理 URL 参数中的 ?room=...
    const url = new URL(window.location.href);
    if (url.searchParams.has("room")) {
      url.searchParams.delete("room");
      window.history.replaceState({}, "", url.toString());
    }

    gameMode = targetMode;
    syncModeButtons(gameMode);
    engine.reset(boardSize);
    renderUI();
    scheduleAIIfNeeded();
  }

  function applyTransportUI(transport) {
    lobbyOptions.transport = transport === "ws" ? "ws" : "p2p";
    document.querySelectorAll("[data-transport]").forEach((b) => {
      b.classList.toggle("active", b.dataset.transport === lobbyOptions.transport);
    });
    if (lobbyOptions.transport === "ws") {
      p2pNote.classList.add("hidden");
      wsConfig.classList.remove("hidden");
    } else {
      p2pNote.classList.remove("hidden");
      wsConfig.classList.add("hidden");
    }
  }

  // Net 事件绑定
  net.on("status", ({ message }) => {
    setNetAlert(message, "info");
  });

  net.on("error", ({ message }) => {
    setNetAlert(message, "error");
    lobbyFormView.classList.remove("hidden");
    lobbyWaitingView.classList.add("hidden");
    btnCreateRoom.disabled = false;
    btnJoinRoom.disabled = false;
  });

  net.on("room_created", ({ code, shareUrl, transport }) => {
    setNetAlert("");
    btnCreateRoom.disabled = false;
    btnJoinRoom.disabled = false;
    onlineState.code = code;
    onlineState.shareUrl = shareUrl;
    onlineState.transport = transport;
    bigRoomCode.textContent = code;
    waitingStatusText.textContent = "等待对手加入房间（1/2）…";
    btnCancelWait.textContent = "取消房间";
    lobbyFormView.classList.add("hidden");
    lobbyWaitingView.classList.remove("hidden");
  });

  net.on("game_start", ({ code, size, myColor, role, isRematch }) => {
    setNetAlert("");
    btnCreateRoom.disabled = false;
    btnJoinRoom.disabled = false;
    onlineModal.classList.add("hidden");
    victoryOverlay.classList.add("hidden");

    if (aiTimer) {
      clearTimeout(aiTimer);
      aiTimer = null;
    }
    aiBusy = false;

    gameMode = "online";
    syncModeButtons("online");
    boardSize = size === 19 ? 19 : 15;
    syncSizeButtons(boardSize);

    onlineState = {
      active: true,
      connected: true,
      code,
      myColor,
      role,
      shareUrl: net.buildShareUrl(code),
      transport: net.transport,
      observingPending: false,
      peerRematchRequested: false,
    };

    peekQuantum = false;
    gameOverPeek = false;
    highlightedLine = null;
    engine.reset(boardSize);
    renderUI();

    showToast(
      isRematch
        ? `新局开始！本局你执${myColor === "B" ? "黑（先手）" : "白（后手）"}`
        : `已进入房间 ${code} · 你执${myColor === "B" ? "黑（先手）" : "白（后手）"}`
    );
  });

  net.on("observe_result", ({ collapsed }) => {
    if (!isOnlineMode()) return;
    if (engine.phase !== "decide") return;
    performObserve(collapsed);
  });

  net.on("rematch_request", () => {
    if (!isOnlineMode()) return;
    onlineState.peerRematchRequested = true;
    showToast("对手请求再来一局（互换先后手）！");
    renderUI();
  });

  net.on("peer_disconnected", ({ message }) => {
    if (!isOnlineMode()) return;
    onlineState.connected = false;
    onlineState.observingPending = false;
    showToast(message || "对手已断开连接");
    renderUI();
  });

  net.on("peer_action", (msg) => {
    if (!isOnlineMode() || !msg) return;

    if (msg.type === "place") {
      if (engine.phase === "place" && engine.currentPlayer !== onlineState.myColor) {
        const prob = engine.getNextProb(engine.currentPlayer);
        const placed = engine.placeStone(msg.r, msg.c);
        if (placed) {
          window.QuantumAudio.playPlace(prob === 90 || prob === 10);
          highlightedLine = null;
          renderUI();
        }
      }
    } else if (msg.type === "end_turn") {
      if (engine.phase === "decide" && engine.currentPlayer !== onlineState.myColor) {
        engine.endTurnWithoutObserve();
        renderUI();
      }
    } else if (msg.type === "restore") {
      if (engine.phase === "observed") {
        peekQuantum = false;
        engine.restoreQuantumState();
        window.QuantumAudio.playRestore();
        renderUI();
      }
    } else if (msg.type === "emote" && msg.text) {
      showToast(`对手：${msg.text}`);
    }
  });

  // ==================== DOM 事件监听 ====================
  canvas.addEventListener("mousemove", (e) => {
    const cell = xyToCell(e.clientX, e.clientY);
    const changed =
      (cell && !hoverCell) ||
      (!cell && hoverCell) ||
      (cell && hoverCell && (cell.r !== hoverCell.r || cell.c !== hoverCell.c));
    if (changed) {
      hoverCell = cell;
      drawBoard();
    }
  });

  canvas.addEventListener("mouseleave", () => {
    if (hoverCell) {
      hoverCell = null;
      drawBoard();
    }
  });

  canvas.addEventListener("click", (e) => {
    if (engine.phase !== "place" || !isMyTurn()) return;
    const cell = xyToCell(e.clientX, e.clientY);
    if (!cell || !engine.canPlace(cell.r, cell.c)) return;

    const prob = engine.getNextProb(engine.currentPlayer);
    engine.placeStone(cell.r, cell.c);
    window.QuantumAudio.playPlace(prob === 90 || prob === 10);
    hoverCell = null;
    highlightedLine = null;

    if (isOnlineMode()) {
      net.sendPlace(cell.r, cell.c);
    }

    renderUI();
    scheduleAIIfNeeded();
  });

  btnObserve.addEventListener("click", () => {
    if (engine.phase !== "decide" || !isMyTurn()) return;
    if (isOnlineMode()) {
      onlineState.observingPending = true;
      renderUI();
      net.sendObserveRequest();
    } else {
      performObserve();
    }
  });

  btnEndTurn.addEventListener("click", () => {
    if (engine.phase !== "decide" || !isMyTurn()) return;
    engine.endTurnWithoutObserve();
    if (isOnlineMode()) {
      net.sendEndTurn();
    }
    renderUI();
    scheduleAIIfNeeded();
  });

  btnRestoreQuantum.addEventListener("click", () => {
    if (engine.phase !== "observed") return;
    if (isOnlineMode() && !onlineState.connected) return;
    peekQuantum = false;
    engine.restoreQuantumState();
    window.QuantumAudio.playRestore();
    if (isOnlineMode()) {
      net.sendRestore();
    }
    renderUI();
    scheduleAIIfNeeded();
  });

  // 按住对比量子态
  const startPeek = () => {
    if (engine.phase !== "observed") return;
    peekQuantum = true;
    drawBoard();
  };
  const stopPeek = () => {
    if (!peekQuantum) return;
    peekQuantum = false;
    drawBoard();
  };
  btnPeekQuantum.addEventListener("mousedown", startPeek);
  btnPeekQuantum.addEventListener("touchstart", startPeek, { passive: true });
  window.addEventListener("mouseup", stopPeek);
  window.addEventListener("touchend", stopPeek);

  btnPeekGameOver.addEventListener("click", () => {
    if (engine.phase !== "gameover") return;
    gameOverPeek = !gameOverPeek;
    renderUI();
  });

  btnUndo.addEventListener("click", () => {
    if (aiBusy || isOnlineMode()) return;
    if (gameMode === "pvp") {
      if (engine.undo()) renderUI();
    } else {
      if (engine.phase === "decide" && !isAIPlayer(engine.currentPlayer)) {
        engine.undo();
      } else {
        engine.undo();
        if (isAIPlayer(engine.currentPlayer) && engine.canUndo()) {
          engine.undo();
        }
      }
      renderUI();
    }
  });

  btnInspectBoard.addEventListener("click", () => {
    victoryOverlay.classList.add("hidden");
  });

  function handlePlayAgain() {
    if (isOnlineMode()) {
      if (!onlineState.connected) return;
      if (onlineState.transport === "p2p" && onlineState.role === "guest") {
        net.sendRematch(true);
        showToast("已向房主发送「再来一局」请求…");
        victoryOverlay.classList.add("hidden");
      } else {
        net.sendRematch(true);
      }
      return;
    }
    startNewGame();
  }

  btnPlayAgain.addEventListener("click", handlePlayAgain);
  btnRestartDock.addEventListener("click", handlePlayAgain);
  btnNewGame.addEventListener("click", startNewGame);

  // 模式切换
  document.querySelectorAll("[data-mode]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const target = btn.dataset.mode;
      if (target === "online") {
        syncModeButtons("online");
        openOnlineModal();
        return;
      }
      prevOfflineMode = target;
      if (isOnlineMode() || net.inRoom) {
        leaveOnlineRoom(target);
        return;
      }
      gameMode = target;
      syncModeButtons(gameMode);
      startNewGame();
    });
  });

  // 棋盘尺寸切换
  document.querySelectorAll("[data-size]").forEach((btn) => {
    btn.addEventListener("click", () => {
      if (isOnlineMode()) return;
      boardSize = Number(btn.dataset.size);
      syncSizeButtons(boardSize);
      startNewGame();
    });
  });

  // 联机大厅选项
  document.querySelectorAll("[data-lobby-size]").forEach((btn) => {
    btn.addEventListener("click", () => {
      lobbyOptions.size = Number(btn.dataset.lobbySize);
      document.querySelectorAll("[data-lobby-size]").forEach((b) => {
        b.classList.toggle("active", b === btn);
      });
    });
  });

  document.querySelectorAll("[data-lobby-side]").forEach((btn) => {
    btn.addEventListener("click", () => {
      lobbyOptions.side = btn.dataset.lobbySide;
      document.querySelectorAll("[data-lobby-side]").forEach((b) => {
        b.classList.toggle("active", b === btn);
      });
    });
  });

  document.querySelectorAll("[data-transport]").forEach((btn) => {
    btn.addEventListener("click", () => {
      applyTransportUI(btn.dataset.transport);
      setNetAlert("");
    });
  });

  inputRoomCode.addEventListener("input", () => {
    const clean = window.QuantumNet.normalizeRoomCode(inputRoomCode.value);
    if (inputRoomCode.value !== clean) {
      inputRoomCode.value = clean;
    }
  });

  inputRoomCode.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      btnJoinRoom.click();
    }
  });

  btnCreateRoom.addEventListener("click", () => {
    const wsUrl = inputWsUrl.value.trim();
    if (lobbyOptions.transport === "ws" && wsUrl) {
      try { localStorage.setItem("qgomoku_ws_url", wsUrl); } catch (_) {}
    }
    net.setTransport(lobbyOptions.transport, wsUrl);
    btnCreateRoom.disabled = true;
    btnJoinRoom.disabled = true;
    net.createRoom({
      size: lobbyOptions.size,
      hostSide: lobbyOptions.side,
    });
  });

  btnJoinRoom.addEventListener("click", () => {
    const code = window.QuantumNet.normalizeRoomCode(inputRoomCode.value);
    inputRoomCode.value = code;
    const wsUrl = inputWsUrl.value.trim();
    if (lobbyOptions.transport === "ws" && wsUrl) {
      try { localStorage.setItem("qgomoku_ws_url", wsUrl); } catch (_) {}
    }
    net.setTransport(lobbyOptions.transport, wsUrl);
    btnCreateRoom.disabled = true;
    btnJoinRoom.disabled = true;
    net.joinRoom(code);
  });

  btnCopyCode.addEventListener("click", () => {
    if (onlineState.code) {
      copyToClipboard(onlineState.code, btnCopyCode, "房间号已复制 ✓");
    }
  });

  btnCopyLink.addEventListener("click", () => {
    if (onlineState.code) {
      const link = onlineState.shareUrl || net.buildShareUrl(onlineState.code);
      copyToClipboard(link, btnCopyLink, "邀请链接已复制 ✓");
    }
  });

  onlineRoomPill.addEventListener("click", () => {
    if (onlineState.code) {
      copyToClipboard(onlineState.code, null, `已复制房间号 ${onlineState.code}`);
    }
  });

  btnCancelWait.addEventListener("click", () => {
    if (onlineState.active) {
      leaveOnlineRoom(prevOfflineMode);
    } else {
      net.disconnect(true);
      setNetAlert("");
      lobbyFormView.classList.remove("hidden");
      lobbyWaitingView.classList.add("hidden");
      btnCreateRoom.disabled = false;
      btnJoinRoom.disabled = false;
    }
  });

  btnCloseOnline.addEventListener("click", closeOnlineModal);
  onlineModal.addEventListener("click", (e) => {
    if (e.target === onlineModal) closeOnlineModal();
  });

  btnLeaveRoom.addEventListener("click", () => {
    leaveOnlineRoom(prevOfflineMode);
  });

  // 快捷表情互动
  document.querySelectorAll("[data-emote]").forEach((btn) => {
    btn.addEventListener("click", () => {
      if (!isOnlineMode() || !onlineState.connected) return;
      const text = btn.dataset.emote;
      showToast(`你：${text}`);
      net.sendEmote(text);
    });
  });

  // 开关选项
  toggleProbHelper.addEventListener("change", renderProbPanel);
  toggleBetrayers.addEventListener("change", drawBoard);
  toggleCoords.addEventListener("change", () => {
    recalcMetrics();
    drawBoard();
  });

  btnSound.addEventListener("click", () => {
    const on = window.QuantumAudio.toggle();
    btnSound.textContent = on ? "🔊" : "🔇";
  });

  // 规则弹窗
  btnRules.addEventListener("click", () => {
    rulesModal.classList.remove("hidden");
  });
  btnCloseRules.addEventListener("click", () => {
    rulesModal.classList.add("hidden");
  });
  btnGotIt.addEventListener("click", () => {
    rulesModal.classList.add("hidden");
  });
  rulesModal.addEventListener("click", (e) => {
    if (e.target === rulesModal) rulesModal.classList.add("hidden");
  });

  // 键盘快捷键
  window.addEventListener("keydown", (e) => {
    if (!rulesModal.classList.contains("hidden")) {
      if (e.key === "Escape") rulesModal.classList.add("hidden");
      return;
    }
    if (!onlineModal.classList.contains("hidden")) {
      if (e.key === "Escape") closeOnlineModal();
      return;
    }
    if (!isMyTurn() && engine.phase !== "observed") return;
    if (engine.phase === "decide" && e.key === "Enter" && isMyTurn()) {
      engine.endTurnWithoutObserve();
      if (isOnlineMode()) net.sendEndTurn();
      renderUI();
      scheduleAIIfNeeded();
    } else if (engine.phase === "observed" && e.key === "Enter") {
      if (isOnlineMode() && !onlineState.connected) return;
      peekQuantum = false;
      engine.restoreQuantumState();
      window.QuantumAudio.playRestore();
      if (isOnlineMode()) net.sendRestore();
      renderUI();
      scheduleAIIfNeeded();
    }
  });

  // 启动初始化：读取历史 WS 地址、探测自建服务端、处理 ?room= 邀请链接
  async function bootstrap() {
    setupCanvasDPI();
    renderUI();

    try {
      const savedWs = localStorage.getItem("qgomoku_ws_url");
      if (savedWs) inputWsUrl.value = savedWs;
    } catch (_) {}

    const params = new URLSearchParams(window.location.search);
    const paramRoom = window.QuantumNet.normalizeRoomCode(params.get("room"));
    const paramWs = (params.get("ws") || "").trim();

    if (paramWs) {
      inputWsUrl.value = paramWs;
      applyTransportUI("ws");
    } else {
      const detectedWs = await net.detectSelfHostedServer();
      if (detectedWs) {
        inputWsUrl.value = detectedWs;
        applyTransportUI("ws");
      }
    }

    if (window.QuantumNet.isValidRoomCode(paramRoom)) {
      inputRoomCode.value = paramRoom;
      syncModeButtons("online");
      openOnlineModal();
      // 自动加入链接中的房间
      net.setTransport(lobbyOptions.transport, inputWsUrl.value.trim());
      btnCreateRoom.disabled = true;
      btnJoinRoom.disabled = true;
      net.joinRoom(paramRoom);
    }
  }

  bootstrap();
})();
