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

  // ズーム: Ctrl / ⌘ + ホイール（トラックパッドのピンチも）でカーソル位置を中心に拡大。拡大中はホイールで移動
  const slideRef = useRef<HTMLDivElement>(null)
  const [zoomAt, setZoom] = useState({ s: 1, x: 0, y: 0, slide: p.current })
  const zoom = zoomAt.slide === p.current ? zoomAt : { s: 1, x: 0, y: 0, slide: p.current } // スライドを変えたら等倍に戻す
  const zoomRef = useRef(zoom)
  useEffect(() => {
    zoomRef.current = zoom
  })
  useEffect(() => {
    const el = wrapRef.current
    if (!el) return
    const onWheel = (e: WheelEvent) => {
      const r = slideRef.current?.getBoundingClientRect()
      if (!r) return
      if (e.ctrlKey || e.metaKey) {
        e.preventDefault() // ページ全体のズームを止める
        const z = zoomRef.current
        const s = Math.max(1, Math.min(8, z.s * Math.exp(-e.deltaY * 0.002)))
        const k = 1 - s / z.s
        setZoom(s === 1 ? { ...z, s: 1, x: 0, y: 0 } : { ...z, s, x: z.x + (e.clientX - r.left) * k, y: z.y + (e.clientY - r.top) * k })
      } else if (zoomRef.current.s > 1) {
        e.preventDefault()
        const z = zoomRef.current
        setZoom({ ...z, x: z.x - e.deltaX, y: z.y - e.deltaY })
      }
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => el.removeEventListener('wheel', onWheel)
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
      {zoom.s > 1 && (
        <button className="btn sm zoom-reset" onClick={() => setZoom({ s: 1, x: 0, y: 0, slide: p.current })}>
          {Math.round(zoom.s * 100)}% ・ 元に戻す
        </button>
      )}
      <div
        className="stage-slide"
        ref={slideRef}
        style={{ width, height, transform: zoom.s > 1 ? `translate(${zoom.x}px, ${zoom.y}px) scale(${zoom.s})` : undefined }}
      >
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
      <div className="stage-hint">ドラッグで囲んでコメント ・ Shift + ドラッグで箇所を追加 ・ ダブルクリックでスライドにコメント ・ Ctrl + ホイールでズーム</div>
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
