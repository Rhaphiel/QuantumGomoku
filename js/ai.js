/**
 * 量子五子棋 AI 对手
 * 基于「连线概率乘积期望」评估攻防与量子观测时机
 */
(function (global) {
  const DIRS = [
    [0, 1],
    [1, 0],
    [1, 1],
    [1, -1],
  ];

  function stoneProbForColor(stone, color) {
    if (!stone) return null;
    return color === "B" ? stone.prob / 100 : (100 - stone.prob) / 100;
  }

  function nextProbForColor(engine, color) {
    const pBlack = engine.getNextProb(color);
    return color === "B" ? pBlack / 100 : (100 - pBlack) / 100;
  }

  /** 生成候选落子点（已有棋子周围 2 格内） */
  function getCandidates(engine) {
    const n = engine.size;
    if (engine.moveHistory.length === 0) {
      const mid = Math.floor(n / 2);
      return [{ r: mid, c: mid }];
    }

    const visited = new Set();
    const list = [];
    for (const st of engine.moveHistory) {
      for (let dr = -2; dr <= 2; dr++) {
        for (let dc = -2; dc <= 2; dc++) {
          const nr = st.r + dr;
          const nc = st.c + dc;
          if (nr < 0 || nr >= n || nc < 0 || nc >= n) continue;
          if (engine.grid[nr][nc] !== null) continue;
          const key = nr * n + nc;
          if (!visited.has(key)) {
            visited.add(key);
            list.push({ r: nr, c: nc });
          }
        }
      }
    }
    return list;
  }

  /** 评估在 (r, c) 落下指定黑概率 prob 的综合价值 */
  function evaluateMove(engine, r, c, aiColor, probBlack) {
    const oppColor = aiColor === "B" ? "W" : "B";
    const myProb = aiColor === "B" ? probBlack / 100 : (100 - probBlack) / 100;
    const myOppProb = 1 - myProb; // 我方棋子坍缩成对方颜色的概率
    const oppNextProb = nextProbForColor(engine, oppColor);
    const n = engine.size;
    const mid = (n - 1) / 2;

    let score = 0;

    // 中心倾向微调
    const distCenter = Math.hypot(r - mid, c - mid);
    score += Math.max(0, 8 - distCenter * 0.6);

    for (const [dr, dc] of DIRS) {
      // 枚举包含 (r, c) 的所有 5 连窗口
      for (let offset = -4; offset <= 0; offset++) {
        const sr = r + dr * offset;
        const sc = c + dc * offset;
        const er = sr + dr * 4;
        const ec = sc + dc * 4;
        if (sr < 0 || sr >= n || sc < 0 || sc >= n) continue;
        if (er < 0 || er >= n || ec < 0 || ec >= n) continue;

        let filled = 0;
        let myProd = 1;
        let oppProd = 1;

        for (let k = 0; k < 5; k++) {
          const cr = sr + dr * k;
          const cc = sc + dc * k;
          if (cr === r && cc === c) continue;
          const st = engine.grid[cr][cc];
          if (st) {
            filled++;
            myProd *= stoneProbForColor(st, aiColor);
            oppProd *= stoneProbForColor(st, oppColor);
          }
        }

        // 1. 进攻分：本手加入后该窗口的成五潜力
        const newFilled = filled + 1;
        const newMyProd = myProd * myProb;
        if (newFilled === 5) {
          // 立刻构成完整 5 子窗口！按精确成五概率大幅加权
          score += newMyProd * 1800;
        } else if (newFilled === 4) {
          score += newMyProd * 380;
        } else if (newFilled === 3) {
          score += newMyProd * 85;
        } else if (newFilled === 2) {
          score += newMyProd * 18;
        } else {
          score += newMyProd * 2;
        }

        // 2. 防守分：阻止对手在此窗口凑成高概率 5 连
        // 放我方棋子后，对手在此处从"空位(潜在oppNextProb)"变为"myOppProb"
        const suppression = Math.max(0, oppNextProb - myOppProb);
        if (filled === 4) {
          // 对手已有 4 子，若不堵对手下一手成高概率五连
          // 注意：堵住后该窗口仍满 5 子，会给对手留下 oppProd * myOppProb 的残余概率
          const threatBefore = oppProd * oppNextProb;
          const threatAfter = oppProd * myOppProb;
          score += (threatBefore - threatAfter) * 1650;
          // 惩罚用弱子帮对手凑满 5 子却仍有高残余胜率的情况
          score -= threatAfter * 450;
        } else if (filled === 3) {
          score += oppProd * suppression * 420;
        } else if (filled === 2) {
          score += oppProd * suppression * 72;
        } else if (filled === 1) {
          score += oppProd * suppression * 10;
        }
      }
    }

    // 加入极小随机扰动，避免每局棋路完全机械一致
    score += Math.random() * 2.5;
    return score;
  }

  function chooseMove(engine, aiColor) {
    const candidates = getCandidates(engine);
    if (candidates.length === 0) return null;
    const allowedProbs = engine.getAllowedProbs(aiColor);
    if (candidates.length === 1) {
      return { r: candidates[0].r, c: candidates[0].c, prob: allowedProbs[0] };
    }

    let best = { r: candidates[0].r, c: candidates[0].c, prob: allowedProbs[0] };
    let bestScore = -Infinity;

    for (const prob of allowedProbs) {
      for (const pt of candidates) {
        const sc = evaluateMove(engine, pt.r, pt.c, aiColor, prob);
        if (sc > bestScore) {
          bestScore = sc;
          best = { r: pt.r, c: pt.c, prob };
        }
      }
    }
    return best;
  }

  /** 判断 AI 落子后是否应该发起量子观测 */
  function shouldObserve(engine, aiColor) {
    if (engine.phase !== "decide" || engine.currentPlayer !== aiColor) {
      return false;
    }
    const left = engine.observationsLeft[aiColor];
    if (left <= 0 || engine.getStoneCount() < 5) return false;

    const odds = engine.estimateObservationOdds(aiColor, 2400);
    if (!odds.hasAnyWindow) return false;

    const myWin = aiColor === "B" ? odds.blackWin : odds.whiteWin;
    const oppWin = aiColor === "B" ? odds.whiteWin : odds.blackWin;

    // 若对手胜率高于己方，不要主动给对手送观测（除非双方胜率都极高且己方略优）
    if (myWin < 0.08) return false;
    if (oppWin > myWin * 1.05) return false;

    // 强机会：胜率 >= 40% 且占优
    if (myWin >= 0.4 && myWin >= oppWin * 1.15) return true;
    // 中等好机会：胜率 >= 24% 且显著压制对手
    if (myWin >= 0.24 && myWin >= oppWin * 1.65) return true;
    // 观测次数充裕（>=3次）时可积极搏杀，类似视频中的策略
    if (left >= 3 && myWin >= 0.16 && myWin >= oppWin * 2.1) return true;
    // 仅剩 1 次机会时谨慎一点，要求更高胜率
    if (left === 1 && myWin >= 0.32 && myWin >= oppWin * 1.35) return true;

    return false;
  }

  global.QuantumAI = {
    chooseMove,
    shouldObserve,
  };
})(window);
