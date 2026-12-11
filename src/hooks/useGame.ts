import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { MutableRefObject } from 'react'
import { Engine } from '../game/engine'
import type { ClearEvent, HudData } from '../game/engine'
import {
  makeFx, addShake, addFlash, clearBurst, perfectClearBurst, drawFrame,
} from '../game/renderer'
import type { Fx, View } from '../game/renderer'
import * as audio from '../game/audio'
import { DAS_MS, ARR_MS } from '../game/constants'

const SETTINGS_KEY = '***'
const BEST_KEY = '***'

export interface GameSettings {
  sound: boolean
  music: boolean
  ghost: boolean
  shake: boolean
}

const DEFAULT_SETTINGS: GameSettings = { sound: true, music: true, ghost: true, shake: true }

export interface BestScore {
  score: number
  lines: number
  level: number
  date?: number
}

export type PopupKind = 'clear' | 'tetris' | 'tspin' | 'combo' | 'perfect' | 'level'

export interface Popup {
  id: number
  text: string
  kind: PopupKind
}

export interface GameApi {
  move(dx: number): void
  rotate(dir: number): void
  hardDrop(): void
  hold(): void
  softDrop(on: boolean): void
  softStep(): boolean
  start(): void
  restart(): void
  pauseToggle(): void
}

export interface UseGameResult {
  engine: Engine
  hud: HudData
  popups: Popup[]
  settings: GameSettings
  best: BestScore
  isNewBest: boolean
  api: GameApi
  viewRef: MutableRefObject<View | null>
  canvasRef: MutableRefObject<HTMLCanvasElement | null>
  updateSettings(patch: Partial<GameSettings>): void
}

interface DasState {
  held: boolean
  t: number
  acc: number
}

function loadJSON<T>(key: string, fallback: T): T {
  try {
    const v = JSON.parse(localStorage.getItem(key) ?? 'null') as Partial<T> | null
    return v ? { ...fallback, ...v } : fallback
  } catch {
    return fallback
  }
}

const POPUP_COLORS = ['#ff0a54', '#ff8500', '#ffd60a', '#38b000', '#00e5ff', '#3a86ff', '#c77dff']

export function useGame(): UseGameResult {
  const engineRef = useRef<Engine | null>(null)
  if (!engineRef.current) engineRef.current = new Engine()
  const engine = engineRef.current

  const fxRef = useRef<Fx | null>(null)
  if (!fxRef.current) fxRef.current = makeFx()
  const viewRef = useRef<View | null>(null)
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const popupId = useRef(0)
  const keysRef = useRef<{ left: DasState; right: DasState }>({
    left: { held: false, t: 0, acc: 0 },
    right: { held: false, t: 0, acc: 0 },
  })

  const [hud, setHud] = useState<HudData>(() => engine.getHud())
  const [popups, setPopups] = useState<Popup[]>([])
  const [settings, setSettings] = useState<GameSettings>(() =>
    loadJSON(SETTINGS_KEY, DEFAULT_SETTINGS),
  )
  const [best, setBest] = useState<BestScore>(() =>
    loadJSON(BEST_KEY, { score: 0, lines: 0, level: 1 }),
  )
  const [isNewBest, setIsNewBest] = useState(false)

  const settingsRef = useRef<GameSettings>(settings)
  settingsRef.current = settings

  // ----- HUD sync -----

  const syncHud = useCallback(() => {
    const h = engine.getHud()
    setHud((prev) => {
      if (prev.next.join(',') !== h.next.join(',')) return h
      for (const k of Object.keys(h) as (keyof HudData)[]) {
        if (k === 'next' || k === 'elapsedMs') continue
        if (prev[k] !== h[k]) return h
      }
      return prev
    })
  }, [engine])

  useEffect(() => {
    const iv = window.setInterval(() => {
      const e = engine.getHud().elapsedMs
      setHud((prev) => (prev.elapsedMs === e ? prev : { ...prev, elapsedMs: e }))
    }, 500)
    return () => window.clearInterval(iv)
  }, [engine])

  // ----- Popups -----

  const pushPopup = useCallback((text: string, kind: PopupKind) => {
    const id = ++popupId.current
    setPopups((p) => [...p.slice(-5), { id, text, kind }])
    window.setTimeout(() => setPopups((p) => p.filter((x) => x.id !== id)), 1500)
  }, [])

  const handleClear = useCallback(
    (evt: ClearEvent) => {
      const fx = fxRef.current
      const view = viewRef.current
      if (!fx) return

      audio.play('clear', evt.count)
      if (evt.tspin) audio.play('tspin')
      if (evt.combo > 0) audio.play('combo', evt.combo)
      if (evt.perfect) audio.play('perfect')
      if (evt.levelUp) audio.play('levelup')

      if (evt.rows && evt.rows.length && view) {
        addFlash(fx, evt.rows)
        clearBurst(
          fx, evt.rows,
          (c, r) => POPUP_COLORS[(c + r) % POPUP_COLORS.length] as string,
          view.cell, 0, 0,
        )
      }
      addShake(fx, 2 + evt.count * 3 + (evt.tspin ? 5 : 0) + (evt.perfect ? 8 : 0))
      if (evt.perfect && view) {
        perfectClearBurst(fx, view.boardW, view.boardH)
      }

      if (evt.label) {
        pushPopup(evt.label, evt.count === 4 ? 'tetris' : evt.tspin ? 'tspin' : 'clear')
      }
      if (evt.combo > 0) pushPopup(`COMBO ×${evt.combo}`, 'combo')
      if (evt.perfect) pushPopup('PERFECT CLEAR!', 'perfect')
      if (evt.levelUp) pushPopup(`LEVEL ${evt.newLevel}`, 'level')
    },
    [pushPopup],
  )

  // ----- Engine event wiring -----

  useEffect(() => {
    const fx = fxRef.current
    if (!fx) return undefined
    const unsub = engine.on((evt) => {
      switch (evt.type) {
        case 'move':
          audio.play('move')
          break
        case 'rotate':
          audio.play('rotate')
          break
        case 'hold':
          audio.play('hold')
          break
        case 'harddrop':
          audio.play('harddrop')
          addShake(fx, Math.min(16, 4 + evt.distance))
          break
        case 'clear':
          handleClear(evt)
          break
        case 'gameover': {
          audio.play('gameover')
          audio.syncMusic(false)
          addShake(fx, 20)
          const s = engine.score
          setBest((prev) => {
            if (s > prev.score) {
              const nb: BestScore = {
                score: s, lines: engine.lines, level: engine.level, date: Date.now(),
              }
              try { localStorage.setItem(BEST_KEY, JSON.stringify(nb)) } catch { /* ignore */ }
              setIsNewBest(true)
              return nb
            }
            return prev
          })
          break
        }
        case 'start':
          audio.play('start')
          setIsNewBest(false)
          break
        default:
          break
      }
      syncHud()
    })
    return unsub
  }, [engine, handleClear, syncHud])

  // ----- Actions -----

  const api = useMemo<GameApi>(() => ({
    move: (dx) => engine.move(dx),
    rotate: (dir) => engine.rotate(dir),
    hardDrop: () => engine.hardDrop(),
    hold: () => engine.hold(),
    softDrop: (on) => engine.setSoftDrop(on),
    softStep: () => engine.softStep(),
    start: () => {
      audio.initAudio()
      engine.start()
      audio.syncMusic(true)
    },
    restart: () => {
      audio.initAudio()
      engine.restart()
      audio.syncMusic(true)
    },
    pauseToggle: () => {
      audio.play('ui')
      engine.togglePause()
    },
  }), [engine])

  const updateSettings = useCallback((patch: Partial<GameSettings>) => {
    setSettings((prev) => {
      const next = { ...prev, ...patch }
      try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(next)) } catch { /* ignore */ }
      audio.setAudioSettings(next)
      return next
    })
  }, [])

  // ----- Main loop: DAS/ARR + gravity + render -----

  useEffect(() => {
    let raf = 0
    let last = performance.now()

    const stepDas = (dir: 'left' | 'right', dt: number): void => {
      const s = keysRef.current[dir]
      if (!s.held) { s.t = 0; s.acc = 0; return }
      if (engine.gameState !== 'playing') return
      s.t += dt
      if (s.t >= DAS_MS) {
        s.acc += dt
        while (s.acc >= ARR_MS) {
          engine.move(dir === 'left' ? -1 : 1)
          s.acc -= ARR_MS
        }
      }
    }

    const loop = (now: number): void => {
      const dt = Math.min(64, now - last)
      last = now
      stepDas('left', dt)
      stepDas('right', dt)
      engine.update(dt)
      const canvas = canvasRef.current
      const view = viewRef.current
      const fx = fxRef.current
      if (canvas && view && fx) {
        const ctx = canvas.getContext('2d')
        if (ctx) {
          const s = settingsRef.current
          drawFrame(ctx, engine, fx, view, { ghost: s.ghost, shakeEnabled: s.shake })
        }
      }
      raf = requestAnimationFrame(loop)
    }
    raf = requestAnimationFrame(loop)
    return () => cancelAnimationFrame(raf)
  }, [engine])

  // ----- Keyboard -----

  useEffect(() => {
    const down = (e: KeyboardEvent): void => {
      audio.initAudio()
      const k = e.key
      const code = e.code

      if (engine.gameState === 'ready') {
        if (!e.metaKey && !e.ctrlKey && !e.altKey) {
          e.preventDefault()
          api.start()
        }
        return
      }
      if (engine.gameState === 'over') {
        if (k === 'Enter' || code === 'Space' || k === 'r' || k === 'R') {
          e.preventDefault()
          api.restart()
        }
        return
      }
      if (e.repeat) return

      switch (code) {
        case 'ArrowLeft':
          e.preventDefault()
          keysRef.current.right.held = false
          keysRef.current.left = { held: true, t: 0, acc: 0 }
          api.move(-1)
          break
        case 'ArrowRight':
          e.preventDefault()
          keysRef.current.left.held = false
          keysRef.current.right = { held: true, t: 0, acc: 0 }
          api.move(1)
          break
        case 'ArrowDown':
          e.preventDefault()
          api.softDrop(true)
          break
        case 'ArrowUp':
        case 'KeyX':
          e.preventDefault()
          api.rotate(1)
          break
        case 'KeyZ':
          api.rotate(-1)
          break
        case 'KeyA':
          api.rotate(2)
          break
        case 'Space':
          e.preventDefault()
          api.hardDrop()
          break
        case 'KeyC':
        case 'ShiftLeft':
        case 'ShiftRight':
          api.hold()
          break
        case 'KeyP':
        case 'Escape':
          api.pauseToggle()
          break
        case 'KeyR':
          api.restart()
          break
        case 'KeyM':
          updateSettings({ sound: !settingsRef.current.sound })
          break
        default:
          break
      }
    }

    const up = (e: KeyboardEvent): void => {
      switch (e.code) {
        case 'ArrowLeft':
          keysRef.current.left.held = false
          break
        case 'ArrowRight':
          keysRef.current.right.held = false
          break
        case 'ArrowDown':
          api.softDrop(false)
          break
        default:
          break
      }
    }

    window.addEventListener('keydown', down)
    window.addEventListener('keyup', up)
    return () => {
      window.removeEventListener('keydown', down)
      window.removeEventListener('keyup', up)
    }
  }, [api, updateSettings, engine])

  // ----- Auto-pause when the app loses focus -----

  useEffect(() => {
    const onVis = (): void => { if (document.hidden) engine.pause() }
    const onBlur = (): void => { engine.pause() }
    document.addEventListener('visibilitychange', onVis)
    window.addEventListener('blur', onBlur)
    return () => {
      document.removeEventListener('visibilitychange', onVis)
      window.removeEventListener('blur', onBlur)
    }
  }, [engine])

  // ----- Music follows game state -----

  useEffect(() => {
    audio.setAudioSettings(settings)
    if (hud.gameState === 'playing' && settings.music) audio.syncMusic(true)
    else audio.stopMusic()
  }, [hud.gameState, settings])

  return {
    engine,
    hud,
    popups,
    settings,
    best,
    isNewBest,
    api,
    viewRef,
    canvasRef,
    updateSettings,
  }
}