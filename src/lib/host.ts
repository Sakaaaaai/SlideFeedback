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

// ---------- 音声入力 ----------
export type VoiceState = 'idle' | 'starting' | 'listening' | 'finishing'
export interface Voice {
  start(): Promise<void>
  stop(): Promise<void>
  onPartial(h: (e: { text: string }) => void): () => void
  onFinal(h: (e: { text: string }) => void): () => void
  onState(h: (e: { state: VoiceState; reason?: string }) => void): () => void
}

let voice: Voice | null = null
let voiceReady = false
const voiceListeners = new Set<() => void>()

/** 起動時に一度だけ呼ぶ。start() はクリック中に同期的に呼ぶ必要があるので、先に用意しておく */
export function initVoice(tries = 0) {
  const c = (window as unknown as { claude?: ClaudeGlobal }).claude
  if (!c && inFrame && tries < 10) {
    setTimeout(() => initVoice(tries + 1), 200)
    return
  }
  const done = (v: Voice | null) => {
    voice = v
    voiceReady = true
    voiceListeners.forEach((f) => f())
  }
  if (c?.use) {
    ;(c.use('dictation') as Promise<Voice | null>).then((v) => done(v ?? (inFrame ? null : webSpeech())), () => done(null))
  } else done(inFrame ? null : webSpeech())
}
export const getVoice = () => voice
export const isVoiceReady = () => voiceReady
export function onVoiceReady(f: () => void) {
  voiceListeners.add(f)
  return () => {
    voiceListeners.delete(f)
  }
}

type SR = {
  lang: string
  continuous: boolean
  interimResults: boolean
  start(): void
  stop(): void
  onresult: ((e: { resultIndex: number; results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }> }) => void) | null
  onend: (() => void) | null
  onerror: ((e: { error: string }) => void) | null
  onstart: (() => void) | null
}

/** claude.ai の外（通常のブラウザ）では Web Speech API を使う */
function webSpeech(): Voice | null {
  const W = window as unknown as { SpeechRecognition?: new () => SR; webkitSpeechRecognition?: new () => SR }
  const Ctor = W.SpeechRecognition ?? W.webkitSpeechRecognition
  if (!Ctor) return null
  const partial = new Set<(e: { text: string }) => void>()
  const final = new Set<(e: { text: string }) => void>()
  const states = new Set<(e: { state: VoiceState; reason?: string }) => void>()
  const emit = (state: VoiceState, reason?: string) => states.forEach((h) => h({ state, reason }))
  let rec: SR | null = null
  let stopResolve: (() => void) | null = null
  let lastErr: string | undefined
  const sub = <T,>(set: Set<T>, h: T) => {
    set.add(h)
    return () => void set.delete(h)
  }
  return {
    start() {
      if (rec) return Promise.resolve()
      return new Promise((resolve, reject) => {
        const r = new Ctor()
        rec = r
        r.lang = navigator.language || 'ja-JP'
        r.continuous = true
        r.interimResults = true
        lastErr = undefined
        r.onstart = () => {
          emit('listening')
          resolve()
        }
        r.onresult = (e) => {
          let interim = ''
          for (let i = e.resultIndex; i < e.results.length; i++) {
            const res = e.results[i]
            if (res.isFinal) final.forEach((h) => h({ text: res[0].transcript }))
            else interim += res[0].transcript
          }
          partial.forEach((h) => h({ text: interim }))
        }
        r.onerror = (e) => {
          lastErr = e.error === 'not-allowed' || e.error === 'service-not-allowed' ? 'not_granted' : 'upstream_error'
          if (e.error === 'no-speech' || e.error === 'aborted') lastErr = undefined
          reject({ code: lastErr ?? 'stopped', message: e.error })
        }
        r.onend = () => {
          rec = null
          partial.forEach((h) => h({ text: '' }))
          emit('idle', lastErr ?? 'stopped')
          stopResolve?.()
          stopResolve = null
        }
        emit('starting')
        try {
          r.start()
        } catch (err) {
          rec = null
          emit('idle', 'upstream_error')
          reject({ code: 'upstream_error', message: String(err) })
        }
      })
    },
    stop() {
      if (!rec) return Promise.resolve()
      emit('finishing')
      return new Promise<void>((res) => {
        stopResolve = res
        rec!.stop()
      })
    },
    onPartial: (h) => sub(partial, h),
    onFinal: (h) => sub(final, h),
    onState: (h) => sub(states, h),
  }
}
