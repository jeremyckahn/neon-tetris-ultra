import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Engine } from '../game/engine.js'
import {
  makeFx, addShake, addFlash, clearBurst, perfectClearBurst, drawFrame,
} from '../game/renderer.js'
import * as audio from '../game/audio.js'
import { DAS_MS, ARR_MS } from '../game/constants.js'

const SETTINGS_KEY = '***'
const BEST_KEY = '***'
const DEFAULT_SETTINGS = { sound: true, music: true, ghost: true, shake: true }

function loadJSON(key, fallback) {
  try {
    const v = JSON.parse(localStorage.getItem(key))
    return v ? { ...fallback, ...v } : fallback
  } catch {
    return fallback
  }
}

const POPUP_COLORS = ['#ff0a54', '#ff8500', '#ffd60a', '#38b000', '#00e5ff', '#3a86ff', '#c77dff']

export function useGame() {
  const engineRef = useRef(null)
  if (!engineRef.current) engineRef.current = new Engine()
  const engine = engineRef.current

  const fxRef = useRef(null)
  if (!fxRef.current) fxRef.current = makeFx()
  const viewRef = useRef(null)
  const canvasRef = useRef(null)
  const popupId = useRef(0)
  const keysRef = useRef({
    left: { held: false, t: 0, acc: 0 },
    right: { held: false, t: 0, acc: 0 },
  })

  const [hud, setHud] = useState(() => engine.getHud())
  const [popups, setPopups] = useState([])
  const [settings, setSettings] = useState(() => loadJSON(SETTINGS_KEY, DEFAULT_SETTINGS))
  const [best, setBest] = useState(() => loadJSON(BEST_KEY, { score: 0, lines: 0, level: 1 }))
  const [isNewBest, setIsNewBest] = useState(false)

  const settingsRef = useRef(settings)
  settingsRef.current = settings

  // ----- HUD sync -----

  const syncHud = useCallback(() => {
    const h = engine.getHud()
    setHud((prev) => {
      if (prev.next.join(',') !== h.next.join(',')) return h
      for (const k of Object.keys(h)) {
        if (k === 'next' || k === 'elapsedMs') continue
        if (prev[k] !== h[k]) return h
      }
      return prev
    })
  }, [engine])

  useEffect(() => {
    const iv = setInterval(() => {
      const e = engine.getHud().elapsedMs
      setHud((prev) => (prev.elapsedMs === e ? prev : { ...prev, elapsedMs: e }))
    }, 500)
    return () => clearInterval(iv)
  }, [engine])

  // ----- Popups -----

  const pushPopup = useCallback((text, kind) => {
    const id = ++popupId.current
    setPopups((p) => [...p.slice(-5), { id, text, kind }])
    setTimeout(() => setPopups((p) => p.filter((x) => x.id !== id)), 1500)
  }, [])

  const handleClear = useCallback(
    (evt) => {
      const fx = fxRef.current
      const view = viewRef.current

      audio.play('clear', evt.count)
      if (evt.tspin) audio.play('tspin')
      if (evt.combo > 0) audio.play('combo', evt.combo)
      if (evt.perfect) audio.play('perfect')
      if (evt.levelUp) audio.play('levelup')

      if (evt.rows && evt.rows.length && view) {
        addFlash(fx, evt.rows)
        clearBurst(
          fx, evt.rows,
          (c, r) => POPUP_COLORS[(c + r) % POPUP_COLORS.length],
          view.cell, 0, 0,
        )
      }
      addShake(fx, 2 + evt.count * 3 + (evt.tspin ? 5 : 0) + (evt.perfect ? 8 : 0))
      if (evt.perfect && view) {
        perfectClearBurst(fx, view.cell, view.boardW, view.boardH)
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
              const nb = { score: s, lines: engine.lines, level: engine.level, date: Date.now() }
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

  const api = useMemo(() => ({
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

  const updateSettings = useCallback((patch) => {
    setSettings((prev) => {
      const next = { ...prev, ...patch }
      try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(next)) } catch { /* ignore */ }
      audio.setAudioSettings(next)
      return next
    })
  }, [])

  // ----- Main loop: DAS/ARR + gravity + render -----

  useEffect(() => {
    let raf
    let last = performance.now()

    const stepDas = (dir, dt) => {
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

    const loop = (now) => {
      const dt = Math.min(64, now - last)
      last = now
      stepDas('left', dt)
      stepDas('right', dt)
      engine.update(dt)
      const canvas = canvasRef.current
      const view = viewRef.current
      if (canvas && view) {
        const ctx = canvas.getContext('2d')
        if (ctx) drawFrame(ctx, engine, fxRef.current, view, settingsRef.current)
      }
      raf = requestAnimationFrame(loop)
    }
    raf = requestAnimationFrame(loop)
    return () => cancelAnimationFrame(raf)
  }, [engine])

  // ----- Keyboard -----

  useEffect(() => {
    const down = (e) => {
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

    const up = (e) => {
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
    const onVis = () => { if (document.hidden) engine.pause() }
    const onBlur = () => engine.pause()
    document.addEventListener('visibilitychange', onVis)
    window.addEventListener('blur', () => engine.pause())
    return () => {
      document.removeEventListener('visibilitychange', onVis)
    }
  }, [engine])

  // ----- Music follows game state -----

  useEffect(() => {
    audio.setAudioSettings(settings)
    if (hud.gameState === 'playing' && settings.music) audio.syncMusic(true)
    else audio.stopMusic()
  }, [hud.gameState, settings.music, settings.sound, settings])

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