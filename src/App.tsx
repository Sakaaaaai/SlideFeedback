import { useEffect, useState } from 'react'
import type { DeckMeta } from './types'
import { deleteDeck, listDecks, saveDeck, uid } from './lib/storage'
import { Editor } from './components/Editor'

export default function App() {
  const [decks, setDecks] = useState<DeckMeta[]>([])
  const [openId, setOpenId] = useState<string | null>(() => new URLSearchParams(location.search).get('deck'))
  const [dragOver, setDragOver] = useState(false)
  const [busy, setBusy] = useState(false)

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
    const url = new URL(location.href)
    if (openId) url.searchParams.set('deck', openId)
    else url.searchParams.delete('deck')
    history.replaceState(null, '', url)
  }, [openId])

  const addFile = async (f: File) => {
    const ext = f.name.split('.').pop()?.toLowerCase()
    if (ext !== 'pptx' && ext !== 'pdf') {
      alert('.pptx または .pdf ファイルを選んでください')
      return
    }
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
    setBusy(false)
    setOpenId(meta.id)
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
        const f = e.dataTransfer.files[0]
        if (f) addFile(f)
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
            hidden
            onChange={(e) => e.target.files?.[0] && addFile(e.target.files[0])}
          />
          <span className="drop-icon">⇪</span>
          <b>{busy ? '保存中…' : 'PPTX / PDF をドロップ'}</b>
          <span className="muted">またはクリックしてファイルを選択</span>
        </label>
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
                <button
                  className="icon-btn"
                  title="削除"
                  onClick={async () => {
                    if (confirm(`「${d.name}」とそのコメントを削除しますか？`)) {
                      await deleteDeck(d.id)
                      refresh()
                    }
                  }}
                >
                  ✕
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  )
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
