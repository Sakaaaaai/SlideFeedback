import { useCallback, useEffect, useMemo, useState } from 'react'
import type { DeckMeta, FeedbackComment, LoadedDeck, Rect, Target } from '../types'
import { loadComments, loadFile, saveComments, touchDeck, uid } from '../lib/storage'
import { loadPdf } from '../lib/pdf'
import { PHRASES, addPhrase, sortComments } from '../lib/feedback'
import { Thumbnails } from './Thumbnails'
import { Stage } from './Stage'
import { CommentPane, type Draft } from './CommentPane'
import { ExportDialog } from './ExportDialog'
import { InstallButton } from './InstallButton'
import { setDockBadge } from '../lib/host'

interface Props {
  meta: DeckMeta
  onBack: () => void
}

export function Editor({ meta, onBack }: Props) {
  const [deck, setDeck] = useState<LoadedDeck | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [progress, setProgress] = useState('')
  const [comments, setComments] = useState<FeedbackComment[]>([])
  const [loadedComments, setLoadedComments] = useState(false)
  const [current, setCurrent] = useState(0)
  const [selection, setSelection] = useState<number[] | null>(null) // 選んだスライド（飛び飛び可）
  const [draft, setDraft] = useState<Draft | null>(null)
  const [activeId, setActiveId] = useState<string | null>(null)
  const [hoverId, setHoverId] = useState<string | null>(null)
  const [showMarks, setShowMarks] = useState(true)
  const [exportOpen, setExportOpen] = useState(false)
  const [toast, setToast] = useState<string | null>(null)
  const flash = (msg: string) => {
    setToast(msg)
    setTimeout(() => setToast(null), 2400)
  }

  // ---- load ----
  useEffect(() => {
    let cancelled = false
    ;(async () => {
      try {
        const [file, cs] = await Promise.all([loadFile(meta.id), loadComments(meta.id)])
        if (cancelled) return
        setComments(cs)
        setLoadedComments(true)
        if (!file) throw new Error('ファイルが見つかりません')
        const buf = await file.arrayBuffer()
        setProgress('読み込み中…')
        const d = await loadPdf(buf, (a, b) => !cancelled && setProgress(`ページを描画中… ${a} / ${b}`))
        if (cancelled) return
        setDeck(d)
        if (d.slides.length !== meta.slideCount) touchDeck(meta.id, { slideCount: d.slides.length })
      } catch (e) {
        console.error(e)
        if (!cancelled) setError((e as Error).message)
      }
    })()
    return () => {
      cancelled = true
    }
  }, [meta.id, meta.slideCount])

  // ---- persist ----
  useEffect(() => {
    if (!loadedComments) return
    const t = setTimeout(() => {
      saveComments(meta.id, comments)
      touchDeck(meta.id)
    }, 300)
    return () => clearTimeout(t)
  }, [comments, loadedComments, meta.id])

  const sorted = useMemo(() => sortComments(comments), [comments])
  const n = deck?.slides.length ?? 0

  const go = useCallback(
    (i: number) => {
      if (!n) return
      const k = Math.max(0, Math.min(n - 1, i))
      setCurrent(k)
      setSelection(null)
    },
    [n],
  )

  const newDraft = useCallback(
    (target: Target) => {
      setActiveId(null)
      setDraft({ target, body: '', key: uid() })
    },
    [],
  )

  const submit = (d: Draft) => {
    const now = Date.now()
    if (d.editingId) {
      setComments((cs) =>
        cs.map((c) =>
          c.id === d.editingId ? { ...c, target: d.target, body: d.body.trim(), updatedAt: now } : c,
        ),
      )
      setActiveId(d.editingId)
    } else {
      const c: FeedbackComment = {
        id: uid(),
        target: d.target,
        body: d.body.trim(),
        resolved: false,
        createdAt: now,
        updatedAt: now,
      }
      setComments((cs) => [...cs, c])
      setActiveId(c.id)
    }
    setDraft(null)
    setSelection(null)
  }

  const pick = (c: FeedbackComment) => {
    setActiveId(c.id)
    const t = c.target
    if (t.type === 'slide' || t.type === 'region') go(t.slide)
    else if (t.type === 'range') {
      setCurrent(t.slides[0] ?? 0)
      setSelection(t.slides)
    } else if (t.type === 'gap') setCurrent(Math.max(0, Math.min(n - 1, t.after - (t.after >= n ? 1 : 0))))
  }

  /** Shift + クリック: そのスライドを選択に足す／外す（間は埋めない） */
  const toggleSelect = (i: number, addOnly = false) => {
    const base = selection ?? [current]
    const removing = base.includes(i) && !addOnly
    const next = (removing ? base.filter((x) => x !== i) : base.includes(i) ? base : [...base, i]).sort((a, b) => a - b)
    setSelection(next.length ? next : null)
    // 外したスライドに表示が残ると選ばれて見えるので、残っている選択へ移る
    if (!removing) setCurrent(i)
    else if (next.length && !next.includes(current)) setCurrent(next.reduce((a, b) => (Math.abs(b - i) < Math.abs(a - i) ? b : a)))
  }
  const onSelectThumb = (i: number, shift: boolean) => (shift ? toggleSelect(i) : go(i))
  const multi = !!selection && selection.length > 1

  const rangeComment = () => {
    if (!selection?.length) return
    newDraft(selection.length === 1 ? { type: 'slide', slide: selection[0] } : { type: 'range', slides: selection })
  }

  /** 囲み終わったとき。Shift を押していれば今の下書きに箇所を足す */
  const onRegion = (rect: Rect, shift: boolean) => {
    const t = draft?.target
    if (shift && draft && t?.type === 'region' && t.slide === current) {
      setDraft({ ...draft, target: { ...t, rects: [...t.rects, rect] } })
    } else newDraft({ type: 'region', slide: current, rects: [rect] })
  }

  // ---- keyboard ----
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement).tagName
      if (tag === 'TEXTAREA' || tag === 'INPUT' || tag === 'SELECT' || exportOpen) return
      if (e.metaKey || e.ctrlKey || e.altKey) return
      const k = e.key
      if (k === 'ArrowDown' || k === 'ArrowRight' || k === 'PageDown') {
        e.preventDefault()
        if (e.shiftKey) toggleSelect(Math.min(n - 1, current + 1), true)
        else go(current + 1)
      } else if (k === 'ArrowUp' || k === 'ArrowLeft' || k === 'PageUp') {
        e.preventDefault()
        if (e.shiftKey) toggleSelect(Math.max(0, current - 1), true)
        else go(current - 1)
      } else if (k === 'Home') go(0)
      else if (k === 'End') go(n - 1)
      else if (k === 'c' || k === 'C') {
        e.preventDefault()
        if (multi) rangeComment()
        else newDraft({ type: 'slide', slide: current })
      } else if (k === 'g' || k === 'G') {
        e.preventDefault()
        newDraft({ type: 'gap', after: current + 1 })
      } else if (k === 'a' || k === 'A') {
        e.preventDefault()
        newDraft({ type: 'deck' })
      } else if (k >= '1' && k <= String(PHRASES.length)) {
        e.preventDefault()
        const ph = PHRASES[Number(k) - 1]
        if (draft) setDraft({ ...draft, body: addPhrase(draft.body, ph) })
        else setDraft({ target: multi && selection ? { type: 'range', slides: selection } : { type: 'slide', slide: current }, body: ph, key: uid() })
      } else if (k === 'Escape') {
        setDraft(null)
        setSelection(null)
        setActiveId(null)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  const open = comments.filter((c) => !c.resolved).length
  useEffect(() => {
    setDockBadge(open ? String(open) : '')
    return () => setDockBadge('')
  }, [open])
  const draftRects = draft?.target.type === 'region' && draft.target.slide === current ? draft.target.rects : []
  const activeGap = draft?.target.type === 'gap' ? draft.target.after : null

  return (
    <div className="app">
      <header className="titlebar">
        <button className="brand" onClick={onBack} title="ホームへ">
          <span className="logo">SF</span>
          SlideFeedback
        </button>
        <div className="doc-name" title={meta.name}>
          {meta.name}
        </div>
        <div className="titlebar-right">
          <InstallButton />
        </div>
      </header>

      <div className="ribbon">
        <div className="rgroup">
          <div className="rbtns">
            <RBtn icon="▭" label="スライドに" sub="C / ダブルクリック" onClick={() => newDraft({ type: 'slide', slide: current })} disabled={!deck} />
            <RBtn icon="⬚" label="一部分に" sub="ドラッグ（Shift で複数）" onClick={() => flash('スライド上をドラッグして囲んでください。Shift を押しながら囲むと、1 つのコメントに複数の箇所を指定できます')} disabled={!deck} />
            <RBtn icon="⇕" label="次との間に" sub="G" onClick={() => newDraft({ type: 'gap', after: current + 1 })} disabled={!deck} />
            <RBtn
              icon="☰"
              label="複数スライドに"
              sub="Shift + クリック"
              onClick={() =>
                multi ? rangeComment() : flash('サムネイルを Shift + クリックして、コメントしたいスライドを選んでください（飛び飛びでも選べます）')
              }
              disabled={!deck}
            />
            <RBtn icon="◎" label="資料全体に" sub="A" onClick={() => newDraft({ type: 'deck' })} disabled={!deck} />
          </div>
          <div className="rgroup-label">コメントを追加</div>
        </div>
        <div className="rgroup">
          <div className="rbtns">
            <RBtn icon={showMarks ? '◉' : '○'} label="注釈を表示" sub={showMarks ? 'オン' : 'オフ'} onClick={() => setShowMarks(!showMarks)} />
          </div>
          <div className="rgroup-label">表示</div>
        </div>
        <div className="rgroup grow">
          <div className="rbtns">
            <button className="btn primary export-btn" onClick={() => setExportOpen(true)} disabled={!deck}>
              AI 向けに書き出す
              <span className="export-count">{open}</span>
            </button>
          </div>
          <div className="rgroup-label">書き出し</div>
        </div>
      </div>

      <main className="workspace">
        {error ? (
          <div className="center-msg">
            <p>読み込みに失敗しました: {error}</p>
            <button className="btn" onClick={onBack}>
              戻る
            </button>
          </div>
        ) : !deck ? (
          <div className="center-msg">
            <div className="spinner" />
            <p>{progress || '準備中…'}</p>
          </div>
        ) : (
          <>
            <Thumbnails
              deck={deck}
              comments={comments}
              current={current}
              selection={selection}
              activeGap={activeGap}
              onSelect={onSelectThumb}
              onGap={(a) => {
                if (current !== a && current !== a - 1) setCurrent(Math.min(a, n - 1))
                newDraft({ type: 'gap', after: a })
              }}
              onRangeComment={rangeComment}
              onClearSelection={() => setSelection(null)}
            />
            <Stage
              deck={deck}
              current={current}
              comments={sorted}
              draftRects={draftRects}
              activeId={activeId}
              hoverId={hoverId}
              showMarks={showMarks}
              onRegion={onRegion}
              onPickComment={(id) => setActiveId(id)}
              onSlideComment={() => newDraft({ type: 'slide', slide: current })}
              onHover={setHoverId}
            />
            <CommentPane
              deck={deck}
              sorted={sorted}
              current={current}
              draft={draft}
              activeId={activeId}
              hoverId={hoverId}
              onDraft={setDraft}
              onSubmit={submit}
              onEdit={(c) => {
                if (c.target.type === 'region') go(c.target.slide)
                setDraft({ target: c.target, body: c.body, editingId: c.id, key: c.id })
              }}
              onDelete={(id) => setComments((cs) => cs.filter((c) => c.id !== id))}
              onToggleResolved={(id) =>
                setComments((cs) => cs.map((c) => (c.id === id ? { ...c, resolved: !c.resolved, updatedAt: Date.now() } : c)))
              }
              onPick={pick}
              onHover={setHoverId}
              onNew={newDraft}
            />
          </>
        )}
      </main>

      <footer className="statusbar">
        <span>{deck ? `スライド ${current + 1} / ${n}` : ''}</span>
        <span>
          コメント {comments.length} 件（未対応 {open}）
        </span>
        <span className="grow" />
        <span className="muted">←→ 移動 · 1〜4 定型の指摘 · Ctrl+ホイール ズーム · C コメント · G 間 · A 全体 · Esc 取消</span>
      </footer>

      {toast && <div className="toast">{toast}</div>}
      {exportOpen && deck && (
        <ExportDialog
          name={meta.name}
          deck={deck}
          comments={comments}
          onClose={() => setExportOpen(false)}
          onImport={(incoming) =>
            setComments((cs) => {
              const m = new Map(cs.map((c) => [c.id, c]))
              for (const c of incoming) m.set(c.id, c)
              return [...m.values()]
            })
          }
        />
      )}
    </div>
  )
}

function RBtn(p: { icon: string; label: string; sub?: string; onClick: () => void; disabled?: boolean }) {
  return (
    <button className="rbtn" onClick={p.onClick} disabled={p.disabled} title={p.sub}>
      <span className="rbtn-icon">{p.icon}</span>
      <span className="rbtn-label">{p.label}</span>
      {p.sub && <span className="rbtn-sub">{p.sub}</span>}
    </button>
  )
}
