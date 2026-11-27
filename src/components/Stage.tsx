import { useEffect, useRef, useState } from 'react'
import type { FeedbackComment, LoadedDeck, Rect } from '../types'
import { SlideCanvas } from './SlideCanvas'

interface Props {
  deck: LoadedDeck
  current: number
  comments: FeedbackComment[] // 全コメント（番号付けのため）
  draftRect: Rect | null
  activeId: string | null
  hoverId: string | null
  showMarks: boolean
  onRegion: (r: Rect) => void
  onPickComment: (id: string) => void
  onSlideComment: () => void
  onHover: (id: string | null) => void
}

const clamp = (v: number) => Math.max(0, Math.min(1, v))

export function Stage(p: Props) {
  const wrapRef = useRef<HTMLDivElement>(null)
  const [size, setSize] = useState({ w: 800, h: 500 })
  const [drag, setDrag] = useState<{ x0: number; y0: number; x1: number; y1: number } | null>(null)

  useEffect(() => {
    const el = wrapRef.current
    if (!el) return
    const ro = new ResizeObserver(() => setSize({ w: el.clientWidth, h: el.clientHeight }))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  const pad = 40
  const width = Math.max(200, Math.min(size.w - pad * 2, (size.h - pad * 2) * p.deck.aspect))
  const height = width / p.deck.aspect

  const pos = (e: React.PointerEvent) => {
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect()
    return { x: clamp((e.clientX - r.left) / r.width), y: clamp((e.clientY - r.top) / r.height) }
  }

  const onDown = (e: React.PointerEvent) => {
    if (e.button !== 0 || (e.target as HTMLElement).closest('.mark')) return
    ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
    const q = pos(e)
    setDrag({ x0: q.x, y0: q.y, x1: q.x, y1: q.y })
  }
  const onMove = (e: React.PointerEvent) => {
    if (!drag) return
    const q = pos(e)
    setDrag({ ...drag, x1: q.x, y1: q.y })
  }
  const onUp = () => {
    if (!drag) return
    const r = toRect(drag)
    setDrag(null)
    if (r.w * width > 8 && r.h * height > 8) p.onRegion(r)
  }

  const regionComments = p.comments.filter((c) => c.target.type === 'region' && c.target.slide === p.current)
  const live = drag ? toRect(drag) : p.draftRect

  return (
    <div className="stage" ref={wrapRef}>
      <div className="stage-slide" style={{ width, height }}>
        <SlideCanvas render={p.deck.renders[p.current]} width={width} aspect={p.deck.aspect} />
        <div
          className="overlay"
          onPointerDown={onDown}
          onPointerMove={onMove}
          onPointerUp={onUp}
          onDoubleClick={p.onSlideComment}
        >
          {p.showMarks &&
            regionComments.map((c) => {
              const r = (c.target as { rect: Rect }).rect
              const num = p.comments.indexOf(c) + 1
              const on = p.activeId === c.id || p.hoverId === c.id
              return (
                <div
                  key={c.id}
                  className={`mark ${on ? 'on' : ''} ${c.resolved ? 'resolved' : ''} pr-${c.priority}`}
                  style={box(r)}
                  onClick={() => p.onPickComment(c.id)}
                  onMouseEnter={() => p.onHover(c.id)}
                  onMouseLeave={() => p.onHover(null)}
                >
                  <span className="mark-num">{num}</span>
                </div>
              )
            })}
          {live && <div className="mark draft" style={box(live)} />}
        </div>
      </div>
      <div className="stage-hint">ドラッグで範囲を囲んでコメント ・ ダブルクリックでスライドにコメント</div>
    </div>
  )
}

const toRect = (d: { x0: number; y0: number; x1: number; y1: number }): Rect => ({
  x: Math.min(d.x0, d.x1),
  y: Math.min(d.y0, d.y1),
  w: Math.abs(d.x1 - d.x0),
  h: Math.abs(d.y1 - d.y0),
})

const box = (r: Rect) => ({
  left: `${r.x * 100}%`,
  top: `${r.y * 100}%`,
  width: `${r.w * 100}%`,
  height: `${r.h * 100}%`,
})
