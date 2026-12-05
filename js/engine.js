/**
 * Official 9x9 Quoridor Rules Engine
 * Coordinates:
 *   Cells: row 0..8 (top to bottom), col 0..8 (left to right)
 *   Player 0 (P1): starts at (8, 4), goal row = 0
 *   Player 1 (P2): starts at (0, 4), goal row = 8
 *   Walls: 8x8 intersection grid (r 0..7, c 0..7), orientation 'H' or 'V'
 */

export const BOARD_SIZE = 9;
export const WALL_GRID = 8;
export const INITIAL_WALLS = 10;

const DIRS = [
  [-1, 0],
  [1, 0],
  [0, -1],
  [0, 1],
];

export class QuoridorEngine {
  constructor() {
    this.reset();
  }

  reset() {
    this.pawns = [
      { row: 8, col: 4 },
      { row: 0, col: 4 },
    ];
    this.wallsRemaining = [INITIAL_WALLS, INITIAL_WALLS];
    this.hWalls = new Uint8Array(WALL_GRID * WALL_GRID);
    this.vWalls = new Uint8Array(WALL_GRID * WALL_GRID);
    this.wallList = []; // Ordered list of placed walls: { r, c, orientation, player }
    this.currentPlayer = 0;
    this.winner = null;
    this.turnCount = 0;
    this.lastAction = null;
    this.history = [];
  }

  cloneState() {
    return {
      pawns: [
        { row: this.pawns[0].row, col: this.pawns[0].col },
        { row: this.pawns[1].row, col: this.pawns[1].col },
      ],
      wallsRemaining: [this.wallsRemaining[0], this.wallsRemaining[1]],
      hWalls: new Uint8Array(this.hWalls),
      vWalls: new Uint8Array(this.vWalls),
      wallList: this.wallList.map((w) => ({ ...w })),
      currentPlayer: this.currentPlayer,
      winner: this.winner,
      turnCount: this.turnCount,
      lastAction: this.lastAction ? { ...this.lastAction } : null,
    };
  }

  restoreState(snap) {
    this.pawns = [
      { row: snap.pawns[0].row, col: snap.pawns[0].col },
      { row: snap.pawns[1].row, col: snap.pawns[1].col },
    ];
    this.wallsRemaining = [snap.wallsRemaining[0], snap.wallsRemaining[1]];
    this.hWalls = new Uint8Array(snap.hWalls);
    this.vWalls = new Uint8Array(snap.vWalls);
    this.wallList = snap.wallList.map((w) => ({ ...w }));
    this.currentPlayer = snap.currentPlayer;
    this.winner = snap.winner;
    this.turnCount = snap.turnCount;
    this.lastAction = snap.lastAction ? { ...snap.lastAction } : null;
  }

  static inBounds(r, c) {
    return r >= 0 && r < BOARD_SIZE && c >= 0 && c < BOARD_SIZE;
  }

  isEdgeBlocked(r1, c1, r2, c2) {
    const dr = r2 - r1;
    const dc = c2 - c1;
    if (dr === -1 && dc === 0) {
      // Moving up from (r1, c1) to (r1 - 1, c1)
      const wr = r1 - 1;
      if (c1 < WALL_GRID && this.hWalls[wr * WALL_GRID + c1]) return true;
      if (c1 > 0 && this.hWalls[wr * WALL_GRID + (c1 - 1)]) return true;
      return false;
    }
    if (dr === 1 && dc === 0) {
      // Moving down from (r1, c1) to (r1 + 1, c1)
      const wr = r1;
      if (c1 < WALL_GRID && this.hWalls[wr * WALL_GRID + c1]) return true;
      if (c1 > 0 && this.hWalls[wr * WALL_GRID + (c1 - 1)]) return true;
      return false;
    }
    if (dr === 0 && dc === -1) {
      // Moving left from (r1, c1) to (r1, c1 - 1)
      const wc = c1 - 1;
      if (r1 < WALL_GRID && this.vWalls[r1 * WALL_GRID + wc]) return true;
      if (r1 > 0 && this.vWalls[(r1 - 1) * WALL_GRID + wc]) return true;
      return false;
    }
    if (dr === 0 && dc === 1) {
      // Moving right from (r1, c1) to (r1, c1 + 1)
      const wc = c1;
      if (r1 < WALL_GRID && this.vWalls[r1 * WALL_GRID + wc]) return true;
      if (r1 > 0 && this.vWalls[(r1 - 1) * WALL_GRID + wc]) return true;
      return false;
    }
    return true;
  }

  getLegalPawnMoves(playerIdx = this.currentPlayer) {
    if (this.winner !== null) return [];
    const me = this.pawns[playerIdx];
    const opp = this.pawns[1 - playerIdx];
    const moves = [];

    for (const [dr, dc] of DIRS) {
      const nr = me.row + dr;
      const nc = me.col + dc;
      if (!QuoridorEngine.inBounds(nr, nc)) continue;
      if (this.isEdgeBlocked(me.row, me.col, nr, nc)) continue;

      if (nr === opp.row && nc === opp.col) {
        // Face-to-face jump rule
        const jr = nr + dr;
        const jc = nc + dc;
        if (
          QuoridorEngine.inBounds(jr, jc) &&
          !this.isEdgeBlocked(nr, nc, jr, jc)
        ) {
          moves.push({ row: jr, col: jc, isJump: true });
        } else {
          // Blocked behind opponent: diagonal side-steps allowed if not blocked
          const sideDirs = [
            [dc, dr],
            [-dc, -dr],
          ];
          for (const [srOff, scOff] of sideDirs) {
            const sr = nr + srOff;
            const sc = nc + scOff;
            if (
              QuoridorEngine.inBounds(sr, sc) &&
              !this.isEdgeBlocked(nr, nc, sr, sc)
            ) {
              moves.push({ row: sr, col: sc, isJump: true });
            }
          }
        }
      } else {
        moves.push({ row: nr, col: nc, isJump: false });
      }
    }
    return moves;
  }

  /**
   * Fast BFS to find shortest distance from a player's current cell to their goal row.
   * Returns Infinity if unreachable.
   */
  shortestDistance(playerIdx) {
    const start = this.pawns[playerIdx];
    const goalRow = playerIdx === 0 ? 0 : BOARD_SIZE - 1;
    if (start.row === goalRow) return 0;

    const visited = new Uint8Array(BOARD_SIZE * BOARD_SIZE);
    const queueR = new Int8Array(BOARD_SIZE * BOARD_SIZE);
    const queueC = new Int8Array(BOARD_SIZE * BOARD_SIZE);
    const queueD = new Int8Array(BOARD_SIZE * BOARD_SIZE);

    let head = 0;
    let tail = 0;
    visited[start.row * BOARD_SIZE + start.col] = 1;
    queueR[tail] = start.row;
    queueC[tail] = start.col;
    queueD[tail] = 0;
    tail++;

    while (head < tail) {
      const r = queueR[head];
      const c = queueC[head];
      const d = queueD[head];
      head++;

      for (let i = 0; i < 4; i++) {
        const nr = r + DIRS[i][0];
        const nc = c + DIRS[i][1];
        if (nr < 0 || nr >= BOARD_SIZE || nc < 0 || nc >= BOARD_SIZE) continue;
        const idx = nr * BOARD_SIZE + nc;
        if (visited[idx]) continue;
        if (this.isEdgeBlocked(r, c, nr, nc)) continue;
        if (nr === goalRow) return d + 1;
        visited[idx] = 1;
        queueR[tail] = nr;
        queueC[tail] = nc;
        queueD[tail] = d + 1;
        tail++;
      }
    }
    return Infinity;
  }

  /**
   * Returns shortest path array of { row, col } from player's position to goal row.
   */
  shortestPath(playerIdx) {
    const start = this.pawns[playerIdx];
    const goalRow = playerIdx === 0 ? 0 : BOARD_SIZE - 1;
    const total = BOARD_SIZE * BOARD_SIZE;
    const visited = new Uint8Array(total);
    const parent = new Int16Array(total).fill(-1);
    const queue = new Int16Array(total);

    const startIdx = start.row * BOARD_SIZE + start.col;
    if (start.row === goalRow) return [{ row: start.row, col: start.col }];

    let head = 0;
    let tail = 0;
    visited[startIdx] = 1;
    queue[tail++] = startIdx;

    let goalIdx = -1;
    while (head < tail) {
      const curr = queue[head++];
      const r = Math.floor(curr / BOARD_SIZE);
      const c = curr % BOARD_SIZE;

      for (let i = 0; i < 4; i++) {
        const nr = r + DIRS[i][0];
        const nc = c + DIRS[i][1];
        if (nr < 0 || nr >= BOARD_SIZE || nc < 0 || nc >= BOARD_SIZE) continue;
        const nextIdx = nr * BOARD_SIZE + nc;
        if (visited[nextIdx]) continue;
        if (this.isEdgeBlocked(r, c, nr, nc)) continue;
        visited[nextIdx] = 1;
        parent[nextIdx] = curr;
        if (nr === goalRow) {
          goalIdx = nextIdx;
          head = tail;
          break;
        }
        queue[tail++] = nextIdx;
      }
    }

    if (goalIdx === -1) return null;
    const path = [];
    let cur = goalIdx;
    while (cur !== -1) {
      path.push({ row: Math.floor(cur / BOARD_SIZE), col: cur % BOARD_SIZE });
      cur = parent[cur];
    }
    path.reverse();
    return path;
  }

  validateWallPlacement(r, c, orientation, playerIdx = this.currentPlayer) {
    if (this.winner !== null) {
      return { valid: false, reason: 'game-over' };
    }
    if (this.wallsRemaining[playerIdx] <= 0) {
      return { valid: false, reason: 'no-walls' };
    }
    if (r < 0 || r >= WALL_GRID || c < 0 || c >= WALL_GRID) {
      return { valid: false, reason: 'out-of-bounds' };
    }

    const idx = r * WALL_GRID + c;
    // Cannot share the same center intersection with any H or V wall
    if (this.hWalls[idx] || this.vWalls[idx]) {
      return { valid: false, reason: 'overlap' };
    }

    if (orientation === 'H') {
      if (c > 0 && this.hWalls[r * WALL_GRID + (c - 1)]) {
        return { valid: false, reason: 'overlap' };
      }
      if (c < WALL_GRID - 1 && this.hWalls[r * WALL_GRID + (c + 1)]) {
        return { valid: false, reason: 'overlap' };
      }
    } else if (orientation === 'V') {
      if (r > 0 && this.vWalls[(r - 1) * WALL_GRID + c]) {
        return { valid: false, reason: 'overlap' };
      }
      if (r < WALL_GRID - 1 && this.vWalls[(r + 1) * WALL_GRID + c]) {
        return { valid: false, reason: 'overlap' };
      }
    } else {
      return { valid: false, reason: 'invalid-orientation' };
    }

    // Temporarily place wall and verify both players still have a valid path
    const arr = orientation === 'H' ? this.hWalls : this.vWalls;
    arr[idx] = 1;
    const p0Reachable = this.shortestDistance(0) < Infinity;
    const p1Reachable = p0Reachable && this.shortestDistance(1) < Infinity;
    arr[idx] = 0;

    if (!p0Reachable || !p1Reachable) {
      return { valid: false, reason: 'blocks-path' };
    }

    return { valid: true, reason: null };
  }

  movePawn(row, col) {
    if (this.winner !== null) return { ok: false, reason: 'game-over' };
    const legal = this.getLegalPawnMoves(this.currentPlayer);
    const match = legal.find((m) => m.row === row && m.col === col);
    if (!match) return { ok: false, reason: 'illegal-move' };

    this.history.push(this.cloneState());
    const player = this.currentPlayer;
    const from = { ...this.pawns[player] };
    this.pawns[player] = { row, col };
    this.turnCount += 1;
    this.lastAction = { type: 'move', player, from, to: { row, col } };

    const goalRow = player === 0 ? 0 : BOARD_SIZE - 1;
    if (row === goalRow) {
      this.winner = player;
    } else {
      this.currentPlayer = 1 - player;
    }
    return { ok: true, winner: this.winner };
  }

  placeWall(r, c, orientation) {
    const check = this.validateWallPlacement(r, c, orientation, this.currentPlayer);
    if (!check.valid) return { ok: false, reason: check.reason };

    this.history.push(this.cloneState());
    const player = this.currentPlayer;
    const idx = r * WALL_GRID + c;
    if (orientation === 'H') {
      this.hWalls[idx] = 1;
    } else {
      this.vWalls[idx] = 1;
    }
    this.wallsRemaining[player] -= 1;
    this.wallList.push({ r, c, orientation, player });
    this.turnCount += 1;
    this.lastAction = { type: 'wall', player, r, c, orientation };
    this.currentPlayer = 1 - player;
    return { ok: true };
  }

  canUndo() {
    return this.history.length > 0;
  }

  undo(steps = 1) {
    let undone = 0;
    while (undone < steps && this.history.length > 0) {
      const prev = this.history.pop();
      this.restoreState(prev);
      undone++;
    }
    return undone > 0;
  }
}
