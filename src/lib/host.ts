// claude.ai アーティファクト内で動くときの機能（無い環境では null）
type DownloadsNS = { save: (a: { filename: string; data: Blob | string }) => Promise<unknown> }
type ClaudeGlobal = { use: (name: string) => Promise<unknown> }

const inFrame = (() => {
  try {
    return window.top !== window
  } catch {
    return true
  }
})()

let downloadsP: Promise<DownloadsNS | null> | null = null
function downloadsNS() {
  const c = (window as unknown as { claude?: ClaudeGlobal }).claude
  if (!downloadsP) downloadsP = c?.use ? (c.use('downloads') as Promise<DownloadsNS | null>).catch(() => null) : Promise.resolve(null)
  return downloadsP
}

/** ファイル保存が使えるか（アーティファクトでは downloads 機能、通常のブラウザでは <a download>） */
export async function canSaveFiles() {
  if (await downloadsNS()) return true
  return !inFrame
}

export async function saveFile(filename: string, text: string, type: string): Promise<string | null> {
  const d = await downloadsNS()
  if (d) {
    try {
      await d.save({ filename, data: new Blob([text], { type }) })
      return null
    } catch (e) {
      const code = (e as { code?: string }).code
      if (code === 'declined') return null
      return '保存できませんでした。内容をコピーして使ってください。'
    }
  }
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([text], { type }))
  a.download = filename
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 1000)
  return null
}
