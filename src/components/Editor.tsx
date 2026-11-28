import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { DeckMeta, FeedbackComment, LoadedDeck, Rect, Target } from '../types'
import { loadComments, loadFile, loadPdfFile, saveComments, savePdfFile, touchDeck, uid } from '../lib/storage'
import { loadPptx, loadPptxWithPdf } from '../lib/pptx'
import { loadPdf } from '../lib/pdf'
import { sortComments } from '../lib/feedback'
import { Thumbnails } from './Thumbnails'
import { Stage } from './Stage'
import { CommentPane, type Draft } from './CommentPane'
import { ExportDialog } from './ExportDialog'

interface Props {
  meta: DeckMeta
  onBack: () => void
}

export function Editor({ meta, onBack }: Props) {
  const hostRef = useRef<HTMLDivElement>(null)
  const [deck, setDeck] = useState<LoadedDeck | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [progress, setProgress] = useState('')
  const [comments, setComments] = useState<FeedbackComment[]>([])
  const [loadedComments, setLoadedComments] = useState(false)
  const [current, setCurrent] = useState(0)
  const [selection, setSelection] = useState<{ from: number; to: number } | null>(null)
  const [anchor, setAnchor] = useState(0)
  const [draft, setDraft] = useState<Draft | null>(null)
  const [activeId, setActiveId] = useState<string | null>(null)
  const [hoverId, setHoverId] = useState<string | null>(null)
  const [showMarks, setShowMarks] = useState(true)
  const [exportOpen, setExportOpen] = useState(false)
  const [toast, setToast] = useState<string | null>(null)
  const [reloadKey, setReloadKey] = useState(0)
  const [pdfMode, setPdfMode] = useState(false)
  const [warning, setWarning] = useState<string | null>(null)
  const pdfInputRef = useRef<HTMLInputElement>(null)
  const flash = (msg: string) => {
    setToast(msg)
    setTimeout(() => setToast(null), 2400)
  }

  // ---- load ----
  useEffect(() => {
    let cancelled = false
    ;(async () => {
      try {
        const [file, cs, pdfFile] = await Promise.all([loadFile(meta.id), loadComments(meta.id), loadPdfFile(meta.id)])
        if (cancelled) return
        setComments(cs)
        setLoadedComments(true)
        if (!file) throw new Error('ファイルが見つかりません')
        const buf = await file.arrayBuffer()
        setProgress('読み込み中…')
        const onProg = (a: number, b: number) => !cancelled && setProgress(`ページを描画中… ${a} / ${b}`)
        let d: LoadedDeck
        let warn: string | null = null
        if (meta.fileType === 'pdf') d = await loadPdf(buf, onProg)
        else if (pdfFile) {
          const r = await loadPptxWithPdf(buf, await loadPdf(await pdfFile.arrayBuffer(), onProg))
          d = r.deck
          warn = r.warning
        } else d = await loadPptx(buf, hostRef.current!)
        if (cancelled) return
        setPdfMode(meta.fileType === 'pptx' && !!pdfFile)
        setWarning(warn)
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
  }, [meta.id, meta.fileType, meta.slideCount, reloadKey])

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
      setAnchor(k)
    },
    [n],
  )

  const newDraft = useCallback(
    (target: Target) => {
      setActiveId(null)
      setDraft((d) => ({
        target,
        body: '',
        category: target.type === 'gap' || target.type === 'range' ? 'structure' : target.type === 'region' ? 'design' : 'content',
        priority: d?.priority && !d.editingId ? d.priority : 'should',
      }))
    },
    [],
  )

  const submit = (d: Draft) => {
    const now = Date.now()
    if (d.editingId) {
      setComments((cs) =>
        cs.map((c) =>
          c.id === d.editingId ? { ...c, body: d.body.trim(), category: d.category, priority: d.priority, updatedAt: now } : c,
        ),
      )
      setActiveId(d.editingId)
    } else {
      const c: FeedbackComment = {
        id: uid(),
        target: d.target,
        body: d.body.trim(),
        category: d.category,
        priority: d.priority,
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
      setCurrent(t.from)
      setSelection({ from: t.from, to: t.to })
    } else if (t.type === 'gap') setCurrent(Math.max(0, Math.min(n - 1, t.after - (t.after >= n ? 1 : 0))))
  }

  const onSelectThumb = (i: number, shift: boolean) => {
    if (shift) {
      setSelection({ from: Math.min(anchor, i), to: Math.max(anchor, i) })
      setCurrent(i)
    } else go(i)
  }

  const rangeComment = () => {
    if (selection) newDraft(selection.from === selection.to ? { type: 'slide', slide: selection.from } : { type: 'range', ...selection })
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
        if (e.shiftKey) {
          const to = Math.min(n - 1, current + 1)
          setSelection({ from: Math.min(anchor, to), to: Math.max(anchor, to) })
          setCurrent(to)
        } else go(current + 1)
      } else if (k === 'ArrowUp' || k === 'ArrowLeft' || k === 'PageUp') {
        e.preventDefault()
        if (e.shiftKey) {
          const to = Math.max(0, current - 1)
          setSelection({ from: Math.min(anchor, to), to: Math.max(anchor, to) })
          setCurrent(to)
        } else go(current - 1)
      } else if (k === 'Home') go(0)
      else if (k === 'End') go(n - 1)
      else if (k === 'c' || k === 'C') {
        e.preventDefault()
        if (selection && selection.to > selection.from) rangeComment()
        else newDraft({ type: 'slide', slide: current })
      } else if (k === 'g' || k === 'G') {
        e.preventDefault()
        newDraft({ type: 'gap', after: current + 1 })
      } else if (k === 'a' || k === 'A') {
        e.preventDefault()
        newDraft({ type: 'deck' })
      } else if (k === 'Escape') {
        setDraft(null)
        setSelection(null)
        setActiveId(null)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  const addPdf = async (f: File) => {
    if (!/\.pdf$/i.test(f.name) && f.type !== 'application/pdf') {
      flash('PDF ファイルを選んでください')
      return
    }
    await savePdfFile(meta.id, f)
    setDeck(null)
    setProgress('PDF を読み込み中…')
    setReloadKey((k) => k + 1)
  }

  const open = comments.filter((c) => !c.resolved).length
  const draftRect = draft?.target.type === 'region' && draft.target.slide === current ? draft.target.rect : null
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
        </div>
      </header>

      <div className="ribbon">
        <div className="rgroup">
          <div className="rbtns">
            <RBtn icon="▭" label="スライドに" sub="C / ダブルクリック" onClick={() => newDraft({ type: 'slide', slide: current })} disabled={!deck} />
            <RBtn icon="⬚" label="一部分に" sub="スライド上をドラッグ" onClick={() => flash('スライド上をドラッグして、コメントしたい範囲を囲んでください')} disabled={!deck} />
            <RBtn icon="⇕" label="次との間に" sub="G" onClick={() => newDraft({ type: 'gap', after: current + 1 })} disabled={!deck} />
            <RBtn
              icon="☰"
              label="複数スライドに"
              sub="Shift + クリック"
              onClick={() =>
                selection && selection.to > selection.from
                  ? rangeComment()
                  : newDraft({ type: 'range', from: current, to: Math.min(n - 1, current + 1) })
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
            {meta.fileType === 'pptx' && (
              <RBtn
                icon="▣"
                label={pdfMode ? 'PDF を差し替え' : 'PDF で正確に表示'}
                sub={pdfMode ? 'PDF で表示中' : 'PowerPoint の見た目'}
                onClick={() => pdfInputRef.current?.click()}
              />
            )}
            <input
              ref={pdfInputRef}
              type="file"
              accept=".pdf,application/pdf"
              hidden
              onChange={(e) => {
                const f = e.target.files?.[0]
                e.target.value = ''
                if (f) addPdf(f)
              }}
            />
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

      {deck && meta.fileType === 'pptx' && !pdfMode && (
        <div className="infobar">
          <span>
            ブラウザでの再現表示のため、PowerPoint と見た目が違うことがあります。PowerPoint で「PDF として保存」したファイルを追加すると、そのままの見た目で表示できます。
          </span>
          <button className="btn sm primary" onClick={() => pdfInputRef.current?.click()}>
            PDF を追加
          </button>
        </div>
      )}
      {warning && (
        <div className="infobar warn">
          <span>{warning}</span>
          <button className="btn sm" onClick={() => setWarning(null)}>
            閉じる
          </button>
        </div>
      )}
      <main className="workspace">
        <div ref={hostRef} className="render-host" aria-hidden />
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
              draftRect={draftRect}
              activeId={activeId}
              hoverId={hoverId}
              showMarks={showMarks}
              onRegion={(rect: Rect) => newDraft({ type: 'region', slide: current, rect })}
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
              onEdit={(c) => setDraft({ target: c.target, body: c.body, category: c.category, priority: c.priority, editingId: c.id })}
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
        <span className="muted">←→ 移動 · C コメント · G 間 · A 全体 · Esc 取消</span>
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
