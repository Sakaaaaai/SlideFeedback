import { useEffect, useRef, useState } from 'react'
import type { FeedbackComment, LoadedDeck, Rect } from '../types'
import { SlideCanvas } from './SlideCanvas'

interface Props {
  deck: LoadedDeck
  current: number
  comments: FeedbackComment[] // 全コメント（番号付けのため）
  draftRects: Rect[]
  activeId: string | null
  hoverId: string | null
  showMarks: boolean
  onRegion: (r: Rect, shift: boolean) => void
  onPickComment: (id: string) => void
  onSlideComment: () => void
  onHover: (id: string | null) => void
}

const clamp = (v: number) => Math.max(0, Math.min(1, v))

export function Stage(p: Props) {
  const wrapRef = useRef<HTMLDivElement>(null)
  const [size, setSize] = useState({ w: 800, h: 500 })
  const [drag, setDrag] = useState<{ x0: number; y0: number; x1: number; y1: number; shift: boolean } | null>(null)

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
    setDrag({ x0: q.x, y0: q.y, x1: q.x, y1: q.y, shift: e.shiftKey })
  }
  const onMove = (e: React.PointerEvent) => {
    if (!drag) return
    const q = pos(e)
    setDrag({ ...drag, x1: q.x, y1: q.y })
  }
  const onUp = (e: React.PointerEvent) => {
    if (!drag) return
    const r = toRect(drag)
    setDrag(null)
    if (r.w * width > 8 && r.h * height > 8) p.onRegion(r, drag.shift || e.shiftKey)
  }

  const regionComments = p.comments.filter((c) => c.target.type === 'region' && c.target.slide === p.current)
  // Shift で足しているときは既存の下書き箇所も見せたまま
  const drafts = drag && !drag.shift ? [] : p.draftRects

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
            regionComments.flatMap((c) => {
              const rs = (c.target as { rects: Rect[] }).rects
              const num = p.comments.indexOf(c) + 1
              const on = p.activeId === c.id || p.hoverId === c.id
              return rs.map((r, k) => (
                <div
                  key={`${c.id}-${k}`}
                  className={`mark ${on ? 'on' : ''} ${c.resolved ? 'resolved' : ''}`}
                  style={box(r)}
                  onClick={() => p.onPickComment(c.id)}
                  onMouseEnter={() => p.onHover(c.id)}
                  onMouseLeave={() => p.onHover(null)}
                >
                  <span className="mark-num">{num}</span>
                </div>
              ))
            })}
          {drafts.map((r, k) => (
            <div key={k} className="mark draft" style={box(r)}>
              {drafts.length > 1 && <span className="mark-num">{k + 1}</span>}
            </div>
          ))}
          {drag && <div className="mark draft" style={box(toRect(drag))} />}
        </div>
      </div>
      <div className="stage-hint">ドラッグで囲んでコメント ・ Shift + ドラッグで箇所を追加 ・ ダブルクリックでスライドにコメント</div>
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
