import * as pdfjs from 'pdfjs-dist'
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url'
import type { LoadedDeck, Rect, SlideInfo, SlideRender, TextBlock } from '../types'

pdfjs.GlobalWorkerOptions.workerSrc = workerUrl

type TextItem = { str: string; transform: number[]; width: number; height: number }

export async function loadPdf(buf: ArrayBuffer, onProgress?: (done: number, total: number) => void): Promise<LoadedDeck> {
  const doc = await pdfjs.getDocument({ data: new Uint8Array(buf.slice(0)) }).promise
  const slides: SlideInfo[] = []
  const renders: SlideRender[] = []
  let aspect = 16 / 9
  for (let p = 1; p <= doc.numPages; p++) {
    const page = await doc.getPage(p)
    const base = page.getViewport({ scale: 1 })
    if (p === 1) aspect = base.width / base.height
    const scale = 1600 / base.width
    const vp = page.getViewport({ scale })
    const canvas = document.createElement('canvas')
    canvas.width = Math.round(vp.width)
    canvas.height = Math.round(vp.height)
    await page.render({ canvas, viewport: vp }).promise
    const blob: Blob = await new Promise((res) => canvas.toBlob((b) => res(b!), 'image/jpeg', 0.9))
    renders.push({ kind: 'image', src: URL.createObjectURL(blob) })

    const tc = await page.getTextContent()
    const lines = new Map<number, { y: number; h: number; parts: { x: number; s: string; w: number }[] }>()
    for (const it of tc.items as TextItem[]) {
      if (!it.str?.trim()) continue
      const [x, y] = base.convertToViewportPoint(it.transform[4], it.transform[5]) as [number, number]
      const h = Math.abs(it.transform[3]) || it.height
      const key = Math.round(y / 3)
      const line = lines.get(key) ?? { y, h, parts: [] as { x: number; s: string; w: number }[] }
      line.h = Math.max(line.h, h)
      line.parts.push({ x, s: cleanText(it.str), w: it.width })
      lines.set(key, line)
    }
    // 同じ行でも大きく離れた文字（段組み・グラフの目盛りなど）は別の塊にする
    const blocks: (TextBlock & { h: number })[] = []
    for (const l of [...lines.values()].sort((a, b) => a.y - b.y)) {
      l.parts.sort((a, b) => a.x - b.x)
      let seg: typeof l.parts = []
      const flush = () => {
        if (!seg.length) return
        const x0 = seg[0].x
        const x1 = Math.max(...seg.map((q) => q.x + q.w))
        let text = ''
        seg.forEach((q, k) => {
          const prev = seg[k - 1]
          if (prev && q.x - (prev.x + prev.w) > l.h * 0.3) text += ' '
          text += q.s
        })
        blocks.push({
          name: `テキスト${blocks.length + 1}`,
          text: text.trim(),
          rect: { x: x0 / base.width, y: (l.y - l.h) / base.height, w: (x1 - x0) / base.width, h: l.h / base.height },
          h: l.h,
        })
        seg = []
      }
      for (const q of l.parts) {
        const prev = seg[seg.length - 1]
        if (prev && q.x - (prev.x + prev.w) > l.h * 2) flush()
        seg.push(q)
      }
      flush()
    }
    // タイトル: 上部 35% にある最も大きい文字。無ければ全体で最も大きい文字
    const bySize = (a: { h: number; rect: Rect | null }, b: { h: number; rect: Rect | null }) =>
      b.h - a.h || (a.rect?.y ?? 0) - (b.rect?.y ?? 0)
    const top = blocks.filter((b) => b.rect && b.rect.y < 0.35).sort(bySize)[0]
    const title = top ?? [...blocks].sort(bySize)[0]
    if (title) title.isTitle = true
    const texts: TextBlock[] = blocks.map(({ h: _h, ...b }) => b)
    slides.push({ index: p - 1, title: title?.text.slice(0, 80) ?? '', texts })
    onProgress?.(p, doc.numPages)
  }
  return { aspect, slides, renders }
}

// PDF によく出る「部首」の文字（NFKC では直らないもの）を通常の漢字に戻す
const RADICALS: Record<string, string> = {
  '⻑': '長', '⻄': '西', '⻘': '青', '⻝': '食', '⻤': '鬼', '⻩': '黄', '⻣': '骨', '⻭': '歯', '⻯': '竜', '⻲': '亀',
  '⻆': '角', '⻌': '辶', '⻏': '阝', '⻖': '阝', '⺟': '母', '⺠': '民', '⻁': '虎', '⻔': '门', '⻨': '麦', '⻫': '斉',
}
function cleanText(s: string) {
  return s.normalize('NFKC').replace(/[\u2E80-\u2EFF]/g, (c) => RADICALS[c] ?? c)
}
