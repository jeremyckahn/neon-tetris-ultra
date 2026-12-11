import { useRef } from 'react'
import type { PointerEvent as ReactPointerEvent, ReactNode } from 'react'
import * as audio from '../game/audio'
import type { UseGameResult } from '../hooks/useGame'

interface ButtonProps {
  onFire: () => void
  className?: string
  label: string
  children: ReactNode
}

// Button that fires once, then auto-repeats while held (for left/right).
function RepeatButton({ onFire, className = '', label, children }: ButtonProps) {
  const timers = useRef<{ to: number | null; iv: number | null }>({ to: null, iv: null })
  const stop = (): void => {
    if (timers.current.to !== null) window.clearTimeout(timers.current.to)
    if (timers.current.iv !== null) window.clearInterval(timers.current.iv)
    timers.current.to = null
    timers.current.iv = null
  }
  const start = (e: ReactPointerEvent<HTMLButtonElement>): void => {
    e.preventDefault()
    e.stopPropagation()
    audio.initAudio()
    onFire()
    stop()
    timers.current.to = window.setTimeout(() => {
      timers.current.iv = window.setInterval(onFire, 80)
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
function HoldButton({
  onHold, className = '', label, children,
}: Omit<ButtonProps, 'onFire'> & { onHold: (on: boolean) => void }) {
  const start = (e: ReactPointerEvent<HTMLButtonElement>): void => {
    e.preventDefault()
    e.stopPropagation()
    audio.initAudio()
    onHold(true)
  }
  const stop = (): void => onHold(false)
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

function TapButton({ onFire, className = '', label, children }: ButtonProps) {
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

export default function TouchControls({ game }: { game: UseGameResult }) {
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