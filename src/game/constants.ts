// Core game constants: board, tetromino shapes, SRS rotation + wall kicks.

export type PieceType = 'I' | 'O' | 'T' | 'S' | 'Z' | 'J' | 'L'
/** Square 0/1 matrix describing a piece in one rotation state. */
export type Matrix = number[][]
/** SRS wall-kick offsets: [dx, dy] with dy positive = up (math convention). */
export type Kick = [number, number][]

export const COLS = 10
export const ROWS = 20 // visible rows
export const HIDDEN = 2 // buffer rows above the visible field
export const TOTAL_ROWS = ROWS + HIDDEN

export const LOCK_DELAY_MS = 500
export const MAX_LOCK_RESETS = 15
export const DAS_MS = 150 // delayed auto shift
export const ARR_MS = 40 // auto repeat rate
export const SOFT_DROP_FACTOR = 20

export interface ShapeDef {
  size: number
  color: string
  cells: Matrix
}

// Piece definitions in spawn orientation (y grows downward).
export const SHAPES: Record<PieceType, ShapeDef> = {
  I: { size: 4, color: '#00e5ff', cells: [[0,0,0,0],[1,1,1,1],[0,0,0,0],[0,0,0,0]] },
  O: { size: 2, color: '#ffd60a', cells: [[1,1],[1,1]] },
  T: { size: 3, color: '#c77dff', cells: [[0,1,0],[1,1,1],[0,0,0]] },
  S: { size: 3, color: '#38b000', cells: [[0,1,1],[1,1,0],[0,0,0]] },
  Z: { size: 3, color: '#ff0a54', cells: [[1,1,0],[0,1,1],[0,0,0]] },
  J: { size: 3, color: '#3a86ff', cells: [[1,0,0],[1,1,1],[0,0,0]] },
  L: { size: 3, color: '#ff9d3d', cells: [[0,0,1],[1,1,1],[0,0,0]] },
}

export const PIECE_TYPES = Object.keys(SHAPES) as PieceType[]

// Rotate a square matrix clockwise.
export function rotateCW(m: Matrix): Matrix {
  const n = m.length
  const out: Matrix = Array.from({ length: n }, () => Array(n).fill(0))
  for (let r = 0; r < n; r++)
    for (let c = 0; c < n; c++) out[c][n - 1 - r] = m[r][c]
  return out
}

// Precompute all 4 rotation states per piece. ROTATIONS[type][state] = matrix.
export const ROTATIONS: Record<PieceType, Matrix[]> = {
  I: [], O: [], T: [], S: [], Z: [], J: [], L: [],
}
for (const type of PIECE_TYPES) {
  const states: Matrix[] = [SHAPES[type].cells]
  for (let i = 1; i < 4; i++) states.push(rotateCW(states[i - 1]))
  ROTATIONS[type] = states
}

// SRS wall kick data. Keys are "<from><to>" using rotation states
// 0=spawn, 1=CW, 2=180, 3=CCW.
export const KICKS_JLSTZ: Record<string, Kick> = {
  '01': [[0,0],[-1,0],[-1,1],[0,-2],[-1,-2]],
  '10': [[0,0],[1,0],[1,-1],[0,2],[1,2]],
  '12': [[0,0],[1,0],[1,-1],[0,2],[1,2]],
  '21': [[0,0],[-1,0],[-1,1],[0,-2],[-1,-2]],
  '23': [[0,0],[1,0],[1,1],[0,-2],[1,-2]],
  '32': [[0,0],[-1,0],[-1,-1],[0,2],[-1,2]],
  '30': [[0,0],[-1,0],[-1,-1],[0,2],[-1,2]],
  '03': [[0,0],[1,0],[1,1],[0,-2],[1,-2]],
}

export const KICKS_I: Record<string, Kick> = {
  '01': [[0,0],[-2,0],[1,0],[-2,-1],[1,2]],
  '10': [[0,0],[2,0],[-1,0],[2,1],[-1,-2]],
  '12': [[0,0],[-1,0],[2,0],[-1,2],[2,-1]],
  '21': [[0,0],[1,0],[-2,0],[1,-2],[-2,1]],
  '23': [[0,0],[2,0],[-1,0],[2,1],[-1,-2]],
  '32': [[0,0],[-2,0],[1,0],[-2,-1],[1,2]],
  '30': [[0,0],[1,0],[-2,0],[1,-2],[-2,1]],
  '03': [[0,0],[-1,0],[2,0],[-1,2],[2,-1]],
}

export const KICKS_O: Record<string, Kick> = Object.fromEntries(
  ['01','10','12','21','23','32','30','03'].map((k) => [k, [[0,0]] as Kick]),
)

// 180° spins get simple micro-kicks (not part of official SRS).
export const KICKS_180: Kick = [[0,0],[0,-1],[1,0],[-1,0],[0,1]]

export function kickTableFor(type: PieceType): Record<string, Kick> {
  if (type === 'I') return KICKS_I
  if (type === 'O') return KICKS_O
  return KICKS_JLSTZ
}

// Guideline-style scoring table (multiplied by level).
export const LINE_SCORES = [0, 100, 300, 500, 800]
export const TSPIN_SCORES: { mini: number[]; full: number[] } = {
  mini: [100, 200, 400, 400, 400],
  full: [400, 800, 1200, 1600, 1600],
}
export const PERFECT_CLEAR_SCORES = [0, 800, 1200, 1800, 2000]
export const COMBO_SCORE = 50
export const B2B_MULTIPLIER = 1.5

// Gravity: guideline curve, seconds per cell, level capped for the formula.
export function gravityIntervalMs(level: number): number {
  const l = Math.min(level, 20)
  const seconds = Math.pow(0.8 - (l - 1) * 0.007, l - 1)
  return Math.max(30, seconds * 1000)
}

export function shuffle<T>(arr: T[], rng: () => number = Math.random): T[] {
  const a = arr.slice()
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1))
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a
}