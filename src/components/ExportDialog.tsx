import { useEffect, useMemo, useRef, useState } from 'react'
import type { FeedbackComment, LoadedDeck } from '../types'
import { normalizeComment, toJSON, toMarkdown, type ExportOptions } from '../lib/feedback'
import { canSaveFiles, saveFile } from '../lib/host'

interface Props {
  name: string
  deck: LoadedDeck
  comments: FeedbackComment[]
  onClose: () => void
  onImport: (cs: FeedbackComment[]) => void
}

export function ExportDialog(p: Props) {
  const [opt, setOpt] = useState<ExportOptions>({ includePrompt: true, includeSlideText: true, includeResolved: false })
  const [copied, setCopied] = useState<string | null>(null)
  const [note, setNote] = useState<string | null>(null)
  const [saveOk, setSaveOk] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)
  const taRef = useRef<HTMLTextAreaElement>(null)
  useEffect(() => {
    canSaveFiles().then(setSaveOk)
  }, [])
  const md = useMemo(() => toMarkdown(p.name, p.deck.slides, p.comments, opt), [p, opt])
  const base = p.name.replace(/\.pdf$/i, '')

  const json = () => toJSON(p.name, p.deck.slides, p.comments)

  const copy = (text: string, label: string) => {
    const done = () => {
      setCopied(label)
      setTimeout(() => setCopied(null), 1800)
    }
    const fallback = () => {
      const ta = taRef.current
      if (!ta) return
      if (ta.value !== text) ta.value = text
      ta.focus()
      ta.select()
      setNote('自動でコピーできませんでした。選択された内容を ⌘C / Ctrl+C でコピーしてください。')
    }
    try {
      navigator.clipboard.writeText(text).then(done, fallback)
    } catch {
      fallback()
    }
  }

  const save = async (filename: string, text: string, type: string) => {
    const err = await saveFile(filename, text, type)
    if (err) setNote(err)
  }

  const importJson = async (f: File) => {
    try {
      const data = JSON.parse(await f.text())
      const cs: FeedbackComment[] = (data.comments ?? []).map(({ targetLabel: _l, elements: _e, ...c }: any) => normalizeComment(c))
      if (!cs.every((c) => c.id && c.target && typeof c.body === 'string')) throw new Error('形式が違います')
      p.onImport(cs)
      setNote(`${cs.length} 件のコメントを読み込みました（同じコメントは新しい内容で上書き）。`)
    } catch (e) {
      setNote(`「${f.name}」を読み込めませんでした（${(e as Error).message}）。SlideFeedback で書き出した JSON を選んでください。`)
    }
  }

  const check = (k: keyof ExportOptions, label: string) => (
    <label className="check">
      <input type="checkbox" checked={opt[k]} onChange={(e) => setOpt({ ...opt, [k]: e.target.checked })} />
      {label}
    </label>
  )

  return (
    <div className="modal-bg" onClick={p.onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <h2>AI へのフィードバックを書き出す</h2>
          <button className="icon-btn" onClick={p.onClose} aria-label="閉じる">
            ✕
          </button>
        </div>
        <p className="muted">
          コピーしてそのまま生成 AI（Claude など）に貼り付けると、指摘箇所ごとに修正してもらえる形式です。
        </p>
        <div className="checks">
          {check('includePrompt', 'AI への指示文を先頭に付ける')}
          {check('includeSlideText', '該当スライドの本文を添える')}
          {check('includeResolved', '対応済みも含める')}
        </div>
        <textarea ref={taRef} id="md-preview" className="md-preview" readOnly value={md} />
        {note && <p className="note">{note}</p>}
        <div className="modal-actions">
          <div className="left">
            <button className="btn sm" onClick={() => fileRef.current?.click()}>
              JSON を読み込む（他の人のレビューを統合）
            </button>
            <input
              ref={fileRef}
              type="file"
              accept=".json,application/json"
              hidden
              onChange={(e) => {
                if (e.target.files?.[0]) importJson(e.target.files[0])
                e.target.value = ''
              }}
            />
          </div>
          {saveOk ? (
            <>
              <button className="btn sm" onClick={() => save(`${base}_feedback.json`, json(), 'application/json')}>
                JSON を保存
              </button>
              <button className="btn sm" onClick={() => save(`${base}_feedback.md`, md, 'text/markdown')}>
                .md を保存
              </button>
            </>
          ) : (
            <button className="btn sm" onClick={() => copy(json(), 'json')}>
              {copied === 'json' ? 'コピーしました' : 'JSON をコピー'}
            </button>
          )}
          <button className="btn primary" onClick={() => copy(md, 'md')}>
            {copied === 'md' ? 'コピーしました' : 'クリップボードにコピー'}
          </button>
        </div>
      </div>
    </div>
  )
}
