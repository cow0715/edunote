export const ZIP_LIMIT = 32 * 1024 * 1024
export type MockKind = 'half_mock' | 'full_mock'
export function paperLabel(number: number, form: string, kind?: MockKind) {
  if (form === '풀 ' + number + '회' && kind !== 'half_mock') return form
  return (kind === 'full_mock' ? '풀 ' : '') + number + '회' + (form ? ' ' + form + '형' : '')
}
export type MockPreview = {
  kind?: MockKind
  title: string
  number: number
  form: string
  paper: string
  commentary: string
  fingerprint: string
  externalId: string | null
  warnings: string[]
  revision?: number
  answersMatched?: boolean
  units: number
  total: number | null
  items: {
    seat: number
    original: number
    answer: number
    points: number | null
    type: string
    stem: string
    passage: string
    choices: string[]
    unit: string
    explanation: string
    answerOnly?: boolean
    response?: string
    figures?: string[]
  }[]
}
export type SavedMock = {
  id: string
  course: string
  title: string
  paper_no: number
  form: string
  item_count: number
  fingerprint: string
}
