/**
 * 量子五子棋核心规则引擎
 * 规则：
 * 1. 棋子黑概率：90 / 70（黑方），10 / 30（白方）
 * 2. 前四手按 90 → 10 → 70 → 30 固定限制落子；第 5 手起双方在己方两种概率中自由选择
 * 3. 落子后可选择是否进行「观测」，每人每局最多 5 次
 * 4. 观测时所有棋子独立按概率坍缩为黑(B)或白(W)
 * 5. 任意方向（横/竖/斜）连成 5 颗及以上己方颜色即胜；无三三/四四/长连禁手
 * 6. 若双方同时连成五子，由发起本次观测的一方获胜
 * 7. 若无人连成五子，盘面完全恢复为量子叠加态继续对局
 */
(function (global) {
  const MAX_OBSERVATIONS = 5;
  const DIRS = [
    [0, 1],   // 横
    [1, 0],   // 竖
    [1, 1],   // 主对角
    [1, -1],  // 副对角
  ];

  class QuantumGomokuEngine {
    constructor(size = 15) {
      this.reset(size);
    }

    reset(size = this.size || 15) {
      this.size = size;
      // grid[r][c] = null | { prob: 90|70|30|10, owner: 'B'|'W', moveNumber: number }
      this.grid = Array.from({ length: size }, () => Array(size).fill(null));
      this.currentPlayer = "B"; // 'B' 先手, 'W' 后手
      this.selectedProb = { B: 90, W: 10 }; // 第 5 手起当前选中的棋子概率
      this.observationsLeft = { B: MAX_OBSERVATIONS, W: MAX_OBSERVATIONS };
      this.phase = "place"; // 'place' | 'decide' | 'observed' | 'gameover'
      this.moveHistory = []; // { r, c, prob, owner, moveNumber }
      this.lastMove = null;

      // 观测状态
      this.collapsedGrid = null; // 'B' | 'W' | null
      this.lastObservation = null;
      this.observationLog = [];
      this.winner = null; // 'B' | 'W' | 'D'
      this.winReason = "";
      this.winningLines = { B: [], W: [] }; // 数组，每项为 [{r,c}, ...]
    }

    /** 前四手（第 0~3 手索引）是否处于固定顺序限制 */
    isOpeningLocked() {
      return this.moveHistory.length < 4;
    }

    /** 返回某一方在当前手数下允许落下的棋子概率列表 */
    getAllowedProbs(player = this.currentPlayer) {
      const idx = this.moveHistory.length;
      if (idx === 0) return player === "B" ? [90] : [10];
      if (idx === 1) return player === "W" ? [10] : [70];
      if (idx === 2) return player === "B" ? [70] : [30];
      if (idx === 3) return player === "W" ? [30] : [90, 70];
      return player === "B" ? [90, 70] : [10, 30];
    }

    /** 获取某一方下一手将落下的概率（开局前4手固定，之后取当前所选） */
    getNextProb(player = this.currentPlayer) {
      const allowed = this.getAllowedProbs(player);
      if (allowed.length === 1) return allowed[0];
      return allowed.includes(this.selectedProb[player])
        ? this.selectedProb[player]
        : allowed[0];
    }

    /** 第 5 手起自由切换当前选中概率 */
    setSelectedProb(player, prob) {
      const allowed = this.getAllowedProbs(player);
      if (!allowed.includes(prob)) return false;
      this.selectedProb[player] = prob;
      return true;
    }

    getStoneCount() {
      return this.moveHistory.length;
    }

    formatCoord(r, c) {
      const col = String.fromCharCode(65 + c);
      const row = this.size === 19 ? r : r + 1;
      return `${col}${row}`;
    }

    canPlace(r, c) {
      return (
        this.phase === "place" &&
        r >= 0 &&
        r < this.size &&
        c >= 0 &&
        c < this.size &&
        this.grid[r][c] === null
      );
    }

    /** 落子（可选显式传入 prob，供 AI/联机校验使用） */
    placeStone(r, c, chosenProb = null) {
      if (!this.canPlace(r, c)) return null;

      const owner = this.currentPlayer;
      const allowed = this.getAllowedProbs(owner);
      let prob;
      if (chosenProb !== null && chosenProb !== undefined) {
        if (!allowed.includes(chosenProb)) return null;
        prob = chosenProb;
        if (allowed.length > 1) this.selectedProb[owner] = prob;
      } else {
        prob = this.getNextProb(owner);
      }

      const moveNumber = this.moveHistory.length + 1;
      const stone = { prob, owner, moveNumber, r, c };

      this.grid[r][c] = stone;
      this.moveHistory.push(stone);
      this.lastMove = stone;

      const total = this.getStoneCount();
      const canObs = total >= 5 && this.observationsLeft[owner] > 0;

      if (canObs) {
        this.phase = "decide";
      } else {
        // 少于 5 子不可能成五，或本方已无观测机会 -> 自动进入对方回合
        this._advanceTurnOrDraw();
      }

      return stone;
    }

    /** 放弃本次观测，结束回合 */
    endTurnWithoutObserve() {
      if (this.phase !== "decide") return false;
      this._advanceTurnOrDraw();
      return true;
    }

    /** 悔棋（仅允许撤销本回合尚未观测的落子，或上一手未发生观测的落子） */
    canUndo() {
      if (this.moveHistory.length === 0) return false;
      if (this.phase === "observed" || this.phase === "gameover") return false;
      // 若最近一次观测发生在当前手数，不允许越过观测悔棋（防止刷概率）
      if (
        this.observationLog.length > 0 &&
        this.observationLog[0].moveNumber >= this.moveHistory.length
      ) {
        return false;
      }
      return true;
    }

    undo() {
      if (!this.canUndo()) return false;
      const last = this.moveHistory.pop();
      this.grid[last.r][last.c] = null;
      this.currentPlayer = last.owner;
      this.lastMove = this.moveHistory.length
        ? this.moveHistory[this.moveHistory.length - 1]
        : null;
      this.phase = "place";
      return true;
    }

    /**
     * 执行量子观测
     * @param {Array<Array<'B'|'W'|null>>} [precomputedCollapsed] 联机模式由房主/服务器下发的坍缩盘面
     */
    observe(precomputedCollapsed = null) {
      if (this.phase !== "decide") return null;
      const observer = this.currentPlayer;
      if (this.observationsLeft[observer] <= 0) return null;

      this.observationsLeft[observer] -= 1;

      const collapsed = Array.from({ length: this.size }, () =>
        Array(this.size).fill(null)
      );
      const betrayers = []; // 坍缩为非多数颜色的棋子

      for (const st of this.moveHistory) {
        let color;
        if (
          precomputedCollapsed &&
          precomputedCollapsed[st.r] &&
          (precomputedCollapsed[st.r][st.c] === "B" ||
            precomputedCollapsed[st.r][st.c] === "W")
        ) {
          color = precomputedCollapsed[st.r][st.c];
        } else {
          const isBlack = Math.random() * 100 < st.prob;
          color = isBlack ? "B" : "W";
        }
        collapsed[st.r][st.c] = color;

        const expectedColor = st.prob >= 50 ? "B" : "W";
        if (color !== expectedColor) {
          betrayers.push({
            r: st.r,
            c: st.c,
            prob: st.prob,
            actual: color,
            coord: this.formatCoord(st.r, st.c),
          });
        }
      }

      const lines = this.detectWinningLines(collapsed);
      const blackWon = lines.B.length > 0;
      const whiteWon = lines.W.length > 0;

      let winner = null;
      let winReason = "";

      if (blackWon && whiteWon) {
        // 规则：双方同时连成五子 -> 观测方获胜
        winner = observer;
        winReason = `双方同时连成五子！根据规则，由发起观测的${
          observer === "B" ? "黑方" : "白方"
        }获胜。`;
      } else if (blackWon) {
        winner = "B";
        const maxLen = Math.max(...lines.B.map((l) => l.length));
        winReason =
          observer === "B"
            ? `黑方观测成功，连成 ${maxLen} 子获胜！`
            : `白方观测时触发黑方连成 ${maxLen} 子，黑方获胜！`;
      } else if (whiteWon) {
        winner = "W";
        const maxLen = Math.max(...lines.W.map((l) => l.length));
        winReason =
          observer === "W"
            ? `白方观测成功，连成 ${maxLen} 子获胜！`
            : `黑方观测时触发白方连成 ${maxLen} 子，白方获胜！`;
      }

      this.collapsedGrid = collapsed;
      this.winningLines = lines;

      const obsNumber =
        MAX_OBSERVATIONS * 2 -
        this.observationsLeft.B -
        this.observationsLeft.W;

      const record = {
        id: obsNumber,
        observer,
        observerAttempt: MAX_OBSERVATIONS - this.observationsLeft[observer],
        moveNumber: this.moveHistory.length,
        blackWon,
        whiteWon,
        winner,
        winReason,
        betrayerCount: betrayers.length,
        betrayers,
        blackMaxRun: this.getMaxRun(collapsed, "B"),
        whiteMaxRun: this.getMaxRun(collapsed, "W"),
      };

      this.lastObservation = record;
      this.observationLog.unshift(record);

      if (winner) {
        this.winner = winner;
        this.winReason = winReason;
        this.phase = "gameover";
      } else if (
        this.observationsLeft.B === 0 &&
        this.observationsLeft.W === 0
      ) {
        this.winner = "D";
        this.winReason = "双方 5 次观测机会均已用尽且未决出五连，本局平局！";
        this.phase = "gameover";
      } else {
        this.phase = "observed";
      }

      return record;
    }

    /** 观测未分胜负后，恢复量子叠加态并切换至对手回合 */
    restoreQuantumState() {
      if (this.phase !== "observed") return false;
      this.collapsedGrid = null;
      this.winningLines = { B: [], W: [] };
      this._advanceTurnOrDraw();
      return true;
    }

    _advanceTurnOrDraw() {
      if (this.moveHistory.length >= this.size * this.size) {
        this.winner = "D";
        this.winReason = "棋盘已落满，未决出胜负，本局平局！";
        this.phase = "gameover";
        return;
      }
      this.currentPlayer = this.currentPlayer === "B" ? "W" : "B";
      this.phase = "place";
    }

    /** 检测坍缩盘面中所有长度 >= 5 的连续线段（无长连禁手） */
    detectWinningLines(board) {
      const result = { B: [], W: [] };
      const n = this.size;

      for (let r = 0; r < n; r++) {
        for (let c = 0; c < n; c++) {
          const color = board[r][c];
          if (!color) continue;

          for (const [dr, dc] of DIRS) {
            const pr = r - dr;
            const pc = c - dc;
            // 只从连续线段的起点出发计数，避免重复
            if (
              pr >= 0 &&
              pr < n &&
              pc >= 0 &&
              pc < n &&
              board[pr][pc] === color
            ) {
              continue;
            }

            const cells = [{ r, c }];
            let nr = r + dr;
            let nc = c + dc;
            while (
              nr >= 0 &&
              nr < n &&
              nc >= 0 &&
              nc < n &&
              board[nr][nc] === color
            ) {
              cells.push({ r: nr, c: nc });
              nr += dr;
              nc += dc;
            }

            if (cells.length >= 5) {
              result[color].push(cells);
            }
          }
        }
      }
      return result;
    }

    /** 获取某颜色在坍缩盘面中的最长连子数 */
    getMaxRun(board, color) {
      const n = this.size;
      let maxRun = 0;
      for (let r = 0; r < n; r++) {
        for (let c = 0; c < n; c++) {
          if (board[r][c] !== color) continue;
          for (const [dr, dc] of DIRS) {
            const pr = r - dr;
            const pc = c - dc;
            if (
              pr >= 0 &&
              pr < n &&
              pc >= 0 &&
              pc < n &&
              board[pr][pc] === color
            ) {
              continue;
            }
            let len = 1;
            let nr = r + dr;
            let nc = c + dc;
            while (
              nr >= 0 &&
              nr < n &&
              nc >= 0 &&
              nc < n &&
              board[nr][nc] === color
            ) {
              len++;
              nr += dr;
              nc += dc;
            }
            if (len > maxRun) maxRun = len;
          }
        }
      }
      return maxRun;
    }

    /** 找出盘面上所有已落满 5 颗棋子的窗口，按精确成五概率排序 */
    findTopCandidateLines(limit = 4) {
      if (this.moveHistory.length < 5) return [];
      const n = this.size;
      const lines = [];

      for (let r = 0; r < n; r++) {
        for (let c = 0; c < n; c++) {
          if (!this.grid[r][c]) continue;
          for (const [dr, dc] of DIRS) {
            const endR = r + dr * 4;
            const endC = c + dc * 4;
            if (endR < 0 || endR >= n || endC < 0 || endC >= n) continue;

            let pBlack = 1;
            let pWhite = 1;
            let full = true;
            const cells = [];
            for (let k = 0; k < 5; k++) {
              const st = this.grid[r + dr * k][c + dc * k];
              if (!st) {
                full = false;
                break;
              }
              pBlack *= st.prob / 100;
              pWhite *= (100 - st.prob) / 100;
              cells.push({ r: st.r, c: st.c, prob: st.prob });
            }
            if (!full) continue;

            if (pBlack >= 0.005) {
              lines.push({
                color: "B",
                prob: pBlack,
                cells,
                label: `${this.formatCoord(cells[0].r, cells[0].c)}–${this.formatCoord(cells[4].r, cells[4].c)}`,
              });
            }
            if (pWhite >= 0.005) {
              lines.push({
                color: "W",
                prob: pWhite,
                cells,
                label: `${this.formatCoord(cells[0].r, cells[0].c)}–${this.formatCoord(cells[4].r, cells[4].c)}`,
              });
            }
          }
        }
      }

      lines.sort((a, b) => b.prob - a.prob);
      return lines.slice(0, limit);
    }

    /**
     * 蒙特卡洛估算：若此刻由 observer 发起观测，双方胜率与未分胜负概率
     * 仅扫描实际存在 5 连窗口的棋子集合，速度极快
     */
    estimateObservationOdds(observer = this.currentPlayer, trials = 3000) {
      const n = this.size;
      if (this.moveHistory.length < 5) {
        return { blackWin: 0, whiteWin: 0, none: 1, hasAnyWindow: false };
      }

      // 提取所有已填满 5 颗棋子的窗口，索引映射到 moveHistory
      const stoneIndex = new Map();
      this.moveHistory.forEach((st, idx) => {
        stoneIndex.set(st.r * n + st.c, idx);
      });

      const windows = [];
      for (let r = 0; r < n; r++) {
        for (let c = 0; c < n; c++) {
          if (!this.grid[r][c]) continue;
          for (const [dr, dc] of DIRS) {
            const endR = r + dr * 4;
            const endC = c + dc * 4;
            if (endR < 0 || endR >= n || endC < 0 || endC >= n) continue;
            const w = [];
            let ok = true;
            for (let k = 0; k < 5; k++) {
              const idx = stoneIndex.get((r + dr * k) * n + (c + dc * k));
              if (idx === undefined) {
                ok = false;
                break;
              }
              w.push(idx);
            }
            if (ok) windows.push(w);
          }
        }
      }

      if (windows.length === 0) {
        return { blackWin: 0, whiteWin: 0, none: 1, hasAnyWindow: false };
      }

      const probs = this.moveHistory.map((st) => st.prob / 100);
      const count = probs.length;
      const sample = new Uint8Array(count); // 1 = Black, 0 = White
      let bWins = 0;
      let wWins = 0;

      for (let t = 0; t < trials; t++) {
        for (let i = 0; i < count; i++) {
          sample[i] = Math.random() < probs[i] ? 1 : 0;
        }
        let bLine = false;
        let wLine = false;
        for (let j = 0; j < windows.length; j++) {
          const win = windows[j];
          const c0 = sample[win[0]];
          if (
            sample[win[1]] === c0 &&
            sample[win[2]] === c0 &&
            sample[win[3]] === c0 &&
            sample[win[4]] === c0
          ) {
            if (c0 === 1) bLine = true;
            else wLine = true;
            if (bLine && wLine) break;
          }
        }

        if (bLine && wLine) {
          if (observer === "B") bWins++;
          else wWins++;
        } else if (bLine) {
          bWins++;
        } else if (wLine) {
          wWins++;
        }
      }

      const blackWin = bWins / trials;
      const whiteWin = wWins / trials;
      return {
        blackWin,
        whiteWin,
        none: Math.max(0, 1 - blackWin - whiteWin),
        hasAnyWindow: true,
      };
    }
  }

  global.QuantumGomokuEngine = QuantumGomokuEngine;
})(window);
