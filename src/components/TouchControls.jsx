import { useRef } from 'react'
import * as audio from '../game/audio.js'

// Button that fires once, then auto-repeats while held (for left/right).
function RepeatButton({ onFire, className = '', label, children }) {
  const timers = useRef({ to: null, iv: null })
  const stop = () => {
    clearTimeout(timers.current.to)
    clearInterval(timers.current.iv)
    timers.current.to = null
    timers.current.iv = null
  }
  const start = (e) => {
    e.preventDefault()
    e.stopPropagation()
    audio.initAudio()
    onFire()
    stop()
    timers.current.to = setTimeout(() => {
      timers.current.iv = setInterval(onFire, 80)
    }, 240)
  }
  return (
    <button
      className={`tc-btn ${className}`}
      aria-label={label}
      onPointerDown={start}
      onPointerUp={stop}
      onPointerLeave={stop}
      onPointerCancel={stop}
      onContextMenu={(e) => e.preventDefault()}
    >
      {children}
    </button>
  )
}

// Button that holds a state while pressed (soft drop).
function HoldButton({ onHold, className = '', label, children }) {
  const start = (e) => {
    e.preventDefault()
    e.stopPropagation()
    audio.initAudio()
    onHold(true)
  }
  const stop = () => onHold(false)
  return (
    <button
      className={`tc-btn ${className}`}
      aria-label={label}
      onPointerDown={start}
      onPointerUp={stop}
      onPointerLeave={stop}
      onPointerCancel={stop}
      onContextMenu={(e) => e.preventDefault()}
    >
      {children}
    </button>
  )
}

function TapButton({ onFire, className = '', label, children }) {
  return (
    <button
      className={`tc-btn ${className}`}
      aria-label={label}
      onPointerDown={(e) => {
        e.preventDefault()
        e.stopPropagation()
        audio.initAudio()
        onFire()
      }}
      onContextMenu={(e) => e.preventDefault()}
    >
      {children}
    </button>
  )
}

export default function TouchControls({ game }) {
  const { api } = game
  return (
    <div className="touch-controls">
      <div className="tc-cluster">
        <RepeatButton label="Move left" onFire={() => api.move(-1)}>◀</RepeatButton>
        <HoldButton label="Soft drop" onHold={api.softDrop}>▼</HoldButton>
        <RepeatButton label="Move right" onFire={() => api.move(1)}>▶</RepeatButton>
      </div>
      <div className="tc-cluster">
        <TapButton label="Rotate counter-clockwise" onFire={() => api.rotate(-1)}>↺</TapButton>
        <TapButton label="Hard drop" className="tc-btn--hard" onFire={api.hardDrop}>⤓</TapButton>
        <TapButton label="Rotate clockwise" className="tc-btn--rot" onFire={() => api.rotate(1)}>⟳</TapButton>
      </div>
    </div>
  )
}