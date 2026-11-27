import { useEffect, useRef } from 'react'
import type { FeedbackComment, LoadedDeck } from '../types'
import { SlideCanvas } from './SlideCanvas'

interface Props {
  deck: LoadedDeck
  comments: FeedbackComment[]
  current: number
  selection: { from: number; to: number } | null
  activeGap: number | null
  onSelect: (i: number, shift: boolean) => void
  onGap: (after: number) => void
  onRangeComment: () => void
  onClearSelection: () => void
}

const THUMB_W = 168

export function Thumbnails(p: Props) {
  const { deck, comments } = p
  const n = deck.slides.length
  const listRef = useRef<HTMLDivElement>(null)

  const slideCount = (i: number) =>
    comments.filter((c) => !c.resolved && (c.target.type === 'slide' || c.target.type === 'region') && c.target.slide === i).length
  const gapCount = (a: number) => comments.filter((c) => !c.resolved && c.target.type === 'gap' && c.target.after === a).length
  const ranges = comments.filter((c) => c.target.type === 'range' && !c.resolved).map((c) => c.target as { from: number; to: number })
  const inRange = (i: number) => ranges.some((r) => r.from <= i && i <= r.to)
  const gapInRange = (a: number) => ranges.some((r) => r.from < a && a <= r.to)

  const { current } = p
  useEffect(() => {
    listRef.current?.querySelector(`[data-thumb="${current}"]`)?.scrollIntoView({ block: 'nearest' })
  }, [current])

  const sel = p.selection
  const multi = sel && sel.to > sel.from

  const gap = (a: number) => {
    const cnt = gapCount(a)
    return (
      <div
        key={`g${a}`}
        className={`gap ${cnt ? 'has' : ''} ${p.activeGap === a ? 'active' : ''} ${gapInRange(a) ? 'ranged' : ''}`}
        onClick={() => p.onGap(a)}
        title={a === 0 ? '1 枚目の前にコメント' : a === n ? '最後の後にコメント' : `${a} と ${a + 1} の間にコメント`}
      >
        <span className="gap-line" />
        <span className="gap-btn">{cnt ? `💬 ${cnt}` : '＋ 間にコメント'}</span>
      </div>
    )
  }

  return (
    <aside className="thumbs">
      <div className="thumbs-list" ref={listRef}>
        {deck.slides.map((s, i) => {
          const cnt = slideCount(i)
          const selected = sel && sel.from <= i && i <= sel.to
          return (
            <div key={i} className="thumb-block">
              {gap(i)}
              <div
                data-thumb={i}
                className={`thumb ${i === p.current ? 'current' : ''} ${selected && multi ? 'selected' : ''} ${inRange(i) ? 'ranged' : ''}`}
                onClick={(e) => p.onSelect(i, e.shiftKey)}
              >
                <span className="thumb-num">{i + 1}</span>
                <div className="thumb-img">
                  <SlideCanvas render={deck.renders[i]} width={THUMB_W} aspect={deck.aspect} />
                  {cnt > 0 && <span className="thumb-badge">{cnt}</span>}
                </div>
                <span className="sr-only">{s.title}</span>
              </div>
            </div>
          )
        })}
        {gap(n)}
        <div className="thumbs-hint">Shift + クリックで複数スライドを選択</div>
      </div>
      {multi && (
        <div className="range-bar">
          <div>
            <b>
              {sel.from + 1}〜{sel.to + 1}
            </b>{' '}
            を選択中
          </div>
          <div className="range-actions">
            <button className="btn primary sm" onClick={p.onRangeComment}>
              範囲にコメント
            </button>
            <button className="btn sm" onClick={p.onClearSelection}>
              解除
            </button>
          </div>
        </div>
      )}
    </aside>
  )
}
