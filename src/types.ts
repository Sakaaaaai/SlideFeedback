export type Rect = { x: number; y: number; w: number; h: number } // 0..1 normalized

export type Target =
  | { type: 'deck' }
  | { type: 'slide'; slide: number }
  | { type: 'region'; slide: number; rect: Rect }
  | { type: 'gap'; after: number } // after=0 → 1枚目の前, after=n → n枚目と n+1 枚目の間
  | { type: 'range'; from: number; to: number } // 0-based inclusive

export type Category = 'content' | 'structure' | 'design' | 'wording' | 'data' | 'other'
export type Priority = 'must' | 'should' | 'could'

export interface FeedbackComment {
  id: string
  target: Target
  body: string
  category: Category
  priority: Priority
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
  hidden?: boolean // PowerPoint の非表示スライド（PDF には出力されない）
}

export type SlideRender =
  | { kind: 'image'; src: string }
  | { kind: 'dom'; el: HTMLElement; width: number; height: number }

export interface LoadedDeck {
  aspect: number // width / height
  slides: SlideInfo[]
  renders: SlideRender[]
}

export interface DeckMeta {
  id: string
  name: string
  fileType: 'pptx' | 'pdf'
  hasPdf?: boolean // PPTX に表示用の PDF を添えているか
  createdAt: number
  updatedAt: number
  slideCount: number
}

export const CATEGORY_LABEL: Record<Category, string> = {
  content: '内容',
  structure: '構成',
  design: 'デザイン',
  wording: '表現・誤字',
  data: 'データ・図表',
  other: 'その他',
}

export const PRIORITY_LABEL: Record<Priority, string> = {
  must: '必須',
  should: '推奨',
  could: '任意',
}
