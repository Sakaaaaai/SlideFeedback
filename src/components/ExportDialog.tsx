import { useMemo, useRef, useState } from 'react'
import type { FeedbackComment, LoadedDeck } from '../types'
import { toJSON, toMarkdown, type ExportOptions } from '../lib/feedback'

interface Props {
  name: string
  deck: LoadedDeck
  comments: FeedbackComment[]
  onClose: () => void
  onImport: (cs: FeedbackComment[]) => void
}

function download(name: string, text: string, type: string) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([text], { type }))
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 1000)
}

export function ExportDialog(p: Props) {
  const [opt, setOpt] = useState<ExportOptions>({ includePrompt: true, includeSlideText: true, includeResolved: false })
  const [copied, setCopied] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)
  const md = useMemo(() => toMarkdown(p.name, p.deck.slides, p.comments, opt), [p, opt])
  const base = p.name.replace(/\.(pptx|pdf)$/i, '')

  const copy = async () => {
    await navigator.clipboard.writeText(md)
    setCopied(true)
    setTimeout(() => setCopied(false), 1800)
  }

  const importJson = async (f: File) => {
    try {
      const data = JSON.parse(await f.text())
      const cs: FeedbackComment[] = (data.comments ?? []).map(({ targetLabel: _l, elements: _e, ...c }: any) => c)
      if (!cs.every((c) => c.id && c.target && typeof c.body === 'string')) throw new Error('形式が違います')
      p.onImport(cs)
      alert(`${cs.length} 件のコメントを読み込みました（同じ ID のものは上書き）`)
    } catch (e) {
      alert(`読み込めませんでした: ${(e as Error).message}`)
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
        <textarea className="md-preview" readOnly value={md} />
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
              onChange={(e) => e.target.files?.[0] && importJson(e.target.files[0])}
            />
          </div>
          <button className="btn sm" onClick={() => download(`${base}_feedback.json`, toJSON(p.name, p.deck.slides, p.comments), 'application/json')}>
            JSON
          </button>
          <button className="btn sm" onClick={() => download(`${base}_feedback.md`, md, 'text/markdown')}>
            .md を保存
          </button>
          <button className="btn primary" onClick={copy}>
            {copied ? 'コピーしました' : 'クリップボードにコピー'}
          </button>
        </div>
      </div>
    </div>
  )
}
