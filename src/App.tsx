import { useEffect, useState } from 'react'
import type { DeckMeta } from './types'
import { deleteDeck, listDecks, saveDeck, savePdfFile, uid } from './lib/storage'
import { Editor } from './components/Editor'

export default function App() {
  const [decks, setDecks] = useState<DeckMeta[]>([])
  const [openId, setOpenId] = useState<string | null>(() => readHash())
  const [dragOver, setDragOver] = useState(false)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<string | null>(null)
  const [pendingDelete, setPendingDelete] = useState<string | null>(null)

  const [loaded, setLoaded] = useState(false)
  const refresh = () =>
    listDecks().then((d) => {
      setDecks(d)
      setLoaded(true)
    })
  useEffect(() => {
    refresh()
  }, [openId])

  useEffect(() => {
    const want = openId ? `#d-${openId}` : ''
    if (location.hash !== want) {
      try {
        location.hash = want
      } catch {
        /* ignore */
      }
    }
  }, [openId])

  useEffect(() => {
    const onHash = () => setOpenId(readHash())
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  }, [])

  const addFiles = async (files: File[]) => {
    const ext = (f: File) => f.name.split('.').pop()?.toLowerCase()
    const pptx = files.find((f) => ext(f) === 'pptx')
    const pdf = files.find((f) => ext(f) === 'pdf')
    if (!pptx && !pdf) {
      setMessage(`「${files[0]?.name ?? ''}」は読み込めません。.pptx か .pdf のファイルを選んでください。`)
      return
    }
    await addFile(pptx ?? pdf!, pptx ? pdf : undefined)
  }

  const addFile = async (f: File, displayPdf?: File) => {
    const ext = f.name.split('.').pop()?.toLowerCase() as 'pptx' | 'pdf'
    setMessage(null)
    setBusy(true)
    const meta: DeckMeta = {
      id: uid(),
      name: f.name,
      fileType: ext,
      createdAt: Date.now(),
      updatedAt: Date.now(),
      slideCount: 0,
    }
    await saveDeck(meta, f)
    if (displayPdf) await savePdfFile(meta.id, displayPdf)
    setBusy(false)
    setOpenId(meta.id)
  }

  const trySample = async () => {
    setBusy(true)
    try {
      const res = await fetch('sample.pdf')
      if (!res.ok) throw new Error(String(res.status))
      await addFile(new File([await res.blob()], 'サンプル_新規事業提案.pdf', { type: 'application/pdf' }))
    } catch {
      setBusy(false)
      setMessage('サンプル資料を読み込めませんでした。')
    }
  }

  const meta = decks.find((d) => d.id === openId)
  if (openId && meta) return <Editor key={meta.id} meta={meta} onBack={() => setOpenId(null)} />
  if (openId && !loaded) return null // 読み込み中

  return (
    <div
      className={`home ${dragOver ? 'drag' : ''}`}
      onDragOver={(e) => {
        e.preventDefault()
        setDragOver(true)
      }}
      onDragLeave={() => setDragOver(false)}
      onDrop={(e) => {
        e.preventDefault()
        setDragOver(false)
        const fs = Array.from(e.dataTransfer.files)
        if (fs.length) addFiles(fs)
      }}
    >
      <header className="home-head">
        <span className="logo">SF</span>
        <h1>SlideFeedback</h1>
      </header>
      <section className="hero">
        <h2>AI が作ったスライドに、指で差すようにフィードバック</h2>
        <p>
          スライド全体・一部分・スライドとスライドの間・複数枚の範囲・資料全体にコメントを付けて、
          生成 AI にそのまま渡せる修正指示として書き出せます。
        </p>
        <label className={`drop ${busy ? 'busy' : ''}`}>
          <input
            type="file"
            accept=".pptx,.pdf,application/pdf,application/vnd.openxmlformats-officedocument.presentationml.presentation"
            multiple
            hidden
            onChange={(e) => {
              const fs = Array.from(e.target.files ?? [])
              e.target.value = ''
              if (fs.length) addFiles(fs)
            }}
          />
          <span className="drop-icon">⇪</span>
          <b>{busy ? '保存中…' : 'PPTX / PDF をドロップ'}</b>
          <span className="muted">またはクリックしてファイルを選択</span>
          <span className="drop-tip">PPTX と、PowerPoint で書き出した PDF を一緒に選ぶと、PowerPoint と同じ見た目で表示されます</span>
        </label>
        {message && <p className="home-msg">{message}</p>}
        <p className="home-sub">
          <button className="link-btn" onClick={trySample} disabled={busy}>
            サンプル資料で試す
          </button>
        </p>
        <p className="muted small">ファイルとコメントはこのブラウザの中だけに保存されます（サーバーには送信されません）。</p>
      </section>

      <section className="features">
        <Feature icon="▭" title="スライドに" text="ダブルクリックでスライド全体への指摘" />
        <Feature icon="⬚" title="一部分に" text="ドラッグで囲んだ箇所と、そこにある文字を記録" />
        <Feature icon="⇕" title="スライドの間に" text="「ここに 1 枚足して」を位置ごと伝える" />
        <Feature icon="☰" title="複数スライドに" text="Shift + クリックで範囲をまとめて指摘" />
        <Feature icon="◎" title="資料全体に" text="トーンや構成など全体への要望" />
      </section>

      {decks.length > 0 && (
        <section className="recent">
          <h3>最近の資料</h3>
          <ul>
            {decks.map((d) => (
              <li key={d.id}>
                <button className="recent-open" onClick={() => setOpenId(d.id)}>
                  <span className={`ftype ${d.fileType}`}>{d.fileType.toUpperCase()}</span>
                  <span className="recent-name">{d.name}</span>
                  <span className="muted small">
                    {d.slideCount ? `${d.slideCount} 枚 · ` : ''}
                    {new Date(d.updatedAt).toLocaleString('ja-JP', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })}
                  </span>
                </button>
                {pendingDelete === d.id ? (
                  <span className="confirm-inline">
                    <span className="small">コメントごと削除しますか？</span>
                    <button
                      className="btn sm danger"
                      onClick={async () => {
                        await deleteDeck(d.id)
                        setPendingDelete(null)
                        refresh()
                      }}
                    >
                      削除
                    </button>
                    <button className="btn sm" onClick={() => setPendingDelete(null)}>
                      やめる
                    </button>
                  </span>
                ) : (
                  <button className="icon-btn" title="削除" aria-label={`${d.name} を削除`} onClick={() => setPendingDelete(d.id)}>
                    ✕
                  </button>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  )
}

function readHash() {
  const m = location.hash.match(/^#d-([a-z0-9]+)$/)
  return m ? m[1] : null
}

function Feature({ icon, title, text }: { icon: string; title: string; text: string }) {
  return (
    <div className="feature">
      <span className="feature-icon">{icon}</span>
      <b>{title}</b>
      <span className="muted small">{text}</span>
    </div>
  )
}
