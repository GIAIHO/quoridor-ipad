/**
 * Quoridor iPad No-Scroll Board Game — UI & Interaction Controller
 */

import { QuoridorEngine, BOARD_SIZE, WALL_GRID, INITIAL_WALLS } from './engine.js';
import { chooseAIMove } from './ai.js';
import { soundFX } from './sound.js';

const SVG_NS = 'http://www.w3.org/2000/svg';
const PAD = 18;
const CELL = 80;
const GAP = 18;
const STEP = CELL + GAP; // 98
const INTERSECTION_OFFSET = PAD + CELL + GAP / 2; // 107

const MODE_LABELS = {
  pvp: '2인 대전',
  'ai-easy': 'AI 입문',
  'ai-normal': 'AI 보통',
  'ai-hard': 'AI 고수',
};

const REASON_MESSAGES = {
  'no-walls': '남은 벽이 없습니다',
  overlap: '다른 벽과 겹치거나 교차할 수 없습니다',
  'blocks-path': '상대나 나의 목표 경로를 완전히 막을 수 없습니다',
};

class QuoridorApp {
  constructor() {
    this.engine = new QuoridorEngine();
    this.gameMode = 'pvp'; // 'pvp' | 'ai-easy' | 'ai-normal' | 'ai-hard'
    this.actionMode = 'move'; // 'move' | 'wall-h' | 'wall-v'
    this.stagedWall = null; // { r, c, orientation } for touch staging
    this.hoverWall = null; // { r, c, orientation } for mouse hover
    this.isDraggingWall = false;
    this.aiThinking = false;
    this.aiTimer = null;
    this.toastTimer = null;
    this.tabletopFlip = false;

    this.cacheDom();
    this.buildWallRacks();
    this.initBoardSvg();
    this.bindEvents();
    this.renderAll();
  }

  cacheDom() {
    this.appEl = document.getElementById('app');
    this.boardSvg = document.getElementById('board-svg');
    this.toastEl = document.getElementById('board-toast');

    this.cardP1 = document.getElementById('card-p1');
    this.cardP2 = document.getElementById('card-p2');
    this.p1Name = document.getElementById('p1-name');
    this.p2Name = document.getElementById('p2-name');
    this.p1WallsNum = document.getElementById('p1-walls-num');
    this.p2WallsNum = document.getElementById('p2-walls-num');
    this.p1WallRack = document.getElementById('p1-wall-rack');
    this.p2WallRack = document.getElementById('p2-wall-rack');

    this.statusText = document.getElementById('status-text');
    this.portraitStatusText = document.getElementById('portrait-status-text');
    this.portraitModeBadge = document.getElementById('portrait-mode-badge');

    this.btnMove = document.getElementById('btn-action-move');
    this.btnWallH = document.getElementById('btn-action-wall-h');
    this.btnWallV = document.getElementById('btn-action-wall-v');

    this.wallConfirmBar = document.getElementById('wall-confirm-bar');
    this.btnWallRotate = document.getElementById('btn-wall-rotate');
    this.btnWallConfirm = document.getElementById('btn-wall-confirm');
    this.btnWallCancel = document.getElementById('btn-wall-cancel');

    this.btnUndo = document.getElementById('btn-undo');
    this.btnRestart = document.getElementById('btn-restart');
    this.btnRules = document.getElementById('btn-rules');
    this.btnSound = document.getElementById('btn-sound');
    this.btnTabletop = document.getElementById('btn-tabletop');
    this.btnSettings = document.getElementById('btn-settings');

    this.modePills = Array.from(document.querySelectorAll('.mode-pill'));
    this.modalModeBtns = Array.from(document.querySelectorAll('[data-select-mode]'));

    this.modalSettings = document.getElementById('modal-settings');
    this.modalRules = document.getElementById('modal-rules');
    this.modalVictory = document.getElementById('modal-victory');
    this.victoryPawn = document.getElementById('victory-pawn');
    this.victoryTitle = document.getElementById('victory-title');
    this.victorySub = document.getElementById('victory-sub');
    this.btnVictoryRematch = document.getElementById('btn-victory-rematch');
    this.btnVictoryReview = document.getElementById('btn-victory-review');
  }

  buildWallRacks() {
    [this.p1WallRack, this.p2WallRack].forEach((rack) => {
      rack.innerHTML = '';
      for (let i = 0; i < INITIAL_WALLS; i++) {
        const pip = document.createElement('span');
        pip.className = 'wall-pip';
        rack.appendChild(pip);
      }
    });
  }

  createSvgEl(tag, attrs = {}) {
    const el = document.createElementNS(SVG_NS, tag);
    for (const [k, v] of Object.entries(attrs)) {
      el.setAttribute(k, String(v));
    }
    return el;
  }

  initBoardSvg() {
    this.boardSvg.innerHTML = '';

    // Defs: realistic gradients & soft drop shadows
    const defs = this.createSvgEl('defs');
    defs.innerHTML = `
      <linearGradient id="tileGrad" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="#704f38"/>
        <stop offset="100%" stop-color="#573b28"/>
      </linearGradient>
      <linearGradient id="tileGoalP1" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="#7d4a38"/>
        <stop offset="100%" stop-color="#5f3829"/>
      </linearGradient>
      <linearGradient id="tileGoalP2" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="#485d5c"/>
        <stop offset="100%" stop-color="#374849"/>
      </linearGradient>
      <linearGradient id="wallGradH" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="#f7dfa8"/>
        <stop offset="55%" stop-color="#dfb267"/>
        <stop offset="100%" stop-color="#b47e34"/>
      </linearGradient>
      <linearGradient id="wallGradV" x1="0" y1="0" x2="1" y2="0">
        <stop offset="0%" stop-color="#f7dfa8"/>
        <stop offset="55%" stop-color="#dfb267"/>
        <stop offset="100%" stop-color="#b47e34"/>
      </linearGradient>
      <radialGradient id="pawnP1Grad" cx="34%" cy="28%" r="68%">
        <stop offset="0%" stop-color="#ffad91"/>
        <stop offset="48%" stop-color="#d95532"/>
        <stop offset="100%" stop-color="#7d220c"/>
      </radialGradient>
      <radialGradient id="pawnP2Grad" cx="34%" cy="28%" r="68%">
        <stop offset="0%" stop-color="#8be0f0"/>
        <stop offset="48%" stop-color="#1f7a8c"/>
        <stop offset="100%" stop-color="#0d3d47"/>
      </radialGradient>
      <filter id="pieceShadow" x="-30%" y="-30%" width="160%" height="160%">
        <feDropShadow dx="0" dy="5" stdDeviation="4.5" flood-color="#0f0703" flood-opacity="0.55"/>
      </filter>
      <filter id="wallShadow" x="-20%" y="-20%" width="140%" height="140%">
        <feDropShadow dx="0" dy="3" stdDeviation="2.5" flood-color="#0d0602" flood-opacity="0.6"/>
      </filter>
    `;
    this.boardSvg.appendChild(defs);

    // Layer groups
    this.layerCells = this.createSvgEl('g', { id: 'layer-cells' });
    this.layerHighlights = this.createSvgEl('g', { id: 'layer-highlights' });
    this.layerWalls = this.createSvgEl('g', { id: 'layer-walls' });
    this.layerPreview = this.createSvgEl('g', { id: 'layer-preview' });
    this.layerPawns = this.createSvgEl('g', { id: 'layer-pawns' });

    // Build static 9x9 wooden tiles
    for (let r = 0; r < BOARD_SIZE; r++) {
      for (let c = 0; c < BOARD_SIZE; c++) {
        const x = PAD + c * STEP;
        const y = PAD + r * STEP;
        let fill = 'url(#tileGrad)';
        if (r === 0) fill = 'url(#tileGoalP1)';
        else if (r === BOARD_SIZE - 1) fill = 'url(#tileGoalP2)';

        const rect = this.createSvgEl('rect', {
          x,
          y,
          width: CELL,
          height: CELL,
          rx: 10,
          fill,
          stroke: 'rgba(255, 226, 192, 0.13)',
          'stroke-width': 1.2,
          class: 'svg-cell',
          'data-row': r,
          'data-col': c,
        });
        this.layerCells.appendChild(rect);
      }
    }

    // Create two persistent pawn groups for smooth CSS transform transitions
    this.pawnEls = [0, 1].map((idx) => {
      const g = this.createSvgEl('g', { class: 'svg-pawn', id: `pawn-${idx}` });
      const halo = this.createSvgEl('circle', {
        cx: 0,
        cy: 0,
        r: 34,
        fill: 'none',
        stroke: idx === 0 ? '#ffab8e' : '#7ae0f2',
        'stroke-width': 3.5,
        class: 'svg-pawn-halo',
      });
      const body = this.createSvgEl('circle', {
        cx: 0,
        cy: 0,
        r: 28,
        fill: idx === 0 ? 'url(#pawnP1Grad)' : 'url(#pawnP2Grad)',
        stroke: 'rgba(255, 248, 238, 0.4)',
        'stroke-width': 2,
        filter: 'url(#pieceShadow)',
      });
      const cap = this.createSvgEl('circle', {
        cx: 0,
        cy: 0,
        r: 11,
        fill: idx === 0 ? 'rgba(255, 238, 224, 0.34)' : 'rgba(220, 250, 255, 0.34)',
      });
      g.appendChild(halo);
      g.appendChild(body);
      g.appendChild(cap);
      this.layerPawns.appendChild(g);
      return { g, halo };
    });

    this.boardSvg.appendChild(this.layerCells);
    this.boardSvg.appendChild(this.layerHighlights);
    this.boardSvg.appendChild(this.layerWalls);
    this.boardSvg.appendChild(this.layerPreview);
    this.boardSvg.appendChild(this.layerPawns);
  }

  bindEvents() {
    // Action mode buttons
    this.btnMove.addEventListener('click', () => this.setActionMode('move'));
    this.btnWallH.addEventListener('click', () => this.setActionMode('wall-h'));
    this.btnWallV.addEventListener('click', () => this.setActionMode('wall-v'));

    // Wall confirmation controls
    this.btnWallRotate.addEventListener('click', () => this.rotateStagedWall());
    this.btnWallConfirm.addEventListener('click', () => this.confirmStagedWall());
    this.btnWallCancel.addEventListener('click', () => this.cancelStagedWall());

    // Utility controls
    this.btnUndo.addEventListener('click', () => this.handleUndo());
    this.btnRestart.addEventListener('click', () => this.startNewGame(this.gameMode));

    // Top bar icons
    this.btnRules.addEventListener('click', () => this.openModal(this.modalRules));
    this.btnSettings.addEventListener('click', () => this.openModal(this.modalSettings));

    this.btnSound.addEventListener('click', () => {
      const next = this.btnSound.getAttribute('aria-pressed') !== 'true';
      this.btnSound.setAttribute('aria-pressed', String(next));
      soundFX.setEnabled(next);
      if (next) soundFX.playMove();
    });

    this.btnTabletop.addEventListener('click', () => {
      this.tabletopFlip = !this.tabletopFlip;
      this.appEl.setAttribute('data-tabletop', String(this.tabletopFlip));
      this.btnTabletop.setAttribute('aria-pressed', String(this.tabletopFlip));
      this.showToast(
        this.tabletopFlip
          ? '세로 마주보기 회전 켜짐 (플레이어 2 상단 반전)'
          : '세로 마주보기 회전 꺼짐'
      );
    });

    // Mode selection (both landscape pills & settings modal)
    this.modePills.forEach((btn) => {
      btn.addEventListener('click', () => {
        const mode = btn.dataset.mode;
        if (mode) this.startNewGame(mode);
      });
    });

    this.modalModeBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        const mode = btn.dataset.selectMode;
        if (mode) {
          this.closeModal(this.modalSettings);
          this.startNewGame(mode);
        }
      });
    });

    // Modals close
    document.querySelectorAll('[data-close]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const target = document.getElementById(btn.dataset.close);
        if (target) this.closeModal(target);
      });
    });

    [this.modalSettings, this.modalRules, this.modalVictory].forEach((backdrop) => {
      backdrop.addEventListener('click', (e) => {
        if (e.target === backdrop) this.closeModal(backdrop);
      });
    });

    this.btnVictoryRematch.addEventListener('click', () => {
      this.closeModal(this.modalVictory);
      this.startNewGame(this.gameMode);
    });
    this.btnVictoryReview.addEventListener('click', () => {
      this.closeModal(this.modalVictory);
    });

    // Unified Pointer Events on SVG Board (Mouse + iPad Touch + Apple Pencil)
    this.boardSvg.addEventListener('pointerdown', (e) => this.onBoardPointerDown(e));
    this.boardSvg.addEventListener('pointermove', (e) => this.onBoardPointerMove(e));
    this.boardSvg.addEventListener('pointerup', (e) => this.onBoardPointerUp(e));
    this.boardSvg.addEventListener('pointercancel', () => {
      this.isDraggingWall = false;
    });
    this.boardSvg.addEventListener('pointerleave', () => {
      if (this.hoverWall) {
        this.hoverWall = null;
        this.renderWallPreview();
      }
    });

    // Prevent pinch/gesture scroll on iPad Safari
    document.addEventListener('gesturestart', (e) => e.preventDefault(), { passive: false });
  }

  getSvgCoords(clientX, clientY) {
    const rect = this.boardSvg.getBoundingClientRect();
    const x = ((clientX - rect.left) / rect.width) * 900;
    const y = ((clientY - rect.top) / rect.height) * 900;
    return { x, y };
  }

  coordsToCell(svgX, svgY) {
    const col = Math.floor((svgX - PAD + GAP / 2) / STEP);
    const row = Math.floor((svgY - PAD + GAP / 2) / STEP);
    if (row < 0 || row >= BOARD_SIZE || col < 0 || col >= BOARD_SIZE) return null;
    return { row, col };
  }

  coordsToWallIntersection(svgX, svgY) {
    const c = Math.max(0, Math.min(WALL_GRID - 1, Math.round((svgX - INTERSECTION_OFFSET) / STEP)));
    const r = Math.max(0, Math.min(WALL_GRID - 1, Math.round((svgY - INTERSECTION_OFFSET) / STEP)));
    return { r, c };
  }

  isHumanTurn() {
    if (this.engine.winner !== null || this.aiThinking) return false;
    if (this.gameMode !== 'pvp' && this.engine.currentPlayer === 1) return false;
    return true;
  }

  onBoardPointerDown(e) {
    if (!this.isHumanTurn()) return;
    const { x, y } = this.getSvgCoords(e.clientX, e.clientY);

    if (this.actionMode === 'move') {
      const cell = this.coordsToCell(x, y);
      if (!cell) return;
      const legal = this.engine.getLegalPawnMoves();
      const match = legal.find((m) => m.row === cell.row && m.col === cell.col);
      if (match) {
        this.executePawnMove(match.row, match.col);
      }
      return;
    }

    // Wall placement mode
    const orientation = this.actionMode === 'wall-h' ? 'H' : 'V';
    const { r, c } = this.coordsToWallIntersection(x, y);

    if (e.pointerType === 'mouse') {
      // On desktop mouse: direct placement on click if valid
      this.tryPlaceWall(r, c, orientation);
      return;
    }

    // On iPad touch / Apple Pencil:
    // If tapping the exact same already-staged valid wall, confirm immediately!
    if (
      this.stagedWall &&
      this.stagedWall.r === r &&
      this.stagedWall.c === c &&
      this.stagedWall.orientation === orientation
    ) {
      const check = this.engine.validateWallPlacement(r, c, orientation);
      if (check.valid) {
        this.confirmStagedWall();
        return;
      }
    }

    // Otherwise stage and allow smooth dragging to adjust
    this.isDraggingWall = true;
    this.stagedWall = { r, c, orientation };
    this.updateWallConfirmBar();
    this.renderWallPreview();
  }

  onBoardPointerMove(e) {
    if (!this.isHumanTurn()) return;
    if (this.actionMode === 'move') return;

    const { x, y } = this.getSvgCoords(e.clientX, e.clientY);
    const orientation = this.actionMode === 'wall-h' ? 'H' : 'V';
    const { r, c } = this.coordsToWallIntersection(x, y);

    if (e.pointerType === 'mouse' && !this.isDraggingWall) {
      if (
        !this.hoverWall ||
        this.hoverWall.r !== r ||
        this.hoverWall.c !== c ||
        this.hoverWall.orientation !== orientation
      ) {
        this.hoverWall = { r, c, orientation };
        this.renderWallPreview();
      }
      return;
    }

    if (this.isDraggingWall) {
      if (
        !this.stagedWall ||
        this.stagedWall.r !== r ||
        this.stagedWall.c !== c ||
        this.stagedWall.orientation !== orientation
      ) {
        this.stagedWall = { r, c, orientation };
        this.updateWallConfirmBar();
        this.renderWallPreview();
      }
    }
  }

  onBoardPointerUp() {
    if (this.isDraggingWall) {
      this.isDraggingWall = false;
      if (this.stagedWall) {
        const check = this.engine.validateWallPlacement(
          this.stagedWall.r,
          this.stagedWall.c,
          this.stagedWall.orientation
        );
        if (!check.valid && REASON_MESSAGES[check.reason]) {
          this.showToast(REASON_MESSAGES[check.reason]);
        }
      }
    }
  }

  setActionMode(mode) {
    if (!this.isHumanTurn() && mode !== 'move') return;
    if (mode !== 'move' && this.engine.wallsRemaining[this.engine.currentPlayer] <= 0) {
      soundFX.playInvalid();
      this.showToast('남은 벽이 없습니다');
      return;
    }
    this.actionMode = mode;
    if (mode === 'move') {
      this.stagedWall = null;
      this.hoverWall = null;
    } else if (this.stagedWall) {
      this.stagedWall.orientation = mode === 'wall-h' ? 'H' : 'V';
    }
    this.updateActionButtons();
    this.updateWallConfirmBar();
    this.renderHighlights();
    this.renderWallPreview();
  }

  rotateStagedWall() {
    if (!this.stagedWall) return;
    const nextOri = this.stagedWall.orientation === 'H' ? 'V' : 'H';
    this.stagedWall.orientation = nextOri;
    this.actionMode = nextOri === 'H' ? 'wall-h' : 'wall-v';
    this.updateActionButtons();
    this.updateWallConfirmBar();
    this.renderWallPreview();
  }

  confirmStagedWall() {
    if (!this.stagedWall) return;
    const { r, c, orientation } = this.stagedWall;
    this.tryPlaceWall(r, c, orientation);
  }

  cancelStagedWall() {
    this.stagedWall = null;
    this.actionMode = 'move';
    this.updateActionButtons();
    this.updateWallConfirmBar();
    this.renderHighlights();
    this.renderWallPreview();
  }

  tryPlaceWall(r, c, orientation) {
    const res = this.engine.placeWall(r, c, orientation);
    if (!res.ok) {
      soundFX.playInvalid();
      this.showToast(REASON_MESSAGES[res.reason] || '이 위치에는 벽을 놓을 수 없습니다');
      return;
    }
    soundFX.playWall();
    this.stagedWall = null;
    this.hoverWall = null;
    this.actionMode = 'move';
    this.renderAll();
    this.maybeTriggerAI();
  }

  executePawnMove(row, col) {
    const res = this.engine.movePawn(row, col);
    if (!res.ok) return;
    this.stagedWall = null;
    this.hoverWall = null;
    this.actionMode = 'move';

    if (res.winner !== null) {
      soundFX.playVictory();
      this.renderAll();
      this.showVictoryModal(res.winner);
    } else {
      soundFX.playMove();
      this.renderAll();
      this.maybeTriggerAI();
    }
  }

  maybeTriggerAI() {
    if (this.gameMode === 'pvp') return;
    if (this.engine.winner !== null) return;
    if (this.engine.currentPlayer !== 1) return;

    this.aiThinking = true;
    this.updateStatusText();

    const difficulty = this.gameMode.replace('ai-', '');
    clearTimeout(this.aiTimer);
    this.aiTimer = setTimeout(() => {
      const move = chooseAIMove(this.engine, difficulty);
      this.aiThinking = false;

      if (!move) {
        this.renderAll();
        return;
      }

      if (move.type === 'move') {
        this.executePawnMove(move.row, move.col);
      } else {
        const res = this.engine.placeWall(move.r, move.c, move.orientation);
        if (res.ok) soundFX.playWall();
        this.renderAll();
      }
    }, 340);
  }

  handleUndo() {
    if (!this.engine.canUndo()) return;
    clearTimeout(this.aiTimer);
    this.aiThinking = false;
    this.stagedWall = null;
    this.hoverWall = null;
    this.actionMode = 'move';

    // In AI mode, undo back to Player 1's turn if possible
    const steps =
      this.gameMode !== 'pvp' && this.engine.currentPlayer === 0 && this.engine.history.length >= 2
        ? 2
        : 1;
    this.engine.undo(steps);
    soundFX.playMove();
    this.closeModal(this.modalVictory);
    this.renderAll();
  }

  startNewGame(mode = this.gameMode) {
    clearTimeout(this.aiTimer);
    this.aiThinking = false;
    this.gameMode = mode;
    this.actionMode = 'move';
    this.stagedWall = null;
    this.hoverWall = null;
    this.engine.reset();
    this.closeModal(this.modalVictory);
    this.renderAll();
    this.showToast(`${MODE_LABELS[mode]} 새 게임 시작`);
  }

  /* ========================================================================
     Rendering
     ======================================================================== */

  renderAll() {
    this.updateModeIndicators();
    this.updatePlayerCards();
    this.updateActionButtons();
    this.updateWallConfirmBar();
    this.updateStatusText();
    this.renderPawns();
    this.renderWalls();
    this.renderHighlights();
    this.renderWallPreview();
    this.btnUndo.disabled = !this.engine.canUndo();
  }

  updateModeIndicators() {
    this.appEl.setAttribute('data-mode', this.gameMode);
    this.modePills.forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.mode === this.gameMode);
    });
    this.modalModeBtns.forEach((btn) => {
      btn.classList.toggle('selected', btn.dataset.selectMode === this.gameMode);
    });
    this.portraitModeBadge.textContent = MODE_LABELS[this.gameMode];
    this.p1Name.textContent = this.gameMode === 'pvp' ? '플레이어 1' : '나 (P1)';
    this.p2Name.textContent = this.gameMode === 'pvp' ? '플레이어 2' : MODE_LABELS[this.gameMode];
  }

  updatePlayerCards() {
    const p1Active = this.engine.winner === null && this.engine.currentPlayer === 0;
    const p2Active = this.engine.winner === null && this.engine.currentPlayer === 1;
    this.cardP1.classList.toggle('active', p1Active);
    this.cardP2.classList.toggle('active', p2Active);

    const w1 = this.engine.wallsRemaining[0];
    const w2 = this.engine.wallsRemaining[1];
    this.p1WallsNum.textContent = String(w1);
    this.p2WallsNum.textContent = String(w2);

    Array.from(this.p1WallRack.children).forEach((pip, idx) => {
      pip.classList.toggle('used', idx >= w1);
    });
    Array.from(this.p2WallRack.children).forEach((pip, idx) => {
      pip.classList.toggle('used', idx >= w2);
    });
  }

  updateActionButtons() {
    const canAct = this.isHumanTurn();
    const hasWalls = this.engine.wallsRemaining[this.engine.currentPlayer] > 0;

    this.btnMove.disabled = !canAct;
    this.btnWallH.disabled = !canAct || !hasWalls;
    this.btnWallV.disabled = !canAct || !hasWalls;

    this.btnMove.classList.toggle('active', this.actionMode === 'move');
    this.btnWallH.classList.toggle('active', this.actionMode === 'wall-h');
    this.btnWallV.classList.toggle('active', this.actionMode === 'wall-v');
  }

  updateWallConfirmBar() {
    if (!this.stagedWall || !this.isHumanTurn()) {
      this.wallConfirmBar.hidden = true;
      return;
    }
    this.wallConfirmBar.hidden = false;
    const check = this.engine.validateWallPlacement(
      this.stagedWall.r,
      this.stagedWall.c,
      this.stagedWall.orientation
    );
    this.btnWallConfirm.disabled = !check.valid;
    this.btnWallConfirm.textContent = check.valid ? '벽 놓기 확정' : '배치 불가';
  }

  updateStatusText() {
    let msg = '';
    if (this.engine.winner !== null) {
      const winnerLabel = this.engine.winner === 0 ? this.p1Name.textContent : this.p2Name.textContent;
      msg = `${winnerLabel} 승리! (${this.engine.turnCount}수)`;
    } else if (this.aiThinking) {
      msg = `${this.p2Name.textContent}가 수를 고민 중...`;
    } else {
      const activeName =
        this.engine.currentPlayer === 0 ? this.p1Name.textContent : this.p2Name.textContent;
      if (this.actionMode === 'move') {
        msg = `${activeName}의 차례 · 이동할 칸을 탭하세요`;
      } else {
        msg = `${activeName}의 차례 · 홈을 탭/드래그해 벽 배치`;
      }
    }
    this.statusText.textContent = msg;
    this.portraitStatusText.textContent = msg;
  }

  renderPawns() {
    this.engine.pawns.forEach((pos, idx) => {
      const cx = PAD + pos.col * STEP + CELL / 2;
      const cy = PAD + pos.row * STEP + CELL / 2;
      const { g, halo } = this.pawnEls[idx];
      g.style.transform = `translate(${cx}px, ${cy}px)`;
      const showHalo = this.engine.winner === null && this.engine.currentPlayer === idx;
      halo.style.display = showHalo ? 'block' : 'none';
    });
  }

  renderHighlights() {
    this.layerHighlights.innerHTML = '';
    if (!this.isHumanTurn() || this.actionMode !== 'move') return;

    const moves = this.engine.getLegalPawnMoves();
    const isP1 = this.engine.currentPlayer === 0;
    const fill = isP1 ? 'rgba(244, 139, 105, 0.28)' : 'rgba(86, 180, 199, 0.28)';
    const stroke = isP1 ? '#f8a589' : '#7ad6e8';

    for (const m of moves) {
      const x = PAD + m.col * STEP;
      const y = PAD + m.row * STEP;

      const tileRing = this.createSvgEl('rect', {
        x: x + 3,
        y: y + 3,
        width: CELL - 6,
        height: CELL - 6,
        rx: 8,
        fill,
        stroke,
        'stroke-width': 2.5,
        class: 'svg-valid-dot',
      });
      const dot = this.createSvgEl('circle', {
        cx: x + CELL / 2,
        cy: y + CELL / 2,
        r: m.isJump ? 13 : 10,
        fill: stroke,
        opacity: 0.9,
        class: 'svg-valid-dot',
      });
      this.layerHighlights.appendChild(tileRing);
      this.layerHighlights.appendChild(dot);
    }
  }

  getWallRectAttrs(r, c, orientation) {
    if (orientation === 'H') {
      return {
        x: PAD + c * STEP + 2,
        y: PAD + r * STEP + CELL + 2,
        width: CELL * 2 + GAP - 4,
        height: GAP - 4,
        rx: 6,
      };
    }
    return {
      x: PAD + c * STEP + CELL + 2,
      y: PAD + r * STEP + 2,
      width: GAP - 4,
      height: CELL * 2 + GAP - 4,
      rx: 6,
    };
  }

  renderWalls() {
    this.layerWalls.innerHTML = '';
    for (const w of this.engine.wallList) {
      const attrs = this.getWallRectAttrs(w.r, w.c, w.orientation);
      const rect = this.createSvgEl('rect', {
        ...attrs,
        fill: w.orientation === 'H' ? 'url(#wallGradH)' : 'url(#wallGradV)',
        stroke: '#7a521b',
        'stroke-width': 1.5,
        filter: 'url(#wallShadow)',
        class: 'svg-wall',
      });
      this.layerWalls.appendChild(rect);
    }
  }

  renderWallPreview() {
    this.layerPreview.innerHTML = '';
    if (!this.isHumanTurn() || this.actionMode === 'move') return;

    const target = this.stagedWall || this.hoverWall;
    if (!target) return;

    const check = this.engine.validateWallPlacement(target.r, target.c, target.orientation);
    const attrs = this.getWallRectAttrs(target.r, target.c, target.orientation);

    const previewRect = this.createSvgEl('rect', {
      ...attrs,
      fill: check.valid ? 'rgba(247, 223, 168, 0.85)' : 'rgba(220, 62, 48, 0.72)',
      stroke: check.valid ? '#43d17a' : '#ff8a80',
      'stroke-width': 3,
      'stroke-dasharray': check.valid ? 'none' : '8 5',
      class: 'svg-wall-preview',
    });
    this.layerPreview.appendChild(previewRect);
  }

  showVictoryModal(winnerIdx) {
    const winnerLabel = winnerIdx === 0 ? this.p1Name.textContent : this.p2Name.textContent;
    this.victoryPawn.className = `victory-pawn ${winnerIdx === 0 ? 'p1' : 'p2'}`;
    this.victoryTitle.textContent = `${winnerLabel} 승리!`;
    this.victorySub.textContent = `총 ${this.engine.turnCount}수 만에 목표선에 도달했습니다.`;
    this.openModal(this.modalVictory);
  }

  openModal(el) {
    el.hidden = false;
  }

  closeModal(el) {
    el.hidden = true;
  }

  showToast(message) {
    this.toastEl.textContent = message;
    this.toastEl.classList.add('visible');
    clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => {
      this.toastEl.classList.remove('visible');
    }, 2200);
  }
}

document.addEventListener('DOMContentLoaded', () => {
  window.quoridorApp = new QuoridorApp();
});
