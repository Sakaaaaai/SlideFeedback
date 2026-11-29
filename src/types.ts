export type Rect = { x: number; y: number; w: number; h: number } // 0..1 normalized

export type Target =
  | { type: 'deck' }
  | { type: 'slide'; slide: number }
  | { type: 'region'; slide: number; rects: Rect[] } // 1 か所以上（共通のコメント）
  | { type: 'gap'; after: number } // after=0 → 1枚目の前, after=n → n枚目と n+1 枚目の間
  | { type: 'range'; slides: number[] } // 0-based、昇順。飛び飛びでもよい

export interface FeedbackComment {
  id: string
  target: Target
  body: string
  resolved: boolean
  author?: string
  createdAt: number
  updatedAt: number
}

export interface TextBlock {
  name: string
  text: string
  rect: Rect | null
  isTitle?: boolean
}

export interface SlideInfo {
  index: number
  title: string
  texts: TextBlock[]
  notes?: string
}

export type SlideRender = { kind: 'image'; src: string }

export interface LoadedDeck {
  aspect: number // width / height
  slides: SlideInfo[]
  renders: SlideRender[]
}

export interface DeckMeta {
  id: string
  name: string
  fileType: 'pdf'
  createdAt: number
  updatedAt: number
  slideCount: number
}
