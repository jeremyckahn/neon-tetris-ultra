// Canvas renderer: neon blocks, ghost piece, particles, flashes, screen shake.
// Pure drawing — reads engine state, mutates the fx object it is given.

import { COLS, TOTAL_ROWS, HIDDEN, SHAPES } from './constants'
import type { Engine } from './engine'

export interface View {
  cell: number
  boardW: number
  boardH: number
  dpr: number
}

export interface Particle {
  x: number
  y: number
  vx: number
  vy: number
  life: number
  maxLife: number
  size: number
  color: string
  gravity: number
}

export interface Flash {
  row: number
  born: number
}

export interface Fx {
  particles: Particle[]
  flashes: Flash[]
  shake: number
  shakeSeed: number
}

export interface RenderOpts {
  ghost?: boolean
  shakeEnabled?: boolean
}

const MAX_PARTICLES = 500

export function makeFx(): Fx {
  return { particles: [], flashes: [], shake: 0, shakeSeed: Math.random() * 1000 }
}

export function addShake(fx: Fx, amount: number): void {
  fx.shake = Math.min(24, fx.shake + amount)
}

export function addFlash(fx: Fx, rows: number[]): void {
  const now = performance.now()
  for (const row of rows) fx.flashes.push({ row, born: now })
}

function burst(fx: Fx, x: number, y: number, color: string, count: number, speed = 1): void {
  for (let i = 0; i < count; i++) {
    if (fx.particles.length >= MAX_PARTICLES) fx.particles.shift()
    const angle = Math.random() * Math.PI * 2
    const v = (0.5 + Math.random() * 2.2) * speed
    fx.particles.push({
      x, y,
      vx: Math.cos(angle) * v,
      vy: Math.sin(angle) * v - 1.5 * speed,
      life: 0,
      maxLife: 500 + Math.random() * 700,
      size: 1.5 + Math.random() * 3,
      color,
      gravity: 0.05 + Math.random() * 0.05,
    })
  }
}

export function clearBurst(
  fx: Fx,
  rows: number[],
  colorFor: (c: number, r: number) => string,
  cell: number,
  boardOffsetX: number,
  boardOffsetY: number,
): void {
  for (const row of rows) {
    const y = boardOffsetY + (row - HIDDEN + 0.5) * cell
    for (let c = 0; c < COLS; c++) {
      const x = boardOffsetX + (c + 0.5) * cell
      burst(fx, x, y, colorFor(c, row), 3, 1.4)
    }
  }
}

export function perfectClearBurst(fx: Fx, boardW: number, boardH: number): void {
  const colors = ['#ff0a54', '#ff8500', '#ffd60a', '#38b000', '#00e5ff', '#3a86ff', '#c77dff']
  for (let i = 0; i < 10; i++) {
    const x = Math.random() * boardW
    const y = Math.random() * boardH * 0.7
    burst(fx, x, y, colors[i % colors.length] as string, 14, 2.2)
  }
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  ctx.beginPath()
  ctx.moveTo(x + r, y)
  ctx.arcTo(x + w, y, x + w, y + h, r)
  ctx.arcTo(x + w, y + h, x, y + h, r)
  ctx.arcTo(x, y + h, x, y, r)
  ctx.arcTo(x, y, x + w, y, r)
  ctx.closePath()
}

function hexToRgb(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16)
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
}

export function lighten(hex: string, amt: number): string {
  const [r, g, b] = hexToRgb(hex)
  return `rgb(${Math.round(r + (255 - r) * amt)}, ${Math.round(g + (255 - g) * amt)}, ${Math.round(b + (255 - b) * amt)})`
}

export function darken(hex: string, amt: number): string {
  const [r, g, b] = hexToRgb(hex)
  return `rgb(${Math.round(r * (1 - amt))}, ${Math.round(g * (1 - amt))}, ${Math.round(b * (1 - amt))})`
}

function drawBlock(
  ctx: CanvasRenderingContext2D,
  px: number,
  py: number,
  size: number,
  color: string,
  glow = 0.35,
  alpha = 1,
): void {
  const r = Math.max(2, size * 0.14)
  const pad = size * 0.06
  const s = size - pad * 2
  ctx.save()
  ctx.globalAlpha = alpha
  ctx.shadowColor = color
  ctx.shadowBlur = size * glow
  const grad = ctx.createLinearGradient(px, py, px, py + s)
  grad.addColorStop(0, lighten(color, 0.35))
  grad.addColorStop(0.5, color)
  grad.addColorStop(1, darken(color, 0.35))
  ctx.fillStyle = grad
  roundRect(ctx, px + pad, py + pad, s, s, r)
  ctx.fill()
  // Top shine
  ctx.shadowBlur = 0
  ctx.fillStyle = 'rgba(255,255,255,0.35)'
  roundRect(ctx, px + pad + s * 0.12, py + pad + s * 0.1, s * 0.76, s * 0.18, r * 0.7)
  ctx.fill()
  ctx.restore()
}

export function drawFrame(
  ctx: CanvasRenderingContext2D,
  engine: Engine,
  fx: Fx,
  view: View,
  opts: RenderOpts,
): void {
  const { cell, boardW, boardH, dpr } = view
  const now = performance.now()

  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  ctx.clearRect(0, 0, boardW, boardH)

  // Screen shake
  ctx.save()
  if (fx.shake > 0.3 && opts.shakeEnabled !== false) {
    const t = now * 0.09 + fx.shakeSeed
    ctx.translate(
      Math.sin(t * 3.1) * fx.shake * (0.6 + Math.random() * 0.4),
      Math.cos(t * 2.7) * fx.shake * (0.6 + Math.random() * 0.4),
    )
    fx.shake *= 0.9
  } else {
    fx.shake = 0
  }

  // Well background
  const bg = ctx.createLinearGradient(0, 0, 0, boardH)
  bg.addColorStop(0, 'rgba(10, 6, 30, 0.92)')
  bg.addColorStop(1, 'rgba(4, 2, 16, 0.94)')
  ctx.fillStyle = bg
  ctx.fillRect(0, 0, boardW, boardH)

  // Grid
  ctx.strokeStyle = 'rgba(140, 120, 255, 0.08)'
  ctx.lineWidth = 1
  ctx.beginPath()
  for (let c = 1; c < COLS; c++) {
    ctx.moveTo(c * cell + 0.5, 0)
    ctx.lineTo(c * cell + 0.5, boardH)
  }
  for (let r = 1; r < TOTAL_ROWS - HIDDEN; r++) {
    ctx.moveTo(0, r * cell + 0.5)
    ctx.lineTo(boardW, r * cell + 0.5)
  }
  ctx.stroke()

  // Locked cells
  for (let r = HIDDEN; r < TOTAL_ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      const type = engine.board[r][c]
      if (type) drawBlock(ctx, c * cell, (r - HIDDEN) * cell, cell, SHAPES[type].color)
    }
  }

  const cur = engine.current

  // Ghost piece
  if (cur && opts.ghost !== false && engine.gameState === 'playing') {
    const gy = engine.ghostY()
    if (gy !== cur.y) {
      ctx.save()
      ctx.globalAlpha = 0.35
      ctx.strokeStyle = SHAPES[cur.type].color
      ctx.lineWidth = Math.max(1.5, cell * 0.06)
      const n = cur.cells.length
      for (let r = 0; r < n; r++) {
        for (let c = 0; c < n; c++) {
          if (!cur.cells[r][c]) continue
          const px = (cur.x + c) * cell
          const py = (gy - HIDDEN + r) * cell
          roundRect(ctx, px + cell * 0.1, py + cell * 0.1, cell * 0.8, cell * 0.8, cell * 0.12)
          ctx.stroke()
        }
      }
      ctx.restore()
    }
  }

  // Active piece (pulsing glow)
  if (cur) {
    const pulse = 0.3 + 0.2 * Math.sin(now * 0.006)
    const n = cur.cells.length
    for (let r = 0; r < n; r++) {
      for (let c = 0; c < n; c++) {
        if (!cur.cells[r][c]) continue
        const py = (cur.y - HIDDEN + r) * cell
        if (cur.y + r < HIDDEN) continue // in buffer
        drawBlock(ctx, (cur.x + c) * cell, py, cell, SHAPES[cur.type].color, 0.55 + pulse * 0.3)
      }
    }
  }

  // Line clear flashes
  fx.flashes = fx.flashes.filter((f) => now - f.born < 350)
  for (const f of fx.flashes) {
    const p = (now - f.born) / 350
    const y = (f.row - HIDDEN) * cell
    ctx.save()
    ctx.globalAlpha = (1 - p) * 0.9
    const grad = ctx.createLinearGradient(0, y, boardW, y)
    grad.addColorStop(0, 'rgba(255,255,255,0)')
    grad.addColorStop(0.5, 'rgba(255,255,255,1)')
    grad.addColorStop(1, 'rgba(255,255,255,0)')
    ctx.fillStyle = grad
    const h = cell * (1 + p * 0.8)
    ctx.fillRect(0, y + cell / 2 - h / 2, boardW, h)
    ctx.restore()
  }

  // Particles
  const dtMs = 16.7
  fx.particles = fx.particles.filter((p) => p.life < p.maxLife)
  for (const p of fx.particles) {
    p.life += dtMs
    p.x += p.vx
    p.y += p.vy
    p.vy += p.gravity
    p.vx *= 0.99
    const a = 1 - p.life / p.maxLife
    ctx.save()
    ctx.globalAlpha = a
    ctx.shadowColor = p.color
    ctx.shadowBlur = 6
    ctx.fillStyle = p.color
    ctx.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size)
    ctx.restore()
  }

  // Danger vignette when the stack is close to the top
  const top = engine.stackTopRow()
  if (top < HIDDEN + 4 && engine.gameState === 'playing') {
    const intensity = 1 - (top - HIDDEN) / 4
    const pulse = 0.5 + 0.5 * Math.sin(now * 0.008)
    const grad = ctx.createLinearGradient(0, 0, 0, boardH * 0.4)
    grad.addColorStop(0, `rgba(255, 10, 84, ${0.25 * intensity * pulse + 0.08})`)
    grad.addColorStop(1, 'rgba(255, 10, 84, 0)')
    ctx.fillStyle = grad
    ctx.fillRect(0, 0, boardW, boardH * 0.4)
  }

  ctx.restore()
}