import { useLayoutEffect, useRef } from 'react'
import type { SlideRender } from '../types'

function cloneWithCanvas(el: HTMLElement) {
  const c = el.cloneNode(true) as HTMLElement
  const src = el.querySelectorAll('canvas')
  const dst = c.querySelectorAll('canvas')
  src.forEach((s, i) => {
    const d = dst[i]
    if (!d) return
    d.width = s.width
    d.height = s.height
    d.getContext('2d')?.drawImage(s, 0, 0)
  })
  return c
}

export function SlideCanvas({ render, width, aspect }: { render?: SlideRender; width: number; aspect: number }) {
  const ref = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    if (!ref.current) return
    if (render?.kind === 'dom') ref.current.replaceChildren(cloneWithCanvas(render.el))
    else ref.current.replaceChildren()
  }, [render])
  const height = width / aspect
  return (
    <div className="slide-canvas" style={{ width, height }}>
      {render?.kind === 'image' && <img src={render.src} alt="" draggable={false} />}
      {render?.kind === 'dom' && (
        <div
          ref={ref}
          className="slide-dom"
          style={{ width: render.width, height: render.height, transform: `scale(${width / render.width})` }}
        />
      )}
      {!render && <div className="slide-missing">プレビューを表示できません</div>}
    </div>
  )
}
