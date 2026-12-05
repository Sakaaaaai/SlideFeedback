import type { FeedbackComment, Rect, SlideInfo, Target, TextBlock } from '../types'

/** スライド番号の並びを「2〜4・7」のように表す（0-based を受け取る） */
export function slidesLabel(slides: number[]): string {
  const xs = [...new Set(slides)].sort((a, b) => a - b)
  const parts: string[] = []
  for (let i = 0; i < xs.length; ) {
    let j = i
    while (j + 1 < xs.length && xs[j + 1] === xs[j] + 1) j++
    parts.push(j - i >= 2 ? `${xs[i] + 1}〜${xs[j] + 1}` : j > i ? `${xs[i] + 1}・${xs[j] + 1}` : `${xs[i] + 1}`)
    i = j + 1
  }
  return parts.join('・')
}

/** よく使う指摘。数字キー 1〜4（入力中は Alt + 数字）で入れる */
export const PHRASES = ['文字が小さい', '画像や図を入れる', 'もっと詳しく', 'いらない']

export const addPhrase = (body: string, phrase: string) => (body && !body.endsWith('\n') ? `${body}\n${phrase}` : body + phrase)

/** 古い形式（region.rect / range.from-to / category）を今の形式にそろえる */
export function normalizeComment(raw: any): FeedbackComment {
  const { category: _c, priority: _p, ...c } = raw ?? {}
  const t = c.target ?? { type: 'deck' }
  if (t.type === 'region' && !Array.isArray(t.rects)) c.target = { type: 'region', slide: t.slide, rects: t.rect ? [t.rect] : [] }
  else if (t.type === 'range' && !Array.isArray(t.slides)) {
    const slides: number[] = []
    for (let i = t.from; i <= t.to; i++) slides.push(i)
    c.target = { type: 'range', slides }
  }
  return c as FeedbackComment
}

export function targetLabel(t: Target, total: number): string {
  switch (t.type) {
    case 'deck':
      return '資料全体'
    case 'slide':
      return `スライド ${t.slide + 1}`
    case 'region':
      return `スライド ${t.slide + 1} の一部${t.rects.length > 1 ? `（${t.rects.length} か所）` : ''}`
    case 'gap':
      if (t.after === 0) return '1 枚目の前'
      if (t.after >= total) return `最後（${total} 枚目）の後`
      return `${t.after} と ${t.after + 1} の間`
    case 'range':
      return `スライド ${slidesLabel(t.slides)}`
  }
}

/** 資料内での並び順キー（同じ位置なら 全体→間→スライド→部分→範囲 の順） */
export function orderKey(t: Target): number {
  switch (t.type) {
    case 'deck':
      return -1
    case 'gap':
      return t.after * 10 - 5
    case 'slide':
      return t.slide * 10 + 1
    case 'region':
      return t.slide * 10 + 2 + (t.rects[0]?.y ?? 0) * 0.5 + (t.rects[0]?.x ?? 0) * 0.01
    case 'range':
      return (t.slides[0] ?? 0) * 10 + 3
  }
}

export const sortComments = (cs: FeedbackComment[]) =>
  [...cs].sort((a, b) => orderKey(a.target) - orderKey(b.target) || a.createdAt - b.createdAt)

/** このスライドを見ているときに関係するコメントか */
export function relatesToSlide(t: Target, i: number): boolean {
  switch (t.type) {
    case 'deck':
      return false
    case 'slide':
    case 'region':
      return t.slide === i
    case 'gap':
      return t.after === i || t.after === i + 1
    case 'range':
      return t.slides.includes(i)
  }
}

function overlapRatio(a: Rect, b: Rect) {
  const x = Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x))
  const y = Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y))
  return (x * y) / Math.max(1e-6, Math.min(a.w * a.h, b.w * b.h))
}

/** 範囲に含まれる（重なる）スライド要素 */
export function elementsInRect(slide: SlideInfo | undefined, r: Rect): TextBlock[] {
  if (!slide) return []
  return slide.texts
    .filter((t) => t.rect && overlapRatio(t.rect, r) > 0.3)
    .sort((a, b) => overlapRatio(b.rect!, r) - overlapRatio(a.rect!, r))
    .slice(0, 5)
}

/** 複数の囲みに含まれる要素（重複なし） */
export function elementsInRects(slide: SlideInfo | undefined, rs: Rect[]): TextBlock[] {
  const out: TextBlock[] = []
  for (const r of rs) for (const e of elementsInRect(slide, r)) if (!out.includes(e)) out.push(e)
  return out.slice(0, 8)
}

const pct = (v: number) => `${Math.round(v * 100)}%`

export function describeRect(r: Rect) {
  const cx = r.x + r.w / 2, cy = r.y + r.h / 2
  const v = cy < 0.34 ? '上' : cy > 0.66 ? '下' : '中央'
  const h = cx < 0.34 ? '左' : cx > 0.66 ? '右' : '中央'
  const where = v === '中央' && h === '中央' ? '中央' : v === '中央' ? `${h}側` : h === '中央' ? `${v}部` : `${h}${v}`
  return `${where}（左 ${pct(r.x)}, 上 ${pct(r.y)}, 幅 ${pct(r.w)}, 高さ ${pct(r.h)}）`
}

const clip = (s: string, n = 60) => {
  const one = s.replace(/\s+/g, ' ').trim()
  return one.length > n ? one.slice(0, n) + '…' : one
}

export interface ExportOptions {
  includePrompt: boolean
  includeSlideText: boolean
  includeResolved: boolean
}

export const AI_PROMPT = `以下は、あなたが作成したスライド資料に対するレビューコメントです。
各コメントの「対象」に従って該当箇所を修正し、修正後のスライド資料を作り直してください。

- 「X と Y の間」へのコメントは、その位置へのスライド追加・つなぎの改善などの指示です。
- 「スライド A・B・C」「スライド A〜B」へのコメントは、挙げたスライドすべてに共通して適用してください。
- 「一部」へのコメントは、記載の位置（スライド左上を原点とした割合）と対象要素の箇所への指示です。複数の箇所が挙がっている場合は、そのすべてに共通して適用してください。
- 指示のない箇所は、内容・デザインを維持してください。
- 最後に、各コメントへの対応内容を一覧で報告してください。`

function line(c: FeedbackComment, slides: SlideInfo[], n: number) {
  const tags = c.resolved ? '[対応済み] ' : ''
  const out: string[] = []
  const t = c.target
  const sub: string[] = []
  let head = ''
  const els = (r: Rect) => {
    const es = elementsInRect(slides[(t as { slide: number }).slide], r)
    return es.length ? ` / 対象要素: ${es.map((e) => (e.text ? `「${clip(e.text, 40)}」` : e.name)).join('、')}` : ''
  }
  if (t.type === 'region') {
    if (t.rects.length === 1) head = `部分 ${describeRect(t.rects[0])}${els(t.rects[0])}`
    else {
      head = `部分（${t.rects.length} か所に共通）`
      t.rects.forEach((r, i) => sub.push(`   - 箇所 ${i + 1}: ${describeRect(r)}${els(r)}`))
    }
  } else if (t.type === 'slide') head = 'スライド全体'
  const body = c.body.trim().split('\n')
  if (!head) {
    // 見出しのいらない対象は本文を番号の行から書く
    out.push(`${n}. ${tags}${body.shift() ?? ''}`)
  } else {
    out.push(`${n}. ${tags}${head}`)
    out.push(...sub)
  }
  for (const b of body) out.push(`   ${b}`)
  return out.join('\n')
}

export function toMarkdown(deckName: string, slides: SlideInfo[], comments: FeedbackComment[], opt: ExportOptions) {
  const total = slides.length
  const list = sortComments(comments.filter((c) => opt.includeResolved || !c.resolved))
  const out: string[] = []
  if (opt.includePrompt) out.push(AI_PROMPT, '', '---', '')
  out.push(`# レビューコメント: ${deckName}`, '')
  out.push(`- スライド枚数: ${total}`)
  out.push(`- コメント数: ${list.length}`, '')

  // グループ化（見出し単位）
  const groups = new Map<string, { title: string; items: FeedbackComment[]; slide?: number }>()
  for (const c of list) {
    const t = c.target
    let key: string, title: string, slide: number | undefined
    if (t.type === 'deck') {
      key = 'deck'
      title = '資料全体'
    } else if (t.type === 'gap') {
      key = `gap${t.after}`
      title = `【スライドの間】${targetLabel(t, total)}`
    } else if (t.type === 'range') {
      key = `range${t.slides.join(',')}`
      title = `【複数スライド】スライド ${slidesLabel(t.slides)}`
    } else {
      key = `s${t.slide}`
      slide = t.slide
      const s = slides[t.slide]
      title = `スライド ${t.slide + 1}${s?.title ? `「${clip(s.title, 40)}」` : ''}`
    }
    if (!groups.has(key)) groups.set(key, { title, items: [], slide })
    groups.get(key)!.items.push(c)
  }
  let n = 1
  for (const g of groups.values()) {
    out.push(`## ${g.title}`, '')
    const first = g.items[0].target
    if (opt.includeSlideText) {
      if (g.slide != null) out.push(...slideContext(slides[g.slide]))
      else if (first.type === 'gap') {
        const prev = slides[first.after - 1], next = slides[first.after]
        if (prev) out.push(`> 直前: スライド ${prev.index + 1}「${clip(prev.title || '（無題）', 40)}」`)
        if (next) out.push(`> 直後: スライド ${next.index + 1}「${clip(next.title || '（無題）', 40)}」`)
        out.push('')
      } else if (first.type === 'range') {
        for (const i of first.slides)
          out.push(`> スライド ${i + 1}「${clip(slides[i]?.title || '（無題）', 40)}」`)
        out.push('')
      }
    }
    for (const c of g.items) out.push(line(c, slides, n++))
    out.push('')
  }
  if (!list.length) out.push('（コメントはありません）')
  return out.join('\n')
}

function slideContext(s: SlideInfo | undefined) {
  if (!s) return []
  const txt = s.texts.filter((t) => t.text).map((t) => clip(t.text, 120))
  if (!txt.length) return []
  return ['<details><summary>現在のスライド本文</summary>', '', ...txt.map((t) => `- ${t}`), '', '</details>', '']
}

export function toJSON(deckName: string, slides: SlideInfo[], comments: FeedbackComment[]) {
  return JSON.stringify(
    {
      format: 'slidefeedback/v1',
      note: 'target 内のスライド番号は 0 始まり。人が読む表記は targetLabel を参照',
      deck: deckName,
      slideCount: slides.length,
      exportedAt: new Date().toISOString(),
      slides: slides.map((s) => ({ number: s.index + 1, title: s.title })),
      comments: sortComments(comments).map((c) => ({
        ...c,
        targetLabel: targetLabel(c.target, slides.length),
        ...(c.target.type === 'region'
          ? { elements: elementsInRects(slides[c.target.slide], c.target.rects).map((e) => ({ name: e.name, text: e.text })) }
          : {}),
      })),
    },
    null,
    2,
  )
}
