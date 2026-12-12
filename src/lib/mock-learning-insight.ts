export type MockLearningRecord = {
  exam_id: string
  exam_date: string | null
  exam_year: number
  exam_month: number
  school_grade: number | null
  raw_score: number | null
  grade: number | null
  question_number: number
  question_type: string
  section: string
  points: number
  earned_points: number
  is_correct: boolean
  is_void: boolean
  all_correct: boolean
}

export type MockLearningSample = { sample: string; records: MockLearningRecord[] }

/** Observed missed points select a practice candidate; they are not a score forecast. */
export function buildMockLearningInsight(records: MockLearningRecord[]) {
  const exams = [...new Map(records.map(record => [record.exam_id, record])).values()]
    .sort((a, b) => (a.exam_date ?? '').localeCompare(b.exam_date ?? '') || a.exam_year - b.exam_year || a.exam_month - b.exam_month || a.exam_id.localeCompare(b.exam_id))
  const latest = exams.at(-1) ?? null
  const latestRecords = records.filter(record => record.exam_id === latest?.exam_id)
  const groups = new Map<string, { name: string; total: number; wrong: number; lostPoints: number; numbers: number[]; appearances: number }>()
  for (const record of latestRecords) {
    if (record.section !== 'reading' || record.is_void || record.all_correct) continue
    const group = groups.get(record.question_type) ?? { name: record.question_type || '미분류', total: 0, wrong: 0, lostPoints: 0, numbers: [], appearances: 0 }
    group.total++
    if (!record.is_correct) {
      group.wrong++
      group.lostPoints += Math.max(0, record.points - record.earned_points)
      group.numbers.push(record.question_number)
    }
    groups.set(record.question_type, group)
  }
  const types = [...groups.values()].map(group => ({ ...group, appearances: new Set(records.filter(record => record.section === 'reading' && record.question_type === group.name && !record.is_void && !record.all_correct && !record.is_correct).map(record => record.exam_id)).size }))
    .sort((a, b) => b.lostPoints - a.lostPoints || b.wrong - a.wrong || a.name.localeCompare(b.name, 'ko'))
  const focus = types.find(type => type.wrong > 0) ?? null
  const reading = latestRecords.filter(record => record.section === 'reading' && !record.is_void && !record.all_correct)
  const listening = latestRecords.filter(record => record.section === 'listening' && !record.is_void && !record.all_correct)
  const section = (items: MockLearningRecord[]) => ({ correct: items.filter(record => record.is_correct).length, total: items.length, lost: items.reduce((sum, record) => sum + Math.max(0, record.points - record.earned_points), 0) })
  return { latest, examCount: exams.length, focus, types, reading: section(reading), listening: section(listening) }
}

/** Generic practice prompts, not a diagnosis of why this student got an answer wrong. */
export function mockPracticeSteps(type: string): string[] {
  if (type.includes('빈칸')) return ['빈칸 앞뒤 문장에서 핵심 주장과 연결어를 표시해 보세요.', '선택지를 보기 전에 빈칸 내용을 짧은 우리말로 예상해 보세요.', '새 지문에서 정답과 오답 선택지의 근거를 각각 찾아보세요.']
  if (type.includes('순서') || type.includes('삽입')) return ['지시어와 대명사가 가리키는 내용을 표시해 보세요.', '문장 사이의 연결어와 이어지는 내용을 확인해 보세요.', '새 지문에서 순서나 삽입 위치의 근거를 설명해 보세요.']
  if (type.includes('어휘')) return ['문맥에서 필요한 의미를 먼저 우리말로 적어 보세요.', '선택한 단어와 반대 의미의 단어를 문장에 대입해 보세요.', '같은 단어가 쓰인 다른 문장에서 의미를 확인해 보세요.']
  return ['문제에서 요구하는 내용을 한 문장으로 정리해 보세요.', '정답을 뒷받침하는 문장과 오답을 제외할 근거를 구분해 보세요.', '같은 유형의 다른 지문에서도 풀이 근거를 설명해 보세요.']
}
