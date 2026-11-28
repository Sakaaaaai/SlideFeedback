import JSZip from 'jszip'
import { init } from 'pptx-preview'
import type { LoadedDeck, Rect, SlideInfo, SlideRender, TextBlock } from '../types'

// ---------- XML helpers (namespace-agnostic) ----------
const kids = (el: Element | null | undefined, name: string) =>
  el ? Array.from(el.children).filter((c) => c.localName === name) : []
const kid = (el: Element | null | undefined, name: string) => kids(el, name)[0] ?? null
const path = (el: Element | null | undefined, ...names: string[]) => {
  let cur: Element | null = el ?? null
  for (const n of names) cur = kid(cur, n)
  return cur
}
const descAll = (el: Element, name: string) =>
  Array.from(el.getElementsByTagName('*')).filter((c) => c.localName === name)
const num = (v: string | null) => (v == null ? 0 : Number(v))
const parseXml = (s: string) => new DOMParser().parseFromString(s, 'application/xml')

function resolvePath(base: string, target: string) {
  if (target.startsWith('/')) return target.slice(1)
  const parts = base.split('/').slice(0, -1)
  for (const seg of target.split('/')) {
    if (seg === '..') parts.pop()
    else if (seg !== '.') parts.push(seg)
  }
  return parts.join('/')
}

async function readRels(zip: JSZip, partPath: string) {
  const dir = partPath.split('/').slice(0, -1).join('/')
  const file = partPath.split('/').pop()
  const relPath = `${dir}/_rels/${file}.rels`
  const xml = await zip.file(relPath)?.async('string')
  const map = new Map<string, { type: string; target: string }>()
  if (!xml) return map
  for (const r of descAll(parseXml(xml).documentElement, 'Relationship')) {
    map.set(r.getAttribute('Id')!, {
      type: r.getAttribute('Type') ?? '',
      target: resolvePath(partPath, r.getAttribute('Target') ?? ''),
    })
  }
  return map
}

type Box = { x: number; y: number; w: number; h: number } // EMU
type Ph = { type: string; idx: string }

function getXfrm(spPr: Element | null): Box | null {
  const xfrm = kid(spPr, 'xfrm')
  const off = kid(xfrm, 'off')
  const ext = kid(xfrm, 'ext')
  if (!off || !ext) return null
  return {
    x: num(off.getAttribute('x')),
    y: num(off.getAttribute('y')),
    w: num(ext.getAttribute('cx')),
    h: num(ext.getAttribute('cy')),
  }
}

function getPh(shape: Element): Ph | null {
  const nv = Array.from(shape.children).find((c) => c.localName.startsWith('nv'))
  const ph = path(nv, 'nvPr', 'ph')
  if (!ph) return null
  return { type: ph.getAttribute('type') ?? 'body', idx: ph.getAttribute('idx') ?? '' }
}

function placeholderBoxes(doc: Document | null) {
  const out: { ph: Ph; box: Box }[] = []
  if (!doc) return out
  for (const sp of descAll(doc.documentElement, 'sp')) {
    const ph = getPh(sp)
    const box = getXfrm(kid(sp, 'spPr'))
    if (ph && box) out.push({ ph, box })
  }
  return out
}

function matchPh(list: { ph: Ph; box: Box }[], ph: Ph) {
  const norm = (t: string) => (t === 'ctrTitle' ? 'title' : t)
  return (
    (ph.idx && list.find((p) => p.ph.idx === ph.idx)?.box) ||
    list.find((p) => norm(p.ph.type) === norm(ph.type))?.box ||
    null
  )
}

const paragraphsText = (el: Element) =>
  descAll(el, 'p')
    .map((p) => descAll(p, 't').map((t) => t.textContent ?? '').join(''))
    .filter((s) => s.trim())
    .join('\n')

type Mapper = (b: Box) => Box

function walkShapes(
  container: Element,
  map: Mapper,
  lookup: (ph: Ph) => Box | null,
  out: { name: string; text: string; box: Box | null; isTitle: boolean; kind: string }[],
) {
  for (const el of Array.from(container.children)) {
    const ln = el.localName
    if (ln === 'grpSp') {
      const x = kid(kid(el, 'grpSpPr'), 'xfrm')
      const off = kid(x, 'off'), ext = kid(x, 'ext'), chOff = kid(x, 'chOff'), chExt = kid(x, 'chExt')
      let inner = map
      if (off && ext && chOff && chExt) {
        const o = { x: num(off.getAttribute('x')), y: num(off.getAttribute('y')) }
        const e = { w: num(ext.getAttribute('cx')), h: num(ext.getAttribute('cy')) }
        const co = { x: num(chOff.getAttribute('x')), y: num(chOff.getAttribute('y')) }
        const ce = { w: num(chExt.getAttribute('cx')) || 1, h: num(chExt.getAttribute('cy')) || 1 }
        const sx = e.w / ce.w, sy = e.h / ce.h
        inner = (b) => map({ x: o.x + (b.x - co.x) * sx, y: o.y + (b.y - co.y) * sy, w: b.w * sx, h: b.h * sy })
      }
      walkShapes(el, inner, lookup, out)
      continue
    }
    if (!['sp', 'pic', 'graphicFrame', 'cxnSp'].includes(ln)) continue
    const nv = Array.from(el.children).find((c) => c.localName.startsWith('nv'))
    const cNvPr = kid(nv, 'cNvPr')
    const name = cNvPr?.getAttribute('name') ?? ln
    const ph = getPh(el)
    let box = ln === 'graphicFrame' ? getXfrm(el) : getXfrm(kid(el, 'spPr'))
    if (!box && ph) box = lookup(ph)
    let text = ''
    if (ln === 'sp') text = paragraphsText(kid(el, 'txBody') ?? el)
    else if (ln === 'graphicFrame') text = paragraphsText(el) // tables
    else if (ln === 'pic') text = cNvPr?.getAttribute('descr') ?? ''
    const kind = ln === 'pic' ? '画像' : ln === 'graphicFrame' ? (descAll(el, 'tbl').length ? '表' : 'グラフ等') : ''
    const isTitle = !!ph && (ph.type === 'title' || ph.type === 'ctrTitle')
    out.push({ name, text, box: box ? map(box) : null, isTitle, kind })
  }
}

export async function parsePptx(buf: ArrayBuffer): Promise<{ aspect: number; slides: SlideInfo[] }> {
  const zip = await JSZip.loadAsync(buf)
  const presPath = 'ppt/presentation.xml'
  const pres = parseXml((await zip.file(presPath)?.async('string')) ?? '')
  const sz = descAll(pres.documentElement, 'sldSz')[0]
  const W = num(sz?.getAttribute('cx') ?? '12192000') || 12192000
  const H = num(sz?.getAttribute('cy') ?? '6858000') || 6858000
  const presRels = await readRels(zip, presPath)
  const ids = descAll(pres.documentElement, 'sldId').map(
    (s) => s.getAttribute('r:id') ?? s.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'id') ?? '',
  )
  const docCache = new Map<string, Document | null>()
  const loadDoc = async (p: string) => {
    if (!docCache.has(p)) {
      const s = await zip.file(p)?.async('string')
      docCache.set(p, s ? parseXml(s) : null)
    }
    return docCache.get(p)!
  }

  const slides: SlideInfo[] = []
  for (let i = 0; i < ids.length; i++) {
    const slidePath = presRels.get(ids[i])?.target
    if (!slidePath) continue
    const doc = await loadDoc(slidePath)
    if (!doc) continue
    const rels = await readRels(zip, slidePath)
    const layoutPath = [...rels.values()].find((r) => r.type.endsWith('/slideLayout'))?.target
    const notesPath = [...rels.values()].find((r) => r.type.endsWith('/notesSlide'))?.target
    const layout = layoutPath ? await loadDoc(layoutPath) : null
    let master: Document | null = null
    if (layoutPath) {
      const lrels = await readRels(zip, layoutPath)
      const mp = [...lrels.values()].find((r) => r.type.endsWith('/slideMaster'))?.target
      if (mp) master = await loadDoc(mp)
    }
    const lph = placeholderBoxes(layout)
    const mph = placeholderBoxes(master)
    const lookup = (ph: Ph) => matchPh(lph, ph) ?? matchPh(mph, ph)

    const raw: Parameters<typeof walkShapes>[3] = []
    const spTree = descAll(doc.documentElement, 'spTree')[0]
    if (spTree) walkShapes(spTree, (b) => b, lookup, raw)

    const texts: TextBlock[] = raw
      .filter((r) => r.text.trim() || r.kind)
      .map((r) => ({
        name: r.kind && !r.text ? `${r.kind}（${r.name}）` : r.name,
        text: r.text,
        isTitle: r.isTitle,
        rect: r.box ? ({ x: r.box.x / W, y: r.box.y / H, w: r.box.w / W, h: r.box.h / H } as Rect) : null,
      }))
    const titleBlock = texts.find((t) => t.isTitle && t.text) ?? texts.find((t) => t.text)
    let notes: string | undefined
    if (notesPath) {
      const nd = await loadDoc(notesPath)
      if (nd) {
        const body = descAll(nd.documentElement, 'sp').filter((sp) => getPh(sp)?.type === 'body')
        notes = body.map((b) => paragraphsText(b)).join('\n').trim() || undefined
      }
    }
    const hidden = doc.documentElement.getAttribute('show') === '0'
    slides.push({ index: slides.length, title: (titleBlock?.text ?? '').split('\n')[0].slice(0, 80), texts, notes, hidden })
  }
  return { aspect: W / H, slides }
}

export const RENDER_WIDTH = 960

export async function renderPptx(buf: ArrayBuffer, aspect: number, host: HTMLElement): Promise<SlideRender[]> {
  host.innerHTML = ''
  const height = Math.round(RENDER_WIDTH / aspect)
  const previewer = init(host, { width: RENDER_WIDTH, height, mode: 'list' })
  await previewer.preview(buf.slice(0))
  const wrappers = Array.from(host.querySelectorAll<HTMLElement>('.pptx-preview-slide-wrapper'))
  return wrappers.map((el) => {
    el.style.margin = '0'
    return { kind: 'dom', el, width: RENDER_WIDTH, height: el.offsetHeight || height }
  })
}

export async function loadPptx(buf: ArrayBuffer, host: HTMLElement): Promise<LoadedDeck> {
  const { aspect, slides } = await parsePptx(buf)
  let renders: SlideRender[] = []
  try {
    renders = await renderPptx(buf, aspect, host)
  } catch (e) {
    console.error('pptx render failed', e)
  }
  // 描画数と解析数がずれた場合は解析側に合わせる
  const n = Math.max(slides.length, renders.length)
  while (slides.length < n) slides.push({ index: slides.length, title: '', texts: [] })
  return { aspect, slides, renders }
}

/** 見た目は PowerPoint から書き出した PDF、本文・要素位置は PPTX から取る */
export async function loadPptxWithPdf(
  pptxBuf: ArrayBuffer,
  pdf: LoadedDeck,
): Promise<{ deck: LoadedDeck; warning: string | null }> {
  const { slides: all } = await parsePptx(pptxBuf)
  const visible = all.filter((s) => !s.hidden)
  const n = pdf.renders.length
  let warning: string | null = null
  if (visible.length !== n)
    warning = `PPTX（表示スライド ${visible.length} 枚）と PDF（${n} ページ）の枚数が合いません。同じ資料から書き出した PDF か確認してください。`
  const slides: SlideInfo[] = Array.from({ length: n }, (_, i) => {
    const s = visible[i] ?? pdf.slides[i]
    return { ...s, index: i, hidden: undefined }
  })
  return { deck: { aspect: pdf.aspect, slides, renders: pdf.renders }, warning }
}
