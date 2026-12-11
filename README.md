# NEON TETRIS ULTRA 🎮

The most over-the-top Tetris clone you've ever seen. React + Vite, zero runtime
dependencies, zero audio assets — every sound and the entire chiptune
soundtrack are synthesized live with WebAudio.

## Features

**Gameplay (guideline-accurate)**
- Full SRS rotation with wall kicks (+ 180° spins), 7-bag randomizer
- Hold, 5-piece next queue, ghost piece, DAS/ARR keyboard repeat, lock delay
  with move resets (15 max)
- T-spin detection (3-corner rule, mini/full), combos, back-to-back ×1.5,
  perfect-clear bonuses, guideline gravity curve to level 30
- Block-out / lock-out game over rules

**The "over the top" part**
- Neon canvas renderer: glowing gradient blocks, pulsing active piece,
  rainbow line-clear flashes, confetti particle bursts, screen shake,
  danger vignette when the stack tops out
- Level-up hue shift: the whole UI's color theme rotates as you climb
- Animated aurora background, CRT scanlines, vignette
- Floating combo / T-SPIN / B2B / PERFECT CLEAR popups
- Synthesized SFX for everything + a looping Korobeiniki chiptune
  (dual-oscillator lead + pumping bass), all toggleable

**Production-ready**
- Touch-first: swipe gestures on the board (drag = move, drag ↓ = soft drop,
  swipe ↑ = hard drop, tap = rotate, second finger = hold) plus an on-screen
  button cluster on coarse-pointer devices
- Responsive desktop/mobile layouts, PWA manifest, safe-area insets
- High score + settings persisted to localStorage
- Auto-pause on tab switch / window blur
- `prefers-reduced-motion` respected
- 16 vitest engine tests (rotation kicks, 7-bag, scoring, T-spins, hold…)

## Run it

```bash
npm install
npm run dev        # dev server on :5173
npm test           # engine unit tests
npm run build      # production bundle -> dist/
npm run serve      # static server for dist/ on 0.0.0.0:4173
```

## Play from your phone (tailnet)

With Tailscale running, point your phone at:

```
http://<this-machine's-tailscale-ip>:4173
```

Find the IP with `tailscale ip -4`. The server binds `0.0.0.0`, so any device
on your tailnet can reach it. Tip: in Safari/Chrome on iOS, open the share
sheet → "Add to Home Screen" for a fullscreen, app-like experience.

## Controls

| Key | Action |
| --- | --- |
| ← / → | Move (hold to repeat) |
| ↓ | Soft drop |
| Space | Hard drop |
| ↑ / X | Rotate CW |
| Z | Rotate CCW |
| A | 180° |
| C / Shift | Hold |
| P / Esc | Pause |
| R | Restart |
| M | Mute |

Touch: drag to move, drag down to soft drop, swipe up to hard drop,
tap to rotate, second finger to hold — or use the on-screen buttons.

## Layout

```
src/game/constants.js  board, shapes, SRS kick tables, scoring tables
src/game/engine.js     pure game engine (no DOM) — the tested core
src/game/renderer.js   canvas renderer: blocks, particles, shake, flashes
src/game/audio.js      WebAudio synth SFX + Korobeiniki chiptune scheduler
src/hooks/useGame.js   React glue: rAF loop, DAS, input, events, HUD state
src/components/        canvas, HUD, touch controls, overlays
server.mjs             zero-dependency static server (SPA fallback)
tests/engine.test.js   vitest suite for the engine
```