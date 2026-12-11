// Pure game engine. No DOM, no React — deterministic and testable.
// Emits events for the UI layer (audio, particles, HUD).

import {
  COLS, TOTAL_ROWS, HIDDEN, SHAPES, ROTATIONS, PIECE_TYPES,
  kickTableFor, KICKS_180, LINE_SCORES, TSPIN_SCORES,
  PERFECT_CLEAR_SCORES, COMBO_SCORE, B2B_MULTIPLIER,
  gravityIntervalMs, LOCK_DELAY_MS, MAX_LOCK_RESETS, SOFT_DROP_FACTOR, shuffle,
} from './constants'
import type { PieceType, Matrix } from './constants'

export interface Piece {
  type: PieceType
  rot: number
  x: number
  y: number
  cells: Matrix
}

export type BoardCell = PieceType | null
export type Board = BoardCell[][]

export type GameState = 'ready' | 'playing' | 'paused' | 'over'

export interface GameStats {
  pieces: number
  startedAt: number
  endedAt: number
  maxCombo: number
  tspins: number
  tetrises: number
  perfects: number
  hardDrops: number
}

export interface HudData {
  score: number
  lines: number
  level: number
  combo: number
  b2b: boolean
  gameState: GameState
  holdType: PieceType | null
  holdUsed: boolean
  next: PieceType[]
  pieces: number
  elapsedMs: number
  maxCombo: number
  tspins: number
  tetrises: number
  perfects: number
  hardDrops: number
}

// ----- Events -----

export interface SpawnEvent { type: 'spawn'; pieceType: PieceType }
export interface MoveEvent { type: 'move'; dx: number }
export interface RotateEvent { type: 'rotate'; dir: number; kick: number }
export interface HoldEvent { type: 'hold'; piece: PieceType }
export interface HardDropEvent { type: 'harddrop'; distance: number }

export interface ClearEvent {
  type: 'clear'
  rows: number[]
  count: number
  /** 0 = none, 1 = T-spin mini, 2 = full T-spin */
  tspin: number
  mini: boolean
  combo: number
  b2b: boolean
  perfect: boolean
  label: string
  points: number
  comboPoints: number
  levelUp: boolean
  newLevel: number
  fromHardDrop: boolean
}

export interface GameOverEvent { type: 'gameover'; score: number; lines: number; level: number }
export interface StartEvent { type: 'start'; restarted: boolean }
export interface PauseEvent { type: 'pause' }
export interface ResumeEvent { type: 'resume' }

export type GameEvent =
  | SpawnEvent
  | MoveEvent
  | RotateEvent
  | HoldEvent
  | HardDropEvent
  | ClearEvent
  | GameOverEvent
  | StartEvent
  | PauseEvent
  | ResumeEvent

export type EngineListener = (evt: GameEvent) => void

export interface EngineOptions {
  rng?: () => number
}

function emptyBoard(): Board {
  return Array.from({ length: TOTAL_ROWS }, () => Array<BoardCell>(COLS).fill(null))
}

export class Engine {
  board: Board = emptyBoard()
  bag: PieceType[] = []
  nextQueue: PieceType[] = []
  current: Piece | null = null
  holdType: PieceType | null = null
  holdUsed = false
  score = 0
  lines = 0
  level = 1
  combo = -1
  b2b = false
  gameState: GameState = 'ready'
  softDropping = false
  gravityTimer = 0
  lockTimer = 0
  lockResets = 0
  lastActionWasRotate = false
  lastKickIndex = 0
  /** 0 none, 1 mini, 2 full — set at lock time */
  pendingTSpin = 0
  stats: GameStats = {
    pieces: 0,
    startedAt: 0,
    endedAt: 0,
    maxCombo: 0,
    tspins: 0,
    tetrises: 0,
    perfects: 0,
    hardDrops: 0,
  }

  private rng: () => number
  private listeners: EngineListener[] = []

  constructor(opts: EngineOptions = {}) {
    this.rng = opts.rng || Math.random
    this.reset()
  }

  on(fn: EngineListener): () => void {
    this.listeners.push(fn)
    return () => {
      this.listeners = this.listeners.filter((f) => f !== fn)
    }
  }

  emit(evt: GameEvent): void {
    for (const fn of this.listeners) fn(evt)
  }

  reset(): void {
    this.board = emptyBoard()
    this.bag = []
    this.nextQueue = []
    this.refillQueue()
    this.current = null
    this.holdType = null
    this.holdUsed = false
    this.score = 0
    this.lines = 0
    this.level = 1
    this.combo = -1
    this.b2b = false
    this.gameState = 'ready'
    this.softDropping = false
    this.gravityTimer = 0
    this.lockTimer = 0
    this.lockResets = 0
    this.lastActionWasRotate = false
    this.lastKickIndex = 0
    this.pendingTSpin = 0
    this.stats = {
      pieces: 0,
      startedAt: 0,
      endedAt: 0,
      maxCombo: 0,
      tspins: 0,
      tetrises: 0,
      perfects: 0,
      hardDrops: 0,
    }
    this.spawn()
  }

  refillQueue(): void {
    while (this.nextQueue.length < 5) {
      if (!this.bag.length) this.bag = shuffle(PIECE_TYPES, this.rng)
      this.nextQueue.push(this.bag.pop() as PieceType)
    }
  }

  makePiece(type: PieceType): Piece {
    const shape = SHAPES[type]
    return {
      type,
      rot: 0,
      x: Math.floor((COLS - shape.size) / 2),
      y: 0,
      cells: ROTATIONS[type][0] as Matrix,
    }
  }

  spawn(forcedType?: PieceType): void {
    const type = forcedType || (this.nextQueue.shift() as PieceType)
    this.refillQueue()
    this.current = this.makePiece(type)
    this.gravityTimer = 0
    this.lockTimer = 0
    this.lockResets = 0
    this.lastActionWasRotate = false
    this.lastKickIndex = 0
    if (this.collides(this.current.cells, this.current.x, this.current.y)) {
      this.current = null
      this.gameOver()
      return
    }
    this.emit({ type: 'spawn', pieceType: type })
  }

  collides(cells: Matrix, x: number, y: number): boolean {
    const n = cells.length
    for (let r = 0; r < n; r++) {
      for (let c = 0; c < n; c++) {
        if (!cells[r][c]) continue
        const bx = x + c
        const by = y + r
        if (bx < 0 || bx >= COLS || by >= TOTAL_ROWS) return true
        if (by >= 0 && this.board[by][bx]) return true
      }
    }
    return false
  }

  isGrounded(): boolean {
    return (
      this.current !== null &&
      this.collides(this.current.cells, this.current.x, this.current.y + 1)
    )
  }

  // Highest row index (0 = top) that contains a locked cell.
  stackTopRow(): number {
    for (let r = 0; r < TOTAL_ROWS; r++) {
      if (this.board[r].some((v) => v)) return r
    }
    return TOTAL_ROWS
  }

  start(): void {
    if (this.gameState === 'ready' || this.gameState === 'over') {
      this.restart()
    } else if (this.gameState === 'paused') {
      this.resume()
    }
  }

  restart(): void {
    this.reset()
    this.gameState = 'playing'
    this.stats.startedAt = Date.now()
    this.emit({ type: 'start', restarted: true })
  }

  pause(): void {
    if (this.gameState === 'playing') {
      this.gameState = 'paused'
      this.emit({ type: 'pause' })
    }
  }

  resume(): void {
    if (this.gameState === 'paused') {
      this.gameState = 'playing'
      this.emit({ type: 'resume' })
    }
  }

  togglePause(): void {
    if (this.gameState === 'playing') this.pause()
    else if (this.gameState === 'paused') this.resume()
  }

  gameOver(): void {
    this.gameState = 'over'
    this.stats.endedAt = Date.now()
    this.emit({
      type: 'gameover',
      score: this.score,
      lines: this.lines,
      level: this.level,
    })
  }

  move(dx: number): boolean {
    if (this.gameState !== 'playing' || !this.current) return false
    const nx = this.current.x + dx
    if (this.collides(this.current.cells, nx, this.current.y)) return false
    this.current.x = nx
    this.lastActionWasRotate = false
    this.resetLockDelay()
    this.emit({ type: 'move', dx })
    return true
  }

  /** dir: 1 = CW, -1 = CCW, 2 = 180 */
  rotate(dir: number): boolean {
    if (this.gameState !== 'playing' || !this.current) return false
    const from = this.current.rot
    const to = dir === 2 ? (from + 2) % 4 : (from + dir + 4) % 4
    const cells = ROTATIONS[this.current.type][to] as Matrix
    const kicks =
      dir === 2 ? KICKS_180 : (kickTableFor(this.current.type)[`${from}${to}`] as [number, number][])
    for (let i = 0; i < kicks.length; i++) {
      const [dx, dy] = kicks[i] as [number, number]
      const nx = this.current.x + dx
      const ny = this.current.y - dy // table dy is "up"; screen y is down
      if (!this.collides(cells, nx, ny)) {
        this.current.cells = cells
        this.current.rot = to
        this.current.x = nx
        this.current.y = ny
        this.lastActionWasRotate = true
        this.lastKickIndex = i
        this.resetLockDelay()
        this.emit({ type: 'rotate', dir, kick: i })
        return true
      }
    }
    return false
  }

  resetLockDelay(): void {
    if (this.lockResets < MAX_LOCK_RESETS) {
      this.lockTimer = 0
      this.lockResets++
    }
  }

  setSoftDrop(on: boolean): void {
    this.softDropping = on
  }

  // One-cell step from touch drag / gesture soft drop.
  softStep(): boolean {
    if (this.gameState !== 'playing' || !this.current) return false
    if (this.collides(this.current.cells, this.current.x, this.current.y + 1)) return false
    this.current.y++
    this.score += 1
    this.lastActionWasRotate = false
    return true
  }

  hardDrop(): number {
    if (this.gameState !== 'playing' || !this.current) return 0
    let dist = 0
    while (!this.collides(this.current.cells, this.current.x, this.current.y + 1)) {
      this.current.y++
      dist++
    }
    this.score += dist * 2
    this.stats.hardDrops++
    this.emit({ type: 'harddrop', distance: dist })
    this.lockPiece(true)
    return dist
  }

  ghostY(): number {
    if (!this.current) return 0
    let y = this.current.y
    while (!this.collides(this.current.cells, this.current.x, y + 1)) y++
    return y
  }

  hold(): boolean {
    if (this.gameState !== 'playing' || !this.current || this.holdUsed) return false
    const prev = this.holdType
    this.holdType = this.current.type
    this.holdUsed = true
    if (prev) {
      this.current = this.makePiece(prev)
      if (this.collides(this.current.cells, this.current.x, this.current.y)) {
        this.current = null
        this.gameOver()
        return true
      }
      this.gravityTimer = 0
      this.lockTimer = 0
      this.lockResets = 0
      this.lastActionWasRotate = false
    } else {
      this.spawn()
    }
    this.emit({ type: 'hold', piece: this.holdType as PieceType })
    return true
  }

  // 3-corner rule + last-move-was-rotate. Returns 0 (no), 1 (mini), 2 (full).
  detectTSpin(): number {
    if (!this.current || this.current.type !== 'T') return 0
    const { x, y, rot } = this.current
    const corner = (cx: number, cy: number): boolean => {
      if (cx < 0 || cx >= COLS || cy >= TOTAL_ROWS) return true
      if (cy < 0) return false
      return !!this.board[cy][cx]
    }
    const corners = [
      corner(x, y), corner(x + 2, y),
      corner(x, y + 2), corner(x + 2, y + 2),
    ]
    const occupied = corners.filter(Boolean).length
    if (occupied < 3) return 0
    // Front corners depend on rotation state (which way the T points).
    const fronts: [boolean, boolean][] = [
      [corners[0], corners[1]], // rot 0: pointing up — top two
      [corners[1], corners[3]], // rot 1: pointing right — right two
      [corners[2], corners[3]], // rot 2: pointing down — bottom two
      [corners[0], corners[2]], // rot 3: pointing left — left two
    ]
    const [frontA, frontB] = fronts[rot] as [boolean, boolean]
    const bothFront = frontA && frontB
    if (bothFront || this.lastKickIndex === 4) return 2
    return 1
  }

  lockPiece(fromHardDrop = false): void {
    if (!this.current) return
    const { cells, x, y, type } = this.current
    this.pendingTSpin =
      type === 'T' && this.lastActionWasRotate ? this.detectTSpin() : 0

    let anyVisible = false
    for (let r = 0; r < cells.length; r++) {
      for (let c = 0; c < cells.length; c++) {
        if (!cells[r][c]) continue
        const bx = x + c
        const by = y + r
        if (by >= 0 && by < TOTAL_ROWS && bx >= 0 && bx < COLS) {
          this.board[by][bx] = type
          if (by >= HIDDEN) anyVisible = true
        }
      }
    }
    this.stats.pieces++
    this.current = null

    if (!anyVisible) {
      // Lock out: piece came to rest entirely above the visible field.
      this.gameOver()
      return
    }

    const fullRows: number[] = []
    for (let r = 0; r < TOTAL_ROWS; r++) {
      if (this.board[r].every((v) => v)) fullRows.push(r)
    }

    if (fullRows.length) {
      this.clearLines(fullRows, fromHardDrop)
    } else {
      if (this.pendingTSpin) {
        const key = this.pendingTSpin === 1 ? 'mini' : 'full'
        const pts = TSPIN_SCORES[key][0] * this.level
        this.score += pts
        this.stats.tspins++
        this.emit({
          type: 'clear', rows: [], count: 0, tspin: this.pendingTSpin,
          mini: this.pendingTSpin === 1, combo: -1, b2b: false, perfect: false,
          label: this.pendingTSpin === 1 ? 'T-SPIN MINI' : 'T-SPIN',
          points: pts, comboPoints: 0, levelUp: false, newLevel: this.level,
          fromHardDrop,
        })
      } else {
        this.combo = -1
      }
      this.holdUsed = false
      this.spawn()
    }
  }

  clearLines(rows: number[], fromHardDrop: boolean): void {
    const n = rows.length
    const kept = this.board.filter((_, i) => !rows.includes(i))
    while (kept.length < TOTAL_ROWS) kept.unshift(Array<BoardCell>(COLS).fill(null))
    this.board = kept
    this.lines += n

    const tspin = this.pendingTSpin
    this.pendingTSpin = 0

    const isDifficult = n === 4 || tspin > 0
    const b2bActive = isDifficult && this.b2b

    // Base points
    let points: number
    let label: string
    if (tspin === 2) {
      points = TSPIN_SCORES.full[n] * this.level
      label = `T-SPIN ${['', 'SINGLE', 'DOUBLE', 'TRIPLE'][n] || ''}`.trim()
      this.stats.tspins++
    } else if (tspin === 1) {
      points = TSPIN_SCORES.mini[n] * this.level
      label = `T-SPIN MINI${n ? ' ' + ['', 'SINGLE', 'DOUBLE', 'TRIPLE'][n - 1] : ''}`
    } else {
      points = LINE_SCORES[n] * this.level
      label = ['', 'SINGLE', 'DOUBLE', 'TRIPLE', 'TETRIS'][n]
    }
    if (b2bActive) {
      points = Math.round(points * B2B_MULTIPLIER)
      label = 'B2B ' + label
    }
    if (n === 4) this.stats.tetrises++

    // Combo
    this.combo++
    let comboPoints = 0
    if (this.combo > 0) {
      comboPoints = COMBO_SCORE * this.combo * this.level
      points += comboPoints
      this.stats.maxCombo = Math.max(this.stats.maxCombo, this.combo)
    }

    // Perfect clear?
    const perfect = this.board.every((row) => row.every((v) => !v))
    if (perfect) {
      points += PERFECT_CLEAR_SCORES[n] * this.level
      this.stats.perfects++
    }

    this.b2b = isDifficult

    // Level & gravity
    const newLevel = Math.min(30, Math.floor(this.lines / 10) + 1)
    const levelUp = newLevel > this.level
    this.level = newLevel

    this.score += points

    this.emit({
      type: 'clear',
      rows, count: n, tspin,
      mini: tspin === 1,
      combo: this.combo,
      b2b: b2bActive,
      perfect,
      label: label.trim(),
      points,
      comboPoints,
      levelUp,
      newLevel: this.level,
      fromHardDrop,
    })

    this.holdUsed = false
    this.spawn()
  }

  update(dt: number): void {
    if (this.gameState !== 'playing' || !this.current) return

    // Gravity
    const interval = this.softDropping
      ? Math.max(16, gravityIntervalMs(this.level) / SOFT_DROP_FACTOR)
      : gravityIntervalMs(this.level)
    this.gravityTimer += dt
    let stepped = false
    while (this.gravityTimer >= interval) {
      this.gravityTimer -= interval
      if (!this.collides(this.current.cells, this.current.x, this.current.y + 1)) {
        this.current.y++
        stepped = true
        if (this.softDropping) this.score += 1
      } else {
        break
      }
    }
    if (stepped) this.lastActionWasRotate = false

    // Lock delay
    if (this.isGrounded()) {
      this.lockTimer += dt
      if (this.lockTimer >= LOCK_DELAY_MS) {
        this.lockPiece()
      }
    } else {
      this.lockTimer = 0
    }
  }

  getHud(): HudData {
    return {
      score: this.score,
      lines: this.lines,
      level: this.level,
      combo: this.combo,
      b2b: this.b2b,
      gameState: this.gameState,
      holdType: this.holdType,
      holdUsed: this.holdUsed,
      next: this.nextQueue.slice(0, 5),
      pieces: this.stats.pieces,
      elapsedMs: this.stats.startedAt
        ? (this.stats.endedAt || Date.now()) - this.stats.startedAt
        : 0,
      maxCombo: this.stats.maxCombo,
      tspins: this.stats.tspins,
      tetrises: this.stats.tetrises,
      perfects: this.stats.perfects,
      hardDrops: this.stats.hardDrops,
    }
  }
}