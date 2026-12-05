/**
 * Strategic Quoridor AI (Easy / Normal / Hard)
 * Uses BFS shortest-path differentials and focused candidate wall pruning
 * so responses stay snappy (<120ms) on iPad Safari.
 */

import { QuoridorEngine, WALL_GRID } from './engine.js';

function createTempEngine(engine) {
  const temp = new QuoridorEngine();
  temp.restoreState(engine.cloneState());
  return temp;
}

function evaluateState(sim, aiIdx) {
  const oppIdx = 1 - aiIdx;
  if (sim.winner === aiIdx) return 10000;
  if (sim.winner === oppIdx) return -10000;

  const aiDist = sim.shortestDistance(aiIdx);
  const oppDist = sim.shortestDistance(oppIdx);

  // Lower aiDist is better, higher oppDist is better
  const distScore = (oppDist - aiDist) * 14;
  const wallScore = (sim.wallsRemaining[aiIdx] - sim.wallsRemaining[oppIdx]) * 2.2;

  // Mild preference for central columns early on
  const centerBonus = (4 - Math.abs(sim.pawns[aiIdx].col - 4)) * 0.25;
  return distScore + wallScore + centerBonus;
}

/**
 * Collect strategic candidate walls near the opponent's shortest path
 * and around both pawns to avoid brute-forcing irrelevant corners.
 */
function getCandidateWalls(sim, playerIdx, limit = 26) {
  if (sim.wallsRemaining[playerIdx] <= 0) return [];
  const oppIdx = 1 - playerIdx;
  const oppPath = sim.shortestPath(oppIdx) || [];
  const oppPawn = sim.pawns[oppIdx];
  const myPawn = sim.pawns[playerIdx];

  const seen = new Set();
  const candidates = [];

  const tryAdd = (r, c, orientation, priority) => {
    if (r < 0 || r >= WALL_GRID || c < 0 || c >= WALL_GRID) return;
    const key = `${r},${c},${orientation}`;
    if (seen.has(key)) return;
    seen.add(key);
    if (sim.validateWallPlacement(r, c, orientation, playerIdx).valid) {
      candidates.push({ type: 'wall', r, c, orientation, priority });
    }
  };

  // Walls directly cutting across the opponent's next steps along their shortest path
  for (let i = 0; i < Math.min(oppPath.length - 1, 7); i++) {
    const a = oppPath[i];
    const b = oppPath[i + 1];
    const prio = 20 - i * 2;
    if (a.row !== b.row) {
      const wr = Math.min(a.row, b.row);
      tryAdd(wr, a.col, 'H', prio);
      tryAdd(wr, a.col - 1, 'H', prio);
    } else if (a.col !== b.col) {
      const wc = Math.min(a.col, b.col);
      tryAdd(a.row, wc, 'V', prio);
      tryAdd(a.row - 1, wc, 'V', prio);
    }
  }

  // Defensive / flanking walls around opponent and existing walls
  for (let dr = -1; dr <= 1; dr++) {
    for (let dc = -1; dc <= 1; dc++) {
      tryAdd(oppPawn.row + dr, oppPawn.col + dc, 'H', 6);
      tryAdd(oppPawn.row + dr, oppPawn.col + dc, 'V', 6);
    }
  }

  // Occasional protective wall near own pawn
  tryAdd(myPawn.row, myPawn.col, 'V', 2);
  tryAdd(myPawn.row - 1, myPawn.col - 1, 'V', 2);

  candidates.sort((a, b) => b.priority - a.priority);
  return candidates.slice(0, limit);
}

function getBestResponseScore(sim, aiIdx) {
  const oppIdx = 1 - aiIdx;
  if (sim.winner !== null) return evaluateState(sim, aiIdx);

  // Opponent's best pawn move
  let worstForAi = Infinity;
  const oppMoves = sim.getLegalPawnMoves(oppIdx);
  for (const m of oppMoves) {
    const next = createTempEngine(sim);
    next.movePawn(m.row, m.col);
    const sc = evaluateState(next, aiIdx);
    if (sc < worstForAi) worstForAi = sc;
  }

  // Opponent's top blocking walls (pruned for speed)
  if (sim.wallsRemaining[oppIdx] > 0) {
    const oppWalls = getCandidateWalls(sim, oppIdx, 8);
    for (const w of oppWalls) {
      const next = createTempEngine(sim);
      next.placeWall(w.r, w.c, w.orientation);
      const sc = evaluateState(next, aiIdx);
      if (sc < worstForAi) worstForAi = sc;
    }
  }

  return worstForAi;
}

export function chooseAIMove(engine, difficulty = 'normal') {
  const aiIdx = engine.currentPlayer;
  const oppIdx = 1 - aiIdx;
  const pawnMoves = engine.getLegalPawnMoves(aiIdx);

  // Immediate winning move always taken
  const goalRow = aiIdx === 0 ? 0 : 8;
  const winningMove = pawnMoves.find((m) => m.row === goalRow);
  if (winningMove) {
    return { type: 'move', row: winningMove.row, col: winningMove.col };
  }

  const baseAiDist = engine.shortestDistance(aiIdx);
  const baseOppDist = engine.shortestDistance(oppIdx);

  // Easy AI: Mostly follows shortest path, occasional simple wall
  if (difficulty === 'easy') {
    const scoredMoves = pawnMoves.map((m) => {
      const sim = createTempEngine(engine);
      sim.movePawn(m.row, m.col);
      return {
        action: { type: 'move', row: m.row, col: m.col },
        score: -sim.shortestDistance(aiIdx) * 10 + Math.random() * 3.5,
      };
    });

    if (
      engine.wallsRemaining[aiIdx] > 0 &&
      baseOppDist <= 4 &&
      Math.random() < 0.35
    ) {
      const walls = getCandidateWalls(engine, aiIdx, 8);
      if (walls.length > 0) {
        const pick = walls[Math.floor(Math.random() * Math.min(3, walls.length))];
        return { type: 'wall', r: pick.r, c: pick.c, orientation: pick.orientation };
      }
    }

    scoredMoves.sort((a, b) => b.score - a.score);
    return scoredMoves[0].action;
  }

  // Normal AI: 1-ply evaluation with smart wall consideration
  if (difficulty === 'normal') {
    const options = [];
    for (const m of pawnMoves) {
      const sim = createTempEngine(engine);
      sim.movePawn(m.row, m.col);
      const score = evaluateState(sim, aiIdx) + (Math.random() - 0.5) * 1.6;
      options.push({ action: { type: 'move', row: m.row, col: m.col }, score });
    }

    // Consider walls especially if opponent is ahead or close to winning
    const shouldCheckWalls =
      engine.wallsRemaining[aiIdx] > 0 &&
      (baseOppDist <= baseAiDist + 1 || baseOppDist <= 5);

    if (shouldCheckWalls) {
      const wallCandidates = getCandidateWalls(engine, aiIdx, 16);
      for (const w of wallCandidates) {
        const sim = createTempEngine(engine);
        sim.placeWall(w.r, w.c, w.orientation);
        // Only keep walls that meaningfully lengthen opponent's path
        const newOppDist = sim.shortestDistance(oppIdx);
        if (newOppDist <= baseOppDist) continue;
        const score = evaluateState(sim, aiIdx) + (Math.random() - 0.5) * 1.4;
        options.push({
          action: { type: 'wall', r: w.r, c: w.c, orientation: w.orientation },
          score,
        });
      }
    }

    options.sort((a, b) => b.score - a.score);
    return options[0].action;
  }

  // Hard AI: 2-ply minimax with focused wall pruning
  const candidates = [];

  for (const m of pawnMoves) {
    const sim = createTempEngine(engine);
    sim.movePawn(m.row, m.col);
    const quickScore = evaluateState(sim, aiIdx);
    candidates.push({
      action: { type: 'move', row: m.row, col: m.col },
      sim,
      quickScore,
    });
  }

  if (engine.wallsRemaining[aiIdx] > 0) {
    const wallCandidates = getCandidateWalls(engine, aiIdx, 24);
    for (const w of wallCandidates) {
      const sim = createTempEngine(engine);
      sim.placeWall(w.r, w.c, w.orientation);
      const newOppDist = sim.shortestDistance(oppIdx);
      const newAiDist = sim.shortestDistance(aiIdx);
      // Prune walls that hurt AI more than opponent
      if (newOppDist - baseOppDist <= newAiDist - baseAiDist) continue;
      const quickScore = evaluateState(sim, aiIdx);
      candidates.push({
        action: { type: 'wall', r: w.r, c: w.c, orientation: w.orientation },
        sim,
        quickScore,
      });
    }
  }

  // Keep top 12 candidates for 2-ply lookahead
  candidates.sort((a, b) => b.quickScore - a.quickScore);
  const topCandidates = candidates.slice(0, 12);

  let bestAction = topCandidates[0].action;
  let bestScore = -Infinity;

  for (const cand of topCandidates) {
    const score = getBestResponseScore(cand.sim, aiIdx) + (Math.random() - 0.5) * 0.15;
    if (score > bestScore) {
      bestScore = score;
      bestAction = cand.action;
    }
  }

  return bestAction;
}
