import { useEffect, useRef } from 'react'
import { COLS, ROWS } from '../game/constants.js'
import * as audio from '../game/audio.js'

// Board canvas + pointer-gesture layer (drag to move, drag down to soft drop,
// swipe up to hard drop, tap to rotate, second finger to hold).
export default function BoardCanvas({ game }) {
  const { canvasRef, viewRef, api } = game
  const wrapRef = useRef(null)
  const touch = useRef(null)

  // Size the canvas to fit the wrapper, honoring devicePixelRatio.
  useEffect(() => {
    const wrap = wrapRef.current
    const canvas = canvasRef.current
    if (!wrap || !canvas) return undefined
    const resize = () => {
      const w = wrap.clientWidth
      const h = wrap.clientHeight
      if (!w || !h) return
      const dpr = Math.min(window.devicePixelRatio || 1, 2)
      const cell = Math.max(8, Math.floor(Math.min(w / COLS, h / ROWS)))
      const boardW = cell * COLS
      const boardH = cell * ROWS
      canvas.width = boardW * dpr
      canvas.height = boardH * dpr
      canvas.style.width = `${boardW}px`
      canvas.style.height = `${boardH}px`
      viewRef.current = { cell, boardW, boardH, dpr }
    }
    resize()
    const ro = new ResizeObserver(resize)
    ro.observe(wrap)
    return () => ro.disconnect()
  }, [canvasRef, viewRef])

  const onPointerDown = (e) => {
    audio.initAudio()
    if (touch.current) {
      // A second finger anywhere = hold swap.
      api.hold()
      return
    }
    e.preventDefault()
    try { e.currentTarget.setPointerCapture(e.pointerId) } catch { /* ignore */ }
    touch.current = {
      id: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      lastX: e.clientX,
      lastY: e.clientY,
      startT: performance.now(),
      accX: 0,
      accY: 0,
      moved: false,
    }
  }

  const onPointerMove = (e) => {
    const t = touch.current
    if (!t || e.pointerId !== t.id) return
    e.preventDefault()
    const view = viewRef.current
    const step = view ? Math.max(16, view.cell * 0.85) : 24
    const dx = e.clientX - t.lastX
    const dy = e.clientY - t.lastY
    t.lastX = e.clientX
    t.lastY = e.clientY
    t.accX += dx
    t.accY += dy
    if (Math.abs(e.clientX - t.startX) + Math.abs(e.clientY - t.startY) > 12) t.moved = true
    while (t.accX >= step) { api.move(1); t.accX -= step }
    while (t.accX <= -step) { api.move(-1); t.accX += step }
    while (t.accY >= step) { api.softStep(); t.accY -= step }
    if (t.accY <= -step) t.accY = 0 // upward drags are reserved for hard drop
  }

  const onPointerUp = (e) => {
    const t = touch.current
    if (!t || e.pointerId !== t.id) return
    touch.current = null
    const dt = performance.now() - t.startT
    const dy = e.clientY - t.startY
    const dxTotal = Math.abs(e.clientX - t.startX)
    if (dy < -60 && dt < 400 && dxTotal < 90) {
      api.hardDrop()
      return
    }
    if (!t.moved && dt < 260) api.rotate(1)
  }

  const onPointerCancel = () => { touch.current = null }

  return (
    <div
      className="board-wrap"
      ref={wrapRef}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerCancel}
    >
      <canvas ref={canvasRef} className="board-canvas" />
      <div className="popups" aria-hidden="true">
        {game.popups.map((p) => (
          <div key={p.id} className={`popup popup--${p.kind}`}>{p.text}</div>
        ))}
      </div>
    </div>
  )
}