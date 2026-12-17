/**
 * 量子五子棋前端渲染与交互控制器
 */
(function () {
  const canvas = document.getElementById("boardCanvas");
  const ctx = canvas.getContext("2d");

  // UI 元素引用
  const boardFrame = document.getElementById("boardFrame");
  const collapseFlash = document.getElementById("collapseFlash");
  const phasePill = document.getElementById("phasePill");
  const phaseLabel = document.getElementById("phaseLabel");
  const turnPrompt = document.getElementById("turnPrompt");
  const btnUndo = document.getElementById("btnUndo");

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
  let gameMode = "pvp"; // 'pvp' | 'ai-white' | 'ai-black'
  let boardSize = 15;
  let hoverCell = null;
  let highlightedLine = null; // 鼠标悬停候选线时在棋盘上高亮
  let peekQuantum = false; // 观测后对比查看量子态
  let gameOverPeek = false;
  let aiBusy = false;
  let aiTimer = null;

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

  function isShowingCollapsed() {
    if (!engine.collapsedGrid) return false;
    if (engine.phase === "observed") return !peekQuantum;
    if (engine.phase === "gameover") return !gameOverPeek;
    return false;
  }

  /** 绘制星位 */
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

  /** 渲染完整棋盘 */
  function drawBoard() {
    const n = engine.size;
    const { pad, cell } = metrics;
    const collapsedMode = isShowingCollapsed();

    ctx.clearRect(0, 0, LOGICAL_SIZE, LOGICAL_SIZE);

    // 1. 棋盘底色（还原视频：量子态清新绿 vs 观测坍缩经典木色）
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

    // 柔和内边框质感
    ctx.strokeStyle = collapsedMode
      ? "rgba(92, 58, 18, 0.22)"
      : "rgba(38, 66, 22, 0.22)";
    ctx.lineWidth = 2;
    ctx.strokeRect(1, 1, LOGICAL_SIZE - 2, LOGICAL_SIZE - 2);

    // 2. 棋盘网格线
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

    // 外框加粗线
    ctx.lineWidth = 2;
    ctx.strokeRect(pad, pad, (n - 1) * cell, (n - 1) * cell);

    // 3. 星位黑点
    ctx.fillStyle = collapsedMode ? "#3e2a11" : "#1f2e15";
    for (const [sr, sc] of getStarPoints(n)) {
      const pt = cellToXY(sr, sc);
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, n === 19 ? 3.2 : 3.8, 0, Math.PI * 2);
      ctx.fill();
    }

    // 4. 坐标标尺
    if (toggleCoords.checked) {
      ctx.fillStyle = collapsedMode ? "#593d1b" : "#2f4420";
      ctx.font = `700 ${n === 19 ? 11 : 12}px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";

      for (let i = 0; i < n; i++) {
        const colChar = String.fromCharCode(65 + i);
        const rowNum = n === 19 ? String(i) : String(i + 1);
        const pos = pad + i * cell;
        // 顶部列标
        ctx.fillText(colChar, pos, pad * 0.44);
        // 左侧行标
        ctx.fillText(rowNum, pad * 0.44, pos);
      }
    }

    // 5. 候选中线高亮（量子态下鼠标悬停右侧候选线）
    if (!collapsedMode && highlightedLine && highlightedLine.cells.length >= 2) {
      drawLineCapsule(
        highlightedLine.cells,
        highlightedLine.color === "B" ? "#2563eb" : "#dc2626",
        0.26
      );
    }

    // 6. 绘制悬停预览虚影
    if (
      !collapsedMode &&
      hoverCell &&
      engine.phase === "place" &&
      !aiBusy &&
      !isAIPlayer(engine.currentPlayer) &&
      engine.canPlace(hoverCell.r, hoverCell.c)
    ) {
      const pt = cellToXY(hoverCell.r, hoverCell.c);
      const prob = engine.getNextProb(engine.currentPlayer);
      ctx.save();
      ctx.globalAlpha = 0.52;
      drawQuantumStone(pt.x, pt.y, cell * 0.44, prob, null);
      ctx.restore();
    }

    // 7. 绘制所有棋子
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

    // 8. 观测胜利连线胶囊高亮（仿视频蓝/红圆角框）
    if (collapsedMode && engine.winningLines) {
      for (const line of engine.winningLines.B) {
        drawLineCapsule(line, "#2563eb", 0.14);
      }
      for (const line of engine.winningLines.W) {
        drawLineCapsule(line, "#dc2626", 0.14);
      }
    }
  }

  /** 绘制量子态棋子（带 90 / 70 / 30 / 10 数字） */
  function drawQuantumStone(x, y, r, prob, ringColor) {
    // 投影
    ctx.save();
    ctx.beginPath();
    ctx.arc(x + 1.2, y + 2, r, 0, Math.PI * 2);
    ctx.fillStyle = "rgba(0, 0, 0, 0.24)";
    ctx.fill();

    // 渐变填充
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
      // 10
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

    // 概率数字
    ctx.fillStyle = textColor;
    const fontSize = Math.max(11, Math.round(r * 0.92));
    ctx.font = `800 ${fontSize}px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(String(prob), x, y + 0.6);
    ctx.restore();
  }

  /** 绘制坍缩后的经典纯黑 / 纯白棋子 */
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
      // 叛变棋子醒目外环 + 原概率小标（复刻视频「90却变白了！」高亮效果）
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

  /** 绘制圆角胶囊连线边框 */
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

  /** 刷新所有 UI 状态 */
  function renderUI() {
    recalcMetrics();
    drawBoard();

    const collapsedMode = isShowingCollapsed();
    boardFrame.classList.toggle("observed-mode", collapsedMode);

    // 阶段徽章
    if (collapsedMode) {
      phasePill.className = "phase-pill collapsed";
      phaseLabel.textContent =
        engine.phase === "gameover" ? "终局观测结果" : "观测坍缩态";
    } else {
      phasePill.className = "phase-pill quantum";
      phaseLabel.textContent = "量子叠加态";
    }

    // 玩家名称与回合高亮
    nameBlack.textContent =
      gameMode === "ai-black" ? "黑方（AI 先手）" : "黑方（先手）";
    nameWhite.textContent =
      gameMode === "ai-white" ? "白方（AI 后手）" : "白方（后手）";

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

    // 强弱子交替指示
    chipB90.classList.toggle("active", engine.nextIsStrong.B);
    chipB70.classList.toggle("active", !engine.nextIsStrong.B);
    chipW10.classList.toggle("active", engine.nextIsStrong.W);
    chipW30.classList.toggle("active", !engine.nextIsStrong.W);

    // 剩余观测次数
    renderObsPips(obsPipsBlack, engine.observationsLeft.B);
    renderObsPips(obsPipsWhite, engine.observationsLeft.W);
    obsCountBlack.textContent = engine.observationsLeft.B;
    obsCountWhite.textContent = engine.observationsLeft.W;

    moveCounter.textContent = `第 ${engine.moveHistory.length} 手`;

    // 悔棋按钮
    btnUndo.disabled = aiBusy || !engine.canUndo();

    // 顶部提示文案
    const curName = isBlackTurn ? "黑方" : "白方";
    const nextProb = engine.getNextProb(engine.currentPlayer);
    if (engine.phase === "place") {
      if (isAIPlayer(engine.currentPlayer)) {
        turnPrompt.innerHTML = `<strong>${curName} (AI)</strong> 正在计算概率落子…`;
      } else {
        turnPrompt.innerHTML = `${
          isBlackTurn ? "先手" : "后手"
        } <strong>${curName}</strong> 回合 · 本手落 <span class="inline-stone s${nextProb}">${nextProb}</span>`;
      }
    } else if (engine.phase === "decide") {
      turnPrompt.innerHTML = `<strong>${curName}</strong> 已落子于 <strong>${engine.formatCoord(
        engine.lastMove.r,
        engine.lastMove.c
      )}</strong> · 是否发起量子观测？`;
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

    // 下方动作栏切换
    dockPlace.classList.add("hidden");
    dockDecide.classList.add("hidden");
    dockObserved.classList.add("hidden");
    dockGameOver.classList.add("hidden");

    if (engine.phase === "place") {
      dockPlace.classList.remove("hidden");
      const count = engine.getStoneCount();
      if (count < 4) {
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
      btnObserve.disabled = aiBusy || rem <= 0;
      btnEndTurn.disabled = aiBusy;
      dockDecideText.textContent = `${curName}落子完成！是否消耗 1 次机会进行量子观测？`;
      dockDecideSub.textContent = `剩余 ${rem} 次机会 · 若双方同时五连，由${curName}（观测方）获胜`;
    } else if (engine.phase === "observed") {
      dockObserved.classList.remove("hidden");
      const obs = engine.lastObservation;
      dockObservedTitle.textContent = `未连成五子！（本次最长：黑 ${obs.blackMaxRun} 连 / 白 ${obs.whiteMaxRun} 连）`;
      dockObservedSub.textContent =
        obs.betrayerCount > 0
          ? `本轮共有 ${obs.betrayerCount} 颗棋子发生“叛变”！点击右侧恢复叠加态继续对局。`
          : `所有棋子均按多数概率坍缩。点击右侧恢复叠加态继续对局。`;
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

  /** 刷新量子概率辅助面板 */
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
    const bPct = (odds.blackWin * 100).toFixed(1);
    const wPct = (odds.whiteWin * 100).toFixed(1);
    const nPct = (odds.none * 100).toFixed(1);

    barBlack.style.width = `${odds.blackWin * 100}%`;
    barNone.style.width = `${odds.none * 100}%`;
    barWhite.style.width = `${odds.whiteWin * 100}%`;

    valProbBlack.textContent = `${bPct}%`;
    valProbNone.textContent = `${nPct}%`;
    valProbWhite.textContent = `${wPct}%`;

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

  /** 刷新观测日志 */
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

  /** 触发观测闪光动效 */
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
    } else {
      victoryBadge.textContent = "波函数坍缩决胜";
      victoryTitle.textContent =
        engine.winner === "B" ? "黑方获胜！" : "白方获胜！";
    }
    victoryDesc.textContent = engine.winReason;
    victoryOverlay.classList.remove("hidden");
  }

  /** 执行观测（人类或 AI 共用） */
  function performObserve() {
    const rec = engine.observe();
    if (!rec) return;
    peekQuantum = false;
    gameOverPeek = false;
    highlightedLine = null;
    triggerCollapseEffect(Boolean(rec.winner));
    renderUI();

    if (engine.phase === "gameover") {
      setTimeout(showVictoryModal, 420);
    }
  }

  /** 启动新局 */
  function startNewGame() {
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

  /** 检查并调度 AI 行动 */
  function scheduleAIIfNeeded() {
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

  // ==================== 事件监听 ====================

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
    if (aiBusy) return;
    if (engine.phase !== "place") return;
    if (isAIPlayer(engine.currentPlayer)) return;

    const cell = xyToCell(e.clientX, e.clientY);
    if (!cell || !engine.canPlace(cell.r, cell.c)) return;

    const prob = engine.getNextProb(engine.currentPlayer);
    engine.placeStone(cell.r, cell.c);
    window.QuantumAudio.playPlace(prob === 90 || prob === 10);
    hoverCell = null;
    highlightedLine = null;
    renderUI();
    scheduleAIIfNeeded();
  });

  btnObserve.addEventListener("click", () => {
    if (aiBusy || engine.phase !== "decide") return;
    performObserve();
  });

  btnEndTurn.addEventListener("click", () => {
    if (aiBusy || engine.phase !== "decide") return;
    engine.endTurnWithoutObserve();
    renderUI();
    scheduleAIIfNeeded();
  });

  btnRestoreQuantum.addEventListener("click", () => {
    if (engine.phase !== "observed") return;
    peekQuantum = false;
    engine.restoreQuantumState();
    window.QuantumAudio.playRestore();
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
    if (aiBusy) return;
    if (gameMode === "pvp") {
      if (engine.undo()) renderUI();
    } else {
      // 人机模式下，如果当前在玩家决定观测阶段，仅撤销当前一手；否则撤销 AI 和玩家各一手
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

  btnPlayAgain.addEventListener("click", startNewGame);
  btnRestartDock.addEventListener("click", startNewGame);
  btnNewGame.addEventListener("click", startNewGame);

  // 模式切换
  document.querySelectorAll("[data-mode]").forEach((btn) => {
    btn.addEventListener("click", () => {
      document
        .querySelectorAll("[data-mode]")
        .forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      gameMode = btn.dataset.mode;
      startNewGame();
    });
  });

  // 棋盘尺寸切换
  document.querySelectorAll("[data-size]").forEach((btn) => {
    btn.addEventListener("click", () => {
      document
        .querySelectorAll("[data-size]")
        .forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      boardSize = Number(btn.dataset.size);
      startNewGame();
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

  // 键盘快捷键：Space / Enter 便捷操作
  window.addEventListener("keydown", (e) => {
    if (!rulesModal.classList.contains("hidden")) {
      if (e.key === "Escape") rulesModal.classList.add("hidden");
      return;
    }
    if (aiBusy) return;
    if (engine.phase === "decide" && e.key === "Enter") {
      engine.endTurnWithoutObserve();
      renderUI();
      scheduleAIIfNeeded();
    } else if (engine.phase === "observed" && e.key === "Enter") {
      peekQuantum = false;
      engine.restoreQuantumState();
      window.QuantumAudio.playRestore();
      renderUI();
      scheduleAIIfNeeded();
    }
  });

  // 初始化
  setupCanvasDPI();
  renderUI();
})();
