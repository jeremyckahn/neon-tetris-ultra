import type { CSSProperties } from 'react'
import { MiniPiece, formatTime } from './Hud'
import type { UseGameResult, GameSettings } from '../hooks/useGame'

function Toggle({
  label, checked, onChange,
}: {
  label: string
  checked: boolean
  onChange: (v: boolean) => void
}) {
  return (
    <label className="toggle">
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
      />
      <span className="toggle-track"><span className="toggle-thumb" /></span>
      <span className="toggle-label">{label}</span>
    </label>
  )
}

function SettingsPanel({
  settings, updateSettings,
}: {
  settings: GameSettings
  updateSettings: (patch: Partial<GameSettings>) => void
}) {
  return (
    <div className="settings" onPointerDown={(e) => e.stopPropagation()}>
      <Toggle label="Sound" checked={settings.sound} onChange={(v) => updateSettings({ sound: v })} />
      <Toggle label="Music" checked={settings.music} onChange={(v) => updateSettings({ music: v })} />
      <Toggle label="Ghost piece" checked={settings.ghost} onChange={(v) => updateSettings({ ghost: v })} />
      <Toggle label="Screen shake" checked={settings.shake} onChange={(v) => updateSettings({ shake: v })} />
    </div>
  )
}

const CONTROLS: [string, string][] = [
  ['← →', 'Move'],
  ['↓', 'Soft drop'],
  ['Space', 'Hard drop'],
  ['↑ / X', 'Rotate'],
  ['Z', 'Rotate CCW'],
  ['A', '180°'],
  ['C', 'Hold'],
  ['P', 'Pause'],
]

const TOUCH_HINTS: [string, string][] = [
  ['Drag', 'Move'],
  ['Drag ↓', 'Soft drop'],
  ['Swipe ↑', 'Hard drop'],
  ['Tap', 'Rotate'],
  ['2nd finger', 'Hold'],
]

function TitleScreen({ game }: { game: UseGameResult }) {
  const { api, best, settings, updateSettings } = game
  return (
    <div className="overlay overlay--title" onPointerDown={api.start}>
      <div className="floaters" aria-hidden="true">
        {(['I', 'O', 'T', 'S', 'Z', 'J', 'L'] as const).map((t, i) => (
          <span key={t} className="floater" style={{ '--i': i, '--d': `${(i % 4) + 5}s` } as CSSProperties}>
            <MiniPiece type={t} small />
          </span>
        ))}
      </div>
      <div className="overlay-card overlay-card--title">
        <h1 className="title">
          <span className="title-neon">NEON</span>
          <span className="title-main">TETRIS</span>
          <span className="title-ultra">ULTRA</span>
        </h1>
        {best.score > 0 && (
          <p className="title-best">HIGH SCORE <b>{best.score.toLocaleString()}</b></p>
        )}
        <SettingsPanel settings={settings} updateSettings={updateSettings} />
        <div className="controls-grid">
          {CONTROLS.map(([key, action]) => (
            <span key={key} className="control-hint">
              <kbd>{key}</kbd> {action}
            </span>
          ))}
        </div>
        <div className="controls-grid controls-grid--touch">
          {TOUCH_HINTS.map(([key, action]) => (
            <span key={key} className="control-hint">
              <kbd>{key}</kbd> {action}
            </span>
          ))}
        </div>
        <button className="btn btn--primary" onPointerDown={(e) => { e.stopPropagation(); api.start() }}>
          ▶ START
        </button>
        <p className="press-any">tap or press any key</p>
      </div>
    </div>
  )
}

function PauseScreen({ game }: { game: UseGameResult }) {
  const { api, settings, updateSettings } = game
  return (
    <div className="overlay" onPointerDown={api.pauseToggle}>
      <div className="overlay-card" onPointerDown={(e) => e.stopPropagation()}>
        <h2 className="overlay-title">PAUSED</h2>
        <div className="overlay-buttons">
          <button className="btn btn--primary" onClick={api.pauseToggle}>▶ RESUME</button>
          <button className="btn" onClick={api.restart}>↻ RESTART</button>
        </div>
        <SettingsPanel settings={settings} updateSettings={updateSettings} />
      </div>
    </div>
  )
}

function GameOverScreen({ game }: { game: UseGameResult }) {
  const { hud, best, isNewBest, api } = game
  const pps = hud.elapsedMs > 1000 ? (hud.pieces / (hud.elapsedMs / 1000)).toFixed(2) : '0.00'
  const stats: [string, string | number][] = [
    ['LINES', hud.lines],
    ['LEVEL', hud.level],
    ['TIME', formatTime(hud.elapsedMs)],
    ['PIECES', hud.pieces],
    ['PPS', pps],
    ['MAX COMBO', hud.maxCombo > 0 ? `×${hud.maxCombo}` : '—'],
    ['TETRISES', hud.tetrises],
    ['T-SPINS', hud.tspins],
    ['PERFECTS', hud.perfects],
    ['HARD DROPS', hud.hardDrops],
  ]
  return (
    <div className="overlay overlay--over">
      <div className="overlay-card overlay-card--over">
        <h2 className="overlay-title overlay-title--over">GAME OVER</h2>
        {isNewBest && <div className="new-best">★ NEW HIGH SCORE ★</div>}
        <div className="final-score">{hud.score.toLocaleString()}</div>
        <div className="final-best">
          BEST {best.score.toLocaleString()}
          {!isNewBest && best.score > 0 && ` · ${(best.score - hud.score).toLocaleString()} to beat`}
        </div>
        <div className="stats-grid">
          {stats.map(([label, value]) => (
            <div key={label} className="stats-cell">
              <span className="stat-label">{label}</span>
              <span className="stat-value">{value}</span>
            </div>
          ))}
        </div>
        <button className="btn btn--primary" onClick={api.restart}>↻ PLAY AGAIN</button>
        <p className="press-any">or press Enter</p>
      </div>
    </div>
  )
}

export default function Overlays({ game }: { game: UseGameResult }) {
  const state = game.hud.gameState
  if (state === 'ready') return <TitleScreen game={game} />
  if (state === 'paused') return <PauseScreen game={game} />
  if (state === 'over') return <GameOverScreen game={game} />
  return null
}