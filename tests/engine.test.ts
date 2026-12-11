import { describe, it, expect } from 'vitest'
import { Engine } from '../src/game/engine'
import { COLS, TOTAL_ROWS, PIECE_TYPES, ROTATIONS } from '../src/game/constants'
import type { PieceType } from '../src/game/constants'

// Deterministic RNG (mulberry32) so bag tests are reproducible.
function seededRng(seed: number): () => number {
  let a = seed
  return () => {
    a |= 0
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function playingEngine(seed = 42): Engine {
  const engine = new Engine({ rng: seededRng(seed) })
  engine.start()
  return engine
}

function moveToWall(engine: Engine): void {
  while (engine.move(-1)) { /* slide left */ }
}

describe('spawning & randomizer', () => {
  it('keeps a 5-piece preview queue', () => {
    const engine = playingEngine()
    expect(engine.nextQueue).toHaveLength(5)
  })

  it('deals exactly two of each piece per 14 spawns (7-bag)', () => {
    const engine = new Engine({ rng: seededRng(7) })
    const seen: PieceType[] = []
    engine.on((evt) => {
      if (evt.type === 'spawn') seen.push(evt.pieceType)
    })
    // reset() re-deals from an empty bag; its spawn is the first captured piece
    engine.reset()
    for (let i = 0; i < 13; i++) engine.spawn() // 14 pieces = 2 full bags
    expect(seen).toHaveLength(14)
    for (const type of PIECE_TYPES) {
      expect(seen.filter((t) => t === type)).toHaveLength(2)
    }
  })

  it('ends the game when the spawn position is blocked', () => {
    const engine = new Engine({ rng: seededRng(1) })
    engine.start()
    // Fill the T piece's spawn footprint (x=3 => cells at (4,0),(3,1),(4,1),(5,1))
    engine.board[0][4] = 'J'
    engine.board[1][3] = 'J'
    engine.board[1][4] = 'J'
    engine.board[1][5] = 'J'
    engine.spawn('T')
    expect(engine.gameState).toBe('over')
    expect(engine.current).toBeNull()
  })
})

describe('movement & rotation', () => {
  it('stops moving at the left wall', () => {
    const engine = playingEngine()
    engine.spawn('I')
    for (let i = 0; i < 10; i++) engine.move(-1)
    expect(engine.current?.x).toBe(0)
  })

  it('returns to the original shape after four CW rotations', () => {
    const engine = playingEngine()
    engine.spawn('T')
    const original = engine.current?.cells
    for (let i = 0; i < 4; i++) engine.rotate(1)
    expect(engine.current?.cells).toEqual(original)
    expect(engine.current?.rot).toBe(0)
  })

  it('performs the expected SRS floor kick for I at the bottom-left', () => {
    const engine = playingEngine()
    engine.spawn('I')
    moveToWall(engine)
    // Horizontal I rests on the floor at y = TOTAL_ROWS - 2 (filled row is matrix row 1)
    if (engine.current) engine.current.y = TOTAL_ROWS - 2
    const ok = engine.rotate(1)
    expect(ok).toBe(true)
    expect(engine.current?.rot).toBe(1)
    // The only viable kick is the 5th test: (+1 dx, +2 up) => screen dy = -2
    expect(engine.lastKickIndex).toBe(4)
    expect(engine.current?.x).toBe(1)
    expect(engine.current?.y).toBe(TOTAL_ROWS - 4)
  })

  it('hard drop scores 2 points per cell and locks the piece', () => {
    const engine = playingEngine()
    engine.spawn('O')
    const scoreBefore = engine.score
    const dist = engine.hardDrop()
    expect(dist).toBeGreaterThan(0)
    expect(engine.score).toBe(scoreBefore + dist * 2)
    expect(engine.stats.pieces).toBe(1)
    // O piece is now locked on the floor
    expect(engine.board[TOTAL_ROWS - 1].filter(Boolean).length).toBe(2)
  })
})

describe('line clears & scoring', () => {
  it('scores a single clear as 100 × level (plus hard drop points)', () => {
    const engine = playingEngine()
    // Leave a stray cell high up (column 9, clear of the I's fall path) so the
    // clear is NOT a perfect clear
    engine.board[2][9] = 'J'
    // Fill the bottom row except columns 0-3, then flat-drop an I into it
    for (let c = 4; c < COLS; c++) engine.board[TOTAL_ROWS - 1][c] = 'J'
    engine.spawn('I')
    moveToWall(engine) // I covers columns 0-3
    const dist = engine.hardDrop()
    expect(engine.lines).toBe(1)
    expect(engine.score).toBe(dist * 2 + 100)
    expect(engine.board[TOTAL_ROWS - 1].every((v) => !v)).toBe(true)
  })

  it('scores a tetris + perfect clear with the guideline bonus', () => {
    const engine = playingEngine()
    // Fill the bottom four rows except column 2 (vertical I lands there)
    for (let r = TOTAL_ROWS - 4; r < TOTAL_ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        if (c !== 2) engine.board[r][c] = 'S'
      }
    }
    const events: number[] = []
    engine.on((evt) => { if (evt.type === 'clear') events.push(evt.count) })
    engine.spawn('I')
    moveToWall(engine)
    engine.rotate(1) // vertical; occupies matrix column 2 => board column 2 at x=0
    const dist = engine.hardDrop()
    expect(engine.lines).toBe(4)
    expect(engine.stats.tetrises).toBe(1)
    expect(events).toHaveLength(1)
    expect(events[0]).toBe(4)
    // 800 (tetris) + 2000 (perfect clear) + hard drop points, level 1
    expect(engine.score).toBe(dist * 2 + 2800)
    // Board is completely empty after the perfect clear
    expect(engine.board.every((row) => row.every((v) => !v))).toBe(true)
  })

  it('applies combo and back-to-back multipliers', () => {
    const engine = playingEngine()
    const clearEvents: { count: number; b2b: boolean; combo: number }[] = []
    engine.on((evt) => {
      if (evt.type === 'clear') {
        clearEvents.push({ count: evt.count, b2b: evt.b2b, combo: evt.combo })
      }
    })

    // Stray cell high up (clear of the I's fall path) keeps every clear off
    // "perfect clear" territory
    engine.board[2][9] = 'J'

    // Two consecutive vertical-I tetrises through a column-2 gap
    const fillForTetris = (): void => {
      for (let r = TOTAL_ROWS - 4; r < TOTAL_ROWS; r++) {
        for (let c = 0; c < COLS; c++) {
          if (c !== 2) engine.board[r][c] = 'J'
        }
      }
    }
    const dropVerticalI = (): number => {
      engine.spawn('I')
      moveToWall(engine)
      engine.rotate(1) // vertical, board column 2 at x=0
      return engine.hardDrop()
    }

    // First tetris: difficult clear, starts the B2B chain
    fillForTetris()
    const dist1 = dropVerticalI()
    expect(clearEvents[0].count).toBe(4)
    expect(engine.score).toBe(dist1 * 2 + 800)

    // Second tetris: B2B x1.5 = 1200, combo x1 = +50
    fillForTetris()
    const dist2 = dropVerticalI()
    const last = clearEvents[clearEvents.length - 1]
    expect(last.b2b).toBe(true)
    expect(last.combo).toBe(1)
    expect(engine.score).toBe(dist1 * 2 + 800 + dist2 * 2 + 1200 + 50)
  })
})

describe('T-spin detection', () => {
  it('detects a full T-spin via the 3-corner rule with both front corners filled', () => {
    const engine = playingEngine()
    // T pointing down (rot 2) tucked into a slot at x=0
    engine.current = { type: 'T', rot: 2, x: 0, y: TOTAL_ROWS - 3, cells: ROTATIONS.T[2] }
    engine.lastActionWasRotate = true
    engine.lastKickIndex = 0
    // Fill all four corners of the 3x3 bounding box
    engine.board[TOTAL_ROWS - 3][0] = 'J'
    engine.board[TOTAL_ROWS - 3][2] = 'J'
    engine.board[TOTAL_ROWS - 1][0] = 'J'
    engine.board[TOTAL_ROWS - 1][2] = 'J'
    expect(engine.detectTSpin()).toBe(2)
  })

  it('downgrades to a mini when a front corner is missing', () => {
    const engine = playingEngine()
    engine.current = { type: 'T', rot: 2, x: 0, y: TOTAL_ROWS - 3, cells: ROTATIONS.T[2] }
    engine.lastActionWasRotate = true
    engine.lastKickIndex = 0
    engine.board[TOTAL_ROWS - 3][0] = 'J'
    engine.board[TOTAL_ROWS - 3][2] = 'J'
    engine.board[TOTAL_ROWS - 1][0] = 'J'
    // (TOTAL_ROWS-1, 2) left empty => only one front corner
    expect(engine.detectTSpin()).toBe(1)
  })

  it('does not award a T-spin when the piece was not rotated last', () => {
    const engine = playingEngine()
    engine.current = { type: 'T', rot: 2, x: 0, y: TOTAL_ROWS - 3, cells: ROTATIONS.T[2] }
    engine.lastActionWasRotate = false
    engine.board[TOTAL_ROWS - 3][0] = 'J'
    engine.board[TOTAL_ROWS - 3][2] = 'J'
    engine.board[TOTAL_ROWS - 1][0] = 'J'
    engine.board[TOTAL_ROWS - 1][2] = 'J'
    engine.lockPiece()
    expect(engine.score).toBe(0)
    expect(engine.stats.tspins).toBe(0)
  })
})

describe('gravity & hold', () => {
  it('falls one cell per second at level 1', () => {
    const engine = playingEngine()
    engine.spawn('O')
    const y0 = engine.current?.y ?? 0
    engine.update(2500) // 2.5s => two gravity steps at level 1
    expect(engine.current?.y).toBe(y0 + 2)
  })

  it('swaps hold once per piece', () => {
    const engine = playingEngine()
    const first = engine.current?.type
    const nextBefore = engine.nextQueue[0]
    expect(engine.hold()).toBe(true)
    expect(engine.holdType).toBe(first)
    expect(engine.current?.type).toBe(nextBefore)
    expect(engine.holdUsed).toBe(true)
    // Second hold before locking is rejected
    const heldType = engine.current?.type
    expect(engine.hold()).toBe(false)
    expect(engine.current?.type).toBe(heldType)
  })

  it('soft drop scores one point per cell', () => {
    const engine = playingEngine()
    engine.spawn('O')
    const before = engine.score
    engine.softStep()
    engine.softStep()
    expect(engine.score).toBe(before + 2)
  })
})