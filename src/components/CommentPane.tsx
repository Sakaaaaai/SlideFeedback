import { useEffect, useRef, useState } from 'react'
import type { Category, FeedbackComment, LoadedDeck, Priority, Target } from '../types'
import { CATEGORY_LABEL, PRIORITY_LABEL } from '../types'
import { describeRect, elementsInRect, relatesToSlide, targetLabel } from '../lib/feedback'

export interface Draft {
  target: Target
  body: string
  category: Category
  priority: Priority
  editingId?: string
}

const TEMPLATES: Record<Target['type'], string[]> = {
  deck: ['全体的に文字量を減らす', 'デザインのトーンを統一', '結論を最初に示す構成にする', '想定読者に合わせて専門用語を減らす'],
  slide: ['メッセージが伝わりにくい', '情報量が多すぎる', 'このスライドは不要', '2枚に分割する', '図解にする'],
  region: ['文字が小さい', '誤字・表記ゆれ', 'この部分は削除', '具体例・数値を入れる', '強調する', '配置・余白を整える'],
  gap: ['ここにスライドを追加', '話のつながりが唐突', 'ここに区切り（セクション扉）を入れる', '前後を入れ替える'],
  range: ['1枚にまとめる', 'デザインを統一する', '順番を入れ替える', '内容が重複している'],
}

interface Props {
  deck: LoadedDeck
  sorted: FeedbackComment[]
  current: number
  draft: Draft | null
  activeId: string | null
  hoverId: string | null
  onDraft: (d: Draft | null) => void
  onSubmit: (d: Draft) => void
  onEdit: (c: FeedbackComment) => void
  onDelete: (id: string) => void
  onToggleResolved: (id: string) => void
  onPick: (c: FeedbackComment) => void
  onHover: (id: string | null) => void
  onNew: (t: Target) => void
}

export function CommentPane(p: Props) {
  const [tab, setTab] = useState<'slide' | 'all'>('slide')
  const [hideResolved, setHideResolved] = useState(false)
  const total = p.deck.slides.length

  const visible = p.sorted.filter(
    (c) => (tab === 'all' || relatesToSlide(c.target, p.current)) && !(hideResolved && c.resolved),
  )
  const deckComments = tab === 'slide' ? p.sorted.filter((c) => c.target.type === 'deck' && !(hideResolved && c.resolved)) : []

  return (
    <aside className="pane">
      <div className="pane-head">
        <div className="pane-title">コメント</div>
        <button className="btn primary sm" onClick={() => p.onNew({ type: 'slide', slide: p.current })}>
          ＋ 新規
        </button>
      </div>
      <div className="pane-tabs">
        <button className={tab === 'slide' ? 'on' : ''} onClick={() => setTab('slide')}>
          このスライド
        </button>
        <button className={tab === 'all' ? 'on' : ''} onClick={() => setTab('all')}>
          すべて（{p.sorted.length}）
        </button>
        <label className="pane-filter">
          <input type="checkbox" checked={hideResolved} onChange={(e) => setHideResolved(e.target.checked)} />
          対応済みを隠す
        </label>
      </div>

      <div className="pane-body">
        {p.draft && <Composer key={p.draft.editingId ?? JSON.stringify(p.draft.target)} {...p} draft={p.draft} total={total} />}

        {[...deckComments, ...visible].map((c) => (
          <Card key={c.id} c={c} num={p.sorted.indexOf(c) + 1} total={total} {...p} />
        ))}

        {!visible.length && !deckComments.length && !p.draft && (
          <div className="empty">
            <p>まだコメントはありません。</p>
            <ul>
              <li>スライド上を<b>ドラッグ</b>して一部分にコメント</li>
              <li>スライドを<b>ダブルクリック</b>でスライド全体にコメント</li>
              <li>サムネイルの<b>間</b>をクリックでスライド間にコメント</li>
              <li>
                <b>Shift + クリック</b>で複数スライドの範囲にコメント
              </li>
            </ul>
          </div>
        )}
      </div>
    </aside>
  )
}

function Composer(p: Props & { draft: Draft; total: number }) {
  const { draft } = p
  const ta = useRef<HTMLTextAreaElement>(null)
  useEffect(() => ta.current?.focus(), [])
  const set = (patch: Partial<Draft>) => p.onDraft({ ...draft, ...patch })
  const t = draft.target
  const els = t.type === 'region' ? elementsInRect(p.deck.slides[t.slide], t.rect) : []
  const submit = () => draft.body.trim() && p.onSubmit(draft)

  return (
    <div className="composer">
      <div className="composer-target">
        <TargetChip t={t} total={p.total} />
        {t.type === 'region' && <span className="muted small">{describeRect(t.rect)}</span>}
      </div>
      {els.length > 0 && (
        <div className="composer-els">
          対象: {els.map((e, i) => <span key={i} className="el-chip">{e.text ? clip(e.text) : e.name}</span>)}
        </div>
      )}
      <textarea
        ref={ta}
        value={draft.body}
        placeholder="修正してほしい内容を書く（Ctrl / ⌘ + Enter で追加）"
        onChange={(e) => set({ body: e.target.value })}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
            e.preventDefault()
            submit()
          }
          if (e.key === 'Escape') p.onDraft(null)
        }}
        rows={4}
      />
      <div className="templates">
        {TEMPLATES[t.type].map((s) => (
          <button key={s} className="tpl" onClick={() => set({ body: draft.body ? `${draft.body}\n${s}` : s })}>
            {s}
          </button>
        ))}
      </div>
      <div className="composer-row">
        <span className="lbl">優先度</span>
        <div className="seg">
          {(Object.keys(PRIORITY_LABEL) as Priority[]).map((k) => (
            <button key={k} className={`${draft.priority === k ? 'on' : ''} pr-${k}`} onClick={() => set({ priority: k })}>
              {PRIORITY_LABEL[k]}
            </button>
          ))}
        </div>
      </div>
      <div className="composer-row">
        <span className="lbl">種類</span>
        <select value={draft.category} onChange={(e) => set({ category: e.target.value as Category })}>
          {(Object.keys(CATEGORY_LABEL) as Category[]).map((k) => (
            <option key={k} value={k}>
              {CATEGORY_LABEL[k]}
            </option>
          ))}
        </select>
      </div>
      <div className="composer-actions">
        <button className="btn sm" onClick={() => p.onDraft(null)}>
          キャンセル
        </button>
        <button className="btn primary sm" disabled={!draft.body.trim()} onClick={submit}>
          {draft.editingId ? '更新' : '追加'}
        </button>
      </div>
    </div>
  )
}

function Card(p: Props & { c: FeedbackComment; num: number; total: number }) {
  const { c } = p
  const on = p.activeId === c.id || p.hoverId === c.id
  const ref = useRef<HTMLDivElement>(null)
  const [confirmDel, setConfirmDel] = useState(false)
  useEffect(() => {
    if (p.activeId === c.id) ref.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
  }, [p.activeId, c.id])
  if (p.draft?.editingId === c.id) return null
  return (
    <div
      ref={ref}
      className={`card ${on ? 'on' : ''} ${c.resolved ? 'resolved' : ''}`}
      onClick={() => p.onPick(c)}
      onMouseEnter={() => p.onHover(c.id)}
      onMouseLeave={() => p.onHover(null)}
    >
      <div className="card-head">
        <span className="card-num">{p.num}</span>
        <TargetChip t={c.target} total={p.total} />
        <span className={`pri pr-${c.priority}`}>{PRIORITY_LABEL[c.priority]}</span>
        <span className="cat">{CATEGORY_LABEL[c.category]}</span>
      </div>
      <div className="card-body">{c.body}</div>
      <div className="card-foot">
        <span className="muted small">
          {c.author ? `${c.author} · ` : ''}
          {new Date(c.updatedAt).toLocaleString('ja-JP', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })}
        </span>
        <span className="card-actions" onClick={(e) => e.stopPropagation()}>
          <button onClick={() => p.onToggleResolved(c.id)}>{c.resolved ? '未対応に戻す' : '✓ 対応済み'}</button>
          <button onClick={() => p.onEdit(c)}>編集</button>
          {confirmDel ? (
            <>
              <button className="danger-text" onClick={() => p.onDelete(c.id)}>
                削除する
              </button>
              <button onClick={() => setConfirmDel(false)}>やめる</button>
            </>
          ) : (
            <button onClick={() => setConfirmDel(true)}>削除</button>
          )}
        </span>
      </div>
    </div>
  )
}

function TargetChip({ t, total }: { t: Target; total: number }) {
  return <span className={`tchip t-${t.type}`}>{targetLabel(t, total)}</span>
}

const clip = (s: string, n = 24) => {
  const one = s.replace(/\s+/g, ' ').trim()
  return one.length > n ? one.slice(0, n) + '…' : one
}
