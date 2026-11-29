import * as idb from 'idb-keyval'
import type { DeckMeta, FeedbackComment } from '../types'
import { normalizeComment } from './feedback'

// IndexedDB が使えない環境（プライベートウィンドウ等）ではメモリに保持する
const mem = new Map<string, unknown>()
let idbOk = true
async function get<T>(key: string): Promise<T | undefined> {
  if (idbOk) {
    try {
      return await idb.get<T>(key)
    } catch {
      idbOk = false
    }
  }
  return mem.get(key) as T | undefined
}
async function set(key: string, value: unknown) {
  mem.set(key, value)
  if (!idbOk) return
  try {
    await idb.set(key, value)
  } catch {
    idbOk = false
  }
}
async function del(key: string) {
  mem.delete(key)
  if (!idbOk) return
  try {
    await idb.del(key)
  } catch {
    idbOk = false
  }
}
export const isPersistent = () => idbOk

const INDEX_KEY = 'decks'

export async function listDecks(): Promise<DeckMeta[]> {
  const list = (await get<DeckMeta[]>(INDEX_KEY)) ?? []
  // 以前の版で読み込んだ PPTX は表示しない
  return list.filter((d) => d.fileType === 'pdf').sort((a, b) => b.updatedAt - a.updatedAt)
}

export async function saveDeck(meta: DeckMeta, file: Blob) {
  await set(`file:${meta.id}`, file)
  await upsertMeta(meta)
}

async function upsertMeta(meta: DeckMeta) {
  const list = (await get<DeckMeta[]>(INDEX_KEY)) ?? []
  const i = list.findIndex((d) => d.id === meta.id)
  if (i >= 0) list[i] = meta
  else list.push(meta)
  await set(INDEX_KEY, list)
}

export async function touchDeck(id: string, patch: Partial<DeckMeta> = {}) {
  const list = (await get<DeckMeta[]>(INDEX_KEY)) ?? []
  const m = list.find((d) => d.id === id)
  if (!m) return
  await upsertMeta({ ...m, ...patch, updatedAt: Date.now() })
}

export const loadFile = (id: string) => get<Blob>(`file:${id}`)

export async function loadComments(id: string): Promise<FeedbackComment[]> {
  return ((await get<FeedbackComment[]>(`comments:${id}`)) ?? []).map(normalizeComment)
}

export async function saveComments(id: string, comments: FeedbackComment[]) {
  await set(`comments:${id}`, comments)
}

export async function deleteDeck(id: string) {
  const list = (await get<DeckMeta[]>(INDEX_KEY)) ?? []
  await set(INDEX_KEY, list.filter((d) => d.id !== id))
  await del(`file:${id}`)
  await del(`comments:${id}`)
}

export const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4)
