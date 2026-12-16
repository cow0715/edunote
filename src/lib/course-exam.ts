import { getEnglishAbsoluteGrade } from './mock-exam'
import { classifyCourseItem, type CourseClassification, type CourseTag } from './course-taxonomy'

export type CourseItem = { answer: number; points: number } & CourseClassification

// Link the original key to the teacher's configuration. Names and categories are resolved at read time.
export function courseItemTag(item: CourseItem, tags: readonly CourseTag[], size: number, index: number) {
  const {tagId} = classifyCourseItem(item, tags, size === 45 ? index + 1 : undefined)
  return tags.some(tag => tag.id === tagId) ? tagId : undefined
}

export function parseCourseItems(data: FormData, tags: readonly CourseTag[] = []): CourseItem[] {
  const size = Number(data.get('size'))
  if (size !== 12 && size !== 45) throw new Error('하프 또는 풀을 선택해 주세요.')
  const items = Array.from({ length: size }, (_, i) => {
    const answer = Number(data.get('answer' + i))
    const points = Number(data.get('points' + i))
    const tagId = data.get('tagId' + i)
    const tag = tags.find(t => t.id === tagId)
    if ((tags.length || tagId !== null) && !tag) {
      throw new Error((i + 1) + '번의 문제 유형을 다시 선택해 주세요.')
    }
    const type = tag?.name ?? String(data.get('type' + i) ?? '').trim()
    if (!Number.isInteger(answer) || answer < 1 || answer > 5 || ![2, 3].includes(points) || !type || (!tag && type.length > 40)) {
      throw new Error((i + 1) + '번의 정답·배점·유형을 확인해 주세요.')
    }
    return { answer, points, type, ...(tag && {tagId: tag.id}) }
  })
  if (size === 45 && items.reduce((sum, i) => sum + i.points, 0) !== 100) throw new Error('풀 모의고사의 배점 합계는 100점이어야 합니다.')
  return items
}

export function validCourseAnswers(answers: unknown, size: number): answers is number[] {
  return Array.isArray(answers) && answers.length === size && answers.every(v => Number.isInteger(v) && v >= 0 && v <= 5)
}

export function gradeCourseAttempt(items: CourseItem[], answers: number[]) {
  if (!validCourseAnswers(answers, items.length)) throw new Error('답안 형식을 확인해 주세요.')
  const wrong = items.flatMap((q, i) => answers[i] === q.answer ? [] : [{
    number: i + 1, type: q.type, selected: answers[i], answer: q.answer,
    ...(q.tagId && {tagId: q.tagId}), ...(q.categoryId && {categoryId: q.categoryId}),
    ...(q.categoryName && {categoryName: q.categoryName}), ...(q.typeCode && {typeCode: q.typeCode}),
  }])
  const total = items.reduce((sum, q) => sum + q.points, 0)
  const score = items.reduce((sum, q, i) => sum + (answers[i] === q.answer ? q.points : 0), 0)
  return { score, total, correct: items.length - wrong.length, wrong, grade: items.length === 45 ? getEnglishAbsoluteGrade(score) : null }
}
