import * as pdfjs from 'pdfjs-dist'
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url'
import type { LoadedDeck, SlideInfo, SlideRender, TextBlock } from '../types'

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
      line.parts.push({ x, s: it.str.normalize('NFKC'), w: it.width })
      lines.set(key, line)
    }
    const texts: TextBlock[] = [...lines.values()]
      .sort((a, b) => a.y - b.y)
      .map((l, i) => {
        l.parts.sort((a, b) => a.x - b.x)
        const x0 = l.parts[0].x
        const x1 = Math.max(...l.parts.map((q) => q.x + q.w))
        return {
          name: `テキスト${i + 1}`,
          text: l.parts.map((q) => q.s).join(''),
          rect: { x: x0 / base.width, y: (l.y - l.h) / base.height, w: (x1 - x0) / base.width, h: l.h / base.height },
          _h: l.h,
        } as TextBlock & { _h: number }
      })
    const biggest = [...texts].sort((a, b) => (b as any)._h - (a as any)._h)[0]
    texts.forEach((t) => delete (t as any)._h)
    slides.push({ index: p - 1, title: biggest?.text.slice(0, 80) ?? '', texts })
    onProgress?.(p, doc.numPages)
  }
  return { aspect, slides, renders }
}
