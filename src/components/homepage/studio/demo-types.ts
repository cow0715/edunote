import type { Item } from './catalog'
import type { Document, Images, Snapshot } from './model'

export type DemoQuestion = {
  id: string
  category: string
  title: string
  body: string
  photo: string | null
  photo_expires_at: string | null
  requested_public: boolean
  published: boolean
  answer: string | null
  created_at: string
}

export type DemoControls = {
  questions: DemoQuestion[]
  changeQuestions(next: DemoQuestion[]): Promise<void>
  posted?: Item[]
  save(snapshot: Snapshot, images: Images, publish: boolean, postId?: string): Promise<string>
  upload(name: string, file: File): Promise<void>
  history: { published_at: string; body: Document }[]
  reset(): Promise<void>
  download(file: string, title: string): Promise<void>
}

export function demoAnswers(rows: DemoQuestion[]) {
  return rows.flatMap(({ id, category, title, body, requested_public, published, answer }) =>
    requested_public && published && answer?.trim() ? [{ id, category, title, body, answer }] : [])
}
