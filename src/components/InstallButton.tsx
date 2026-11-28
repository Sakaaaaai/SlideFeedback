import { useEffect, useState } from 'react'
import { getInstallState, onDesktopChange, requestInstall } from '../lib/host'

/** Claude デスクトップアプリで開いているときだけ出る「アプリとしてインストール」ボタン */
export function InstallButton() {
  const [state, setState] = useState(getInstallState)
  const [note, setNote] = useState<string | null>(null)
  useEffect(() => onDesktopChange(() => setState(getInstallState())), [])
  if (state !== 'available') return null
  return (
    <span className="install">
      <button
        className="install-btn"
        onClick={() => {
          setNote(null)
          requestInstall().then((r) => {
            if (r === 'installed') setNote('インストールしました。Dock / スタートメニューから開けます')
            else if (r === 'failed') setNote('インストールできませんでした。もう一度お試しください')
          })
        }}
      >
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M12 3v12M7 10l5 5 5-5M4 19h16" />
        </svg>
        アプリとしてインストール
      </button>
      {note && <span className="install-note">{note}</span>}
    </span>
  )
}
