import type { CSSProperties } from 'react'
import { useGame } from './hooks/useGame'
import BoardCanvas from './components/BoardCanvas'
import TouchControls from './components/TouchControls'
import Overlays from './components/Overlays'
import { TopBar, DesktopSides, MobileHud } from './components/Hud'

export default function App() {
  const game = useGame()
  const hue = ((game.hud.level - 1) * 36) % 360

  return (
    <div className="app" style={{ '--hue': hue } as CSSProperties}>
      <div className="aurora" aria-hidden="true">
        <i /><i /><i />
      </div>
      <div className="scanlines" aria-hidden="true" />
      <div className="vignette" aria-hidden="true" />

      <TopBar game={game} />
      <div className="stage-row">
        <DesktopSides game={game} />
        <main className="stage">
          <BoardCanvas game={game} />
        </main>
      </div>
      <MobileHud game={game} />
      <TouchControls game={game} />
      <Overlays game={game} />
    </div>
  )
}