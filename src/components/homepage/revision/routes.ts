export const routes = {
  greeting: '/greeting',
  method: '/method',
  curriculum: '/curriculum',
  books: '/books',
  care: '/learning-care',
  reviews: '/reviews',
  consult: '/consult',
  academies: '/academies',
} as const

export const legacySections: Partial<Record<string, string>> = {
  '#teacher': routes.greeting,
  '#method': routes.method,
  '#plan': routes.curriculum,
  '#books': routes.books,
  '#care': routes.care,
  '#reviews': routes.reviews,
  '#contact': routes.consult,
  '#schedule': routes.academies+'#schedule',
}

export const boards = {
  notices: {path:'/notices', title:'공지사항'},
  replay: {path:'/replay', title:'복습 영상'},
  resources: {path:'/resources', title:'자료실'},
  questions: {path:'/qna', title:'Q&A'},
} as const
export type BoardKind = keyof typeof boards
export const boardEntries = Object.entries(boards) as [BoardKind, (typeof boards)[BoardKind]][]
export function boardKind(value:string|null): BoardKind|null {
  return boardEntries.find(([key, board])=>key===value || board.path===value)?.[0] ?? null
}

export const regions = ['마포', '목동', '성북']
export const weekdays = ' 월화수목금토일'
export const openingTimes = [
  [0, 2, '18:00–21:30', '12월 29일'],
  [0, 7, '14:00–17:30', '12월 27일'],
  [1, 5, '18:30–22:00', '1월 1일'],
  [1, 7, '18:30–22:00', '12월 27일'],
  [2, 6, '18:00–21:30', '12월 26일'],
] as const
