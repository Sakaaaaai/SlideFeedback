import type { SlideRender } from '../types'

export function SlideCanvas({ render, width, aspect }: { render?: SlideRender; width: number; aspect: number }) {
  return (
    <div className="slide-canvas" style={{ width, height: width / aspect }}>
      {render ? <img src={render.src} alt="" draggable={false} /> : <div className="slide-missing">プレビューを表示できません</div>}
    </div>
  )
}
