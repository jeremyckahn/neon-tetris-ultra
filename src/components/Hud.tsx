import type { ReactNode } from 'react'
import { SHAPES } from '../game/constants'
import type { PieceType } from '../game/constants'
import type { HudData } from '../game/engine'
import type { UseGameResult } from '../hooks/useGame'

export function formatTime(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000))
  const m = Math.floor(s / 60)
  const h = Math.floor(m / 60)
  const ss = String(s % 60).padStart(2, '0')
  return h ? `${h}:${String(m % 60).padStart(2, '0')}:${ss}` : `${String(m).padStart(2, '0')}:${ss}`
}

// Tiny CSS-grid preview of a tetromino.
export function MiniPiece({ type, small = false }: { type: PieceType | null; small?: boolean }) {
  if (!type) return <div className={`mini mini--empty${small ? ' mini--small' : ''}`} />
  const def = SHAPES[type]
  let minR = 9, maxR = -1, minC = 9, maxC = -1
  def.cells.forEach((row, r) =>
    row.forEach((v, c) => {
      if (!v) return
      minR = Math.min(minR, r); maxR = Math.max(maxR, r)
      minC = Math.min(minC, c); maxC = Math.max(maxC, c)
    }),
  )
  const cols = maxC - minC + 1
  const rows = maxR - minR + 1
  const cells: ReactNode[] = []
  for (let r = minR; r <= maxR; r++) {
    for (let c = minC; c <= maxC; c++) {
      cells.push(
        <span
          key={`${r}-${c}`}
          className={`mini-cell${def.cells[r][c] ? ' mini-cell--on' : ''}`}
          style={def.cells[r][c] ? {
            background: `linear-gradient(180deg, ${def.color}, ${def.color}88)`,
            boxShadow: `0 0 6px ${def.color}66`,
          } : undefined}
        />,
      )
    }
  }
  return (
    <div
      className={`mini${small ? ' mini--small' : ''}`}
      style={{
        gridTemplateColumns: `repeat(${cols}, 1fr)`,
        gridTemplateRows: `repeat(${rows}, 1fr)`,
      }}
    >
      {cells}
    </div>
  )
}

function Stat({ label, value, big = false }: { label?: string; value: ReactNode; big?: boolean }) {
  return (
    <div className={`stat${big ? ' stat--big' : ''}`}>
      {label && <span className="stat-label">{label}</span>}
      <span className="stat-value">{value}</span>
    </div>
  )
}

function Badges({ hud }: { hud: HudData }) {
  return (
    <div className="badges">
      {hud.combo > 0 && <span className="badge badge--combo">COMBO ×{hud.combo}</span>}
      {hud.b2b && <span className="badge badge--b2b">B2B</span>}
    </div>
  )
}

export function TopBar({ game }: { game: UseGameResult }) {
  const { hud, best, api, settings, updateSettings } = game
  return (
    <header className="topbar">
      <div className="logo">
        <span className="logo-neon">NEON</span>
        <span className="logo-tetris">TETRIS</span>
        <span className="logo-ultra">ULTRA</span>
      </div>
      <div className="topbar-right">
        <span className="topbar-best" title="Best score">
          BEST <b>{best.score.toLocaleString()}</b>
        </span>
        <button
          className="icon-btn"
          onClick={() => updateSettings({ sound: !settings.sound, music: settings.sound ? false : settings.music })}
          aria-label="Toggle sound"
          title="Toggle sound (M)"
        >
          {settings.sound ? '🔊' : '🔇'}
        </button>
        <button className="icon-btn" onClick={api.pauseToggle} aria-label="Pause" title="Pause (P)">
          {hud.gameState === 'paused' ? '▶' : '⏸'}
        </button>
      </div>
    </header>
  )
}

export function DesktopSides({ game }: { game: UseGameResult }) {
  const { hud, best, api } = game
  const pps = hud.elapsedMs > 1000 ? (hud.pieces / (hud.elapsedMs / 1000)).toFixed(1) : '0.0'
  return (
    <>
      <aside className="side side--left">
        <div
          className={`panel panel--hold${hud.holdUsed ? ' panel--dim' : ''}`}
          onClick={api.hold}
          title="Hold (C)"
          role="button"
          tabIndex={0}
          onKeyDown={(e) => { if (e.key === 'Enter') api.hold() }}
        >
          <span className="panel-title">HOLD</span>
          <MiniPiece type={hud.holdType} />
        </div>
        <div className="panel">
          <span className="panel-title">SCORE</span>
          <Stat big value={hud.score.toLocaleString()} />
        </div>
        <div className="panel panel--stats">
          <Stat label="LEVEL" value={hud.level} />
          <Stat label="LINES" value={hud.lines} />
          <Stat label="TIME" value={formatTime(hud.elapsedMs)} />
          <Stat label="PPS" value={pps} />
          <Stat label="BEST" value={best.score.toLocaleString()} />
        </div>
        <Badges hud={hud} />
      </aside>
      <aside className="side side--right">
        <div className="panel panel--next">
          <span className="panel-title">NEXT</span>
          {hud.next.map((t, i) => (
            <MiniPiece key={`${t}-${i}`} type={t} small={i > 0} />
          ))}
        </div>
        <div className="panel panel--controls">
          <span className="panel-title">CONTROLS</span>
          <div className="controls-grid controls-grid--side">
            <span className="control-hint"><kbd>← →</kbd> Move</span>
            <span className="control-hint"><kbd>↓</kbd> Soft drop</span>
            <span className="control-hint"><kbd>Space</kbd> Hard drop</span>
            <span className="control-hint"><kbd>↑ X</kbd> Rotate</span>
            <span className="control-hint"><kbd>Z</kbd> Rotate CCW</span>
            <span className="control-hint"><kbd>A</kbd> 180°</span>
            <span className="control-hint"><kbd>C</kbd> Hold</span>
            <span className="control-hint"><kbd>P</kbd> Pause</span>
          </div>
        </div>
      </aside>
    </>
  )
}

export function MobileHud({ game }: { game: UseGameResult }) {
  const { hud } = game
  return (
    <div className="mobile-hud">
      <div className="mh-row">
        <div className="mh-hold" onClick={game.api.hold} role="button" tabIndex={-1}>
          <MiniPiece type={hud.holdType} small />
        </div>
        <div className="mh-next">
          {hud.next.slice(0, 4).map((t, i) => (
            <MiniPiece key={`${t}-${i}`} type={t} small />
          ))}
        </div>
        <Badges hud={hud} />
      </div>
      <div className="mh-stats">
        <span className="mh-score">{hud.score.toLocaleString()}</span>
        <span>LV {hud.level}</span>
        <span>LN {hud.lines}</span>
        <span>{formatTime(hud.elapsedMs)}</span>
      </div>
    </div>
  )
}