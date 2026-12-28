import { schoolLabel } from '@/lib/school-directory'
import { notFound } from 'next/navigation'
import { createServiceClient } from '@/lib/supabase/server'

type Snapshot = {
  generated_at: string
  exam: {
    title: string
    exam_year: number
    exam_month: number
    grade: number | null
    source: string
    exam_date: string | null
  }
  student: {
    name: string
    school: string | null
    grade: string | null
  }
  score: {
    raw_score: number | null
    grade: number | null
    listening_correct: number
    listening_total: number
    reading_correct: number
    reading_total: number
    type_analysis: Record<string, {
      correct?: number
      total?: number
      earned?: number
      points?: number
      accuracy?: number | null
      score_rate?: number | null
    }>
  }
  cohort?: {
    rank: number | null
    total: number
    average_score: number | null
    top_score: number | null
    same_score_count: number
    percentile: number | null
  } | null
  wrong_answers: {
    student_answer: string | null
    earned_points: number
    mock_exam_question: {
      question_number: number
      correct_answer: string
      points: number
      section: string
      question_type: string
      difficulty: string
    } | null
  }[]
  teacher_comment: string | null
}

function rate(correct: number, total: number) {
  if (!total) return '미집계'
  return `${Math.round((correct / total) * 100)}%`
}

function percent(correct: number, total: number) {
  if (!total) return null
  return Math.round((correct / total) * 100)
}

function nextGradeGap(score: number | null, grade: number | null) {
  if (score == null || grade == null || grade <= 1) return null
  const nextCutoffs: Record<number, number> = {
    2: 90,
    3: 80,
    4: 70,
    5: 60,
    6: 50,
    7: 40,
    8: 30,
    9: 20,
  }
  const cutoff = nextCutoffs[grade]
  if (!cutoff) return null
  return Math.max(0, cutoff - score)
}

function boundedPercent(value: number | null | undefined) {
  if (value == null || Number.isNaN(Number(value))) return 0
  return Math.max(0, Math.min(100, Math.round(Number(value))))
}

function performanceTone(value: number | null | undefined) {
  if(value==null)return {
    label:'미집계',chip:'bg-[var(--share-box)] text-[var(--share-body2)]',bar:'',tile:'bg-[var(--share-card)]',
  }
  const score = boundedPercent(value)
  if (score >= 80) return {
    label: '안정',
    chip: 'bg-[var(--share-blue-bg)] text-[var(--share-blue-deep)]',
    bar: 'bg-[#2463EB]',
    tile: 'bg-[var(--share-box)]',
  }
  if (score >= 60) return {
    label: '점검',
    chip: 'bg-amber-50 dark:bg-amber-950 text-amber-800 dark:text-amber-200',
    bar: 'bg-amber-400',
    tile: 'bg-amber-50 dark:bg-amber-950',
  }
  return {
    label: '우선',
    chip: 'bg-[var(--share-red-bg)] text-[var(--share-red-deep)]',
    bar: 'bg-[var(--share-red-deep)]',
    tile: 'bg-[var(--share-red-bg)]',
  }
}

function questionRangeLabel(questionNumber: number) {
  if (questionNumber <= 17) return '듣기'
  if (questionNumber <= 30) return '독해 전반'
  if (questionNumber <= 40) return '독해 중후반'
  return '고난도 후반'
}

function examSourceLabel(source: string) {
  return source === '교육청' ? '미래탐구' : source
}

export default async function MockExamReportPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params
  const supabase = createServiceClient()
  const { data: report } = await supabase
    .from('mock_exam_report')
    .select('snapshot_json, published_at, status, revoked_at')
    .eq('share_token', token)
    .eq('status', 'published')
    .is('revoked_at', null)
    .single()

  if (!report) notFound()

  const snapshot = report.snapshot_json as Snapshot
  const typeEntries = Object.entries(snapshot.score.type_analysis ?? {})
    .sort(([, a], [, b]) => (Number(a.accuracy ?? 100) - Number(b.accuracy ?? 100)))
  const wrongAnswers = snapshot.wrong_answers ?? []
  const lostPoints = wrongAnswers.reduce((sum, answer) => sum + Number(answer.mock_exam_question?.points ?? 0), 0)
  const threePointWrong = wrongAnswers.filter((answer) => Number(answer.mock_exam_question?.points ?? 0) >= 3)
  const listeningAccuracy = percent(snapshot.score.listening_correct, snapshot.score.listening_total)
  const readingAccuracy = percent(snapshot.score.reading_correct, snapshot.score.reading_total)
  const gradeGap = nextGradeGap(snapshot.score.raw_score, snapshot.score.grade)
  const typeRows = typeEntries
    .map(([type, value]) => {
      const correct = Number(value.correct ?? 0)
      const total = Number(value.total ?? 0)
      const earned = Number(value.earned ?? 0)
      const points = Number(value.points ?? 0)
      const scoreRate = value.score_rate ?? value.accuracy ?? null
      const lost = Math.max(0, points - earned)
      return {
        type,
        correct,
        total,
        earned,
        points,
        accuracy: value.accuracy,
        scoreRate,
        lost,
        tone: performanceTone(scoreRate),
      }
    })
    .filter((item) => item.total > 0)
    .sort((a, b) => b.lost - a.lost || boundedPercent(a.scoreRate) - boundedPercent(b.scoreRate))
  const weakTypes = typeRows
    .filter((item) => item.lost > 0)
    .sort((a, b) => b.lost - a.lost || boundedPercent(a.scoreRate) - boundedPercent(b.scoreRate))
  const strongTypes = typeRows
    .filter((item) => item.scoreRate != null && ((item.points > 0 && item.lost === 0) || boundedPercent(item.scoreRate) >= 80))
    .sort((a, b) => boundedPercent(b.scoreRate) - boundedPercent(a.scoreRate) || b.total - a.total)
    .slice(0, 2)
  const priorityTypes = weakTypes.slice(0, 3)
  const wrongTypeSummary = weakTypes.slice(0, 4)
  const highImpactWrong = wrongAnswers
    .slice()
    .sort((a, b) => Number(b.mock_exam_question?.points ?? 0) - Number(a.mock_exam_question?.points ?? 0))
    .slice(0, 5)
  const wrongByQuestion = new Map(
    wrongAnswers
      .filter((answer) => answer.mock_exam_question?.question_number)
      .map((answer) => [answer.mock_exam_question!.question_number, answer]),
  )
  const questionMap = Array.from({ length: 45 }, (_, index) => {
    const questionNumber = index + 1
    const wrong = wrongByQuestion.get(questionNumber)
    return {
      questionNumber,
      wrong,
      points: Number(wrong?.mock_exam_question?.points ?? 0),
    }
  })
  const wrongByRange = wrongAnswers.reduce<Record<string, number>>((acc, answer) => {
    const questionNumber = answer.mock_exam_question?.question_number
    if (!questionNumber) return acc
    const label = questionRangeLabel(questionNumber)
    acc[label] = (acc[label] ?? 0) + 1
    return acc
  }, {})
  const primaryFocus = priorityTypes[0]
  const typeSummary = typeRows.length > 0
    ? `${typeRows.length}개 유형 중 ${weakTypes.length}개 유형에서 점수 손실`
    : '유형 데이터 없음'

  return (
    <main className="learner-app min-h-dvh px-3 pt-4 pb-[max(24px,env(safe-area-inset-bottom))] sm:px-5 sm:pt-8">
      <div className="mx-auto max-w-5xl space-y-4">
        <section className="learner-surface">
          <p className="text-sm font-semibold text-[var(--share-blue-deep)]">추지혜 영어 · 모의고사 성적표</p>
          <h1 className="mt-2">{snapshot.student.name} 학생의 시험 결과</h1>
          <p className="mt-1 text-sm text-[var(--share-body2)]">
            {[schoolLabel(snapshot.student.school), snapshot.student.grade].filter(Boolean).join(' · ')}
          </p>
          <h2 className="mt-6 text-lg font-bold">{snapshot.exam.title}</h2>
          <p className="mt-1 text-xs text-[var(--share-muted)]">
            {snapshot.exam.exam_year}년 {snapshot.exam.exam_month}월 · {examSourceLabel(snapshot.exam.source)}
            {snapshot.exam.exam_date ? ` · ${snapshot.exam.exam_date}` : ''}
          </p>
          <dl className="mt-5 grid grid-cols-2 divide-x divide-[var(--share-line)] border-y border-[var(--share-line)] py-5">
            {[
              {label:'점수',value:snapshot.score.raw_score,unit:'점'},
              {label:'등급',value:snapshot.score.grade,unit:'등급'},
            ].map(({label,value,unit})=><div key={label} className="text-center">
              <dt className="text-sm font-medium text-[var(--share-body2)]">{label}</dt>
              <dd className="mt-1 text-[var(--share-blue-deep)]">
                {value==null?<span className="text-lg font-bold text-[var(--share-muted)]">미집계</span>:
                  <><b className="text-[34px] leading-tight">{value}</b><span className="ml-1 text-base font-bold">{unit}</span></>}
              </dd>
            </div>)}
          </dl>
          <dl className="grid gap-x-6 gap-y-3 pt-5 sm:grid-cols-3">
            {[
              {label:'듣기',correct:snapshot.score.listening_correct,total:snapshot.score.listening_total},
              {label:'독해',correct:snapshot.score.reading_correct,total:snapshot.score.reading_total},
            ].map(({label,correct,total})=><div key={label} className="flex flex-wrap items-center justify-between gap-x-3 sm:block">
              <dt className="text-sm font-medium text-[var(--share-body2)]">{label} 정답률</dt>
              <dd className="flex flex-wrap items-baseline gap-x-2">
                {total>0&&<span className="text-xs text-[var(--share-muted)]">{correct}/{total}문항</span>}
                <b>{rate(correct,total)}</b>
              </dd>
            </div>)}
            <div className="flex items-center justify-between sm:block">
              <dt className="text-sm font-medium text-[var(--share-body2)]">오답 문항</dt>
              <dd className="font-bold">{wrongAnswers.length}개</dd>
            </div>
          </dl>
          <p className="mt-5 text-xs text-[var(--share-muted)]">발행일 {new Date(report.published_at).toLocaleDateString('ko-KR')}</p>
        </section>

        <section className="grid gap-4 lg:grid-cols-[1.1fr_.9fr]">
          <div className="learner-surface">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h2 className="text-lg font-extrabold">1~45 오답 맵</h2>
                <p className="mt-1 text-sm font-medium text-[var(--share-body2)]">밑줄은 오답, 별표는 3점 오답이에요.</p>
              </div>
              <span className="w-fit rounded-full bg-[var(--share-red-bg)] px-3 py-1.5 text-xs font-extrabold text-[var(--share-red-deep)]">
                {wrongAnswers.length}/45
              </span>
            </div>

            <div className="mt-4 grid grid-cols-5 gap-1 min-[380px]:grid-cols-9">
              {questionMap.map((item) => (
                <div
                  key={item.questionNumber}
                  className={[
                    'flex min-h-8 items-center justify-center rounded-lg text-xs font-bold',
                    item.wrong
                      ? item.points >= 3
                        ? 'bg-[#c92539] text-white'
                        : 'bg-[var(--share-red-bg)] text-[var(--share-red-deep)]'
                      : 'bg-[var(--share-box)] text-[var(--share-body2)]',
                  ].join(' ')}
                  title={item.wrong ? `${item.questionNumber}번 ${item.wrong.mock_exam_question?.question_type ?? ''}` : `${item.questionNumber}번`}
                >
                  <span className={item.wrong?'underline underline-offset-2':undefined}>{item.questionNumber}</span>
                  {item.points>=3&&<span aria-hidden>*</span>}
                  {item.wrong&&<span className="sr-only">번 오답 {item.points}점</span>}
                </div>
              ))}
            </div>

            {wrongAnswers.length === 0 ? (
              <div className="mt-4 rounded-2xl bg-[var(--share-blue-bg)] p-4 text-sm font-bold text-[var(--share-blue-deep)]">
                오답 문항이 없습니다.
              </div>
            ) : (
              <div className="mt-4 grid grid-cols-2 gap-2 md:grid-cols-4">
                {Object.entries(wrongByRange).map(([label, count]) => (
                  <div key={label} className="rounded-2xl bg-[var(--share-box)] p-3">
                    <p className="text-xs font-bold text-[var(--share-body2)]">{label}</p>
                    <p className="mt-1 text-lg font-extrabold text-[var(--share-ink)]">{count}문항</p>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="learner-surface">
            <h2 className="text-lg font-extrabold">복습 우선순위</h2>
            <p className="mt-1 text-sm font-medium text-[var(--share-body2)]">고배점 오답과 점수 손실이 큰 유형</p>
            {highImpactWrong.length === 0 ? (
              <p className="mt-4 rounded-2xl bg-[var(--share-box)] p-4 text-sm font-medium text-[var(--share-body2)]">고배점 오답이 없습니다.</p>
            ) : (
              <div className="mt-4 flex flex-wrap gap-2">
                {highImpactWrong.map((answer) => (
                  <span
                    key={answer.mock_exam_question?.question_number}
                    className="rounded-full bg-[var(--share-box)] px-3 py-2 text-xs font-extrabold text-[var(--share-ink)]"
                  >
                    {answer.mock_exam_question?.question_number}번 · {answer.mock_exam_question?.points}점 · {answer.mock_exam_question?.question_type}
                  </span>
                ))}
              </div>
            )}

            {wrongTypeSummary.length > 0 && (
              <div className="mt-4 space-y-2">
                {wrongTypeSummary.map((item) => (
                  <div key={item.type} className="flex items-center justify-between gap-3 rounded-2xl bg-[var(--share-box)] px-3 py-2 text-xs">
                    <span className="min-w-0 font-bold">{item.type}</span>
                    <span className="shrink-0 font-extrabold text-[var(--share-red-deep)]">{item.lost}점 손실</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>

        <section className="learner-surface sm:p-6">
          <div className="flex flex-col gap-2 md:flex-row md:items-end md:justify-between">
            <div>
              <p className="text-sm font-semibold text-[var(--share-blue-deep)]">배점 분석</p>
              <h2 className="mt-1 text-xl font-extrabold">점수 손실 구조</h2>
            </div>
            <p className="text-sm text-[var(--share-body2)]">오답 배점 기준 총 {lostPoints}점 손실</p>
          </div>

          <div className="mt-5 grid gap-3 md:grid-cols-3">
            <div className="rounded-2xl bg-[var(--share-box)] p-4">
              <p className="text-xs font-bold text-[var(--share-body2)]">다음 등급 기준</p>
              <p className="mt-2 text-2xl font-extrabold text-[var(--share-ink)]">
                {gradeGap == null ? '해당 없음' : `${gradeGap}점 차이`}
              </p>
              <p className="mt-1 text-xs text-[var(--share-body2)]">
                {snapshot.score.grade==null ? '등급 미집계' : snapshot.score.grade > 1 ? `${snapshot.score.grade - 1}등급 기준까지` : '현재 1등급 구간'}
              </p>
            </div>
            <div className="rounded-2xl bg-[var(--share-box)] p-4">
              <p className="text-xs font-bold text-[var(--share-body2)]">3점 문항 손실</p>
              <p className="mt-2 text-2xl font-extrabold text-[var(--share-red-deep)]">{threePointWrong.length}문항</p>
              <p className="mt-1 text-xs text-[var(--share-body2)]">
                {threePointWrong.map((answer) => `${answer.mock_exam_question?.question_number}번`).join(', ') || '없음'}
              </p>
            </div>
            <div className="rounded-2xl bg-[var(--share-box)] p-4">
              <p className="text-xs font-bold text-[var(--share-body2)]">듣기/독해 격차</p>
              <p className="mt-2 text-2xl font-extrabold text-[var(--share-blue-deep)]">
                {listeningAccuracy == null || readingAccuracy == null ? '미집계' : `${Math.abs(listeningAccuracy - readingAccuracy)}%p`}
              </p>
              <p className="mt-1 text-xs text-[var(--share-body2)]">
                듣기 {rate(snapshot.score.listening_correct, snapshot.score.listening_total)} · 독해 {rate(snapshot.score.reading_correct, snapshot.score.reading_total)}
              </p>
            </div>
          </div>

        </section>

        <section className="learner-surface sm:p-6">
          <div className="flex flex-col gap-2 md:flex-row md:items-end md:justify-between">
            <div>
              <p className="text-sm font-semibold text-[var(--share-blue-deep)]">진단 보드</p>
              <h2 className="mt-1 text-xl font-extrabold">유형별 성취</h2>
            </div>
            <div className="flex flex-wrap gap-2 text-xs font-bold">
              <span className="rounded-full bg-[var(--share-blue-bg)] px-3 py-1.5 text-[var(--share-blue-deep)]">{typeSummary}</span>
            </div>
          </div>

          <div className="mt-5">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-extrabold">유형별 성취 맵</h3>
                <p className="mt-1 text-xs font-medium text-[var(--share-body2)]">점수 손실이 큰 유형부터 배치</p>
              </div>
              {primaryFocus && (
                <span className="rounded-full bg-[var(--share-card)] px-3 py-1.5 text-xs font-extrabold text-[var(--share-red-deep)]">
                  최우선 {primaryFocus.type}
                </span>
              )}
            </div>

            {typeRows.length === 0 ? (
              <div className="mt-4 rounded-2xl bg-[var(--share-card)] p-6 text-center text-sm font-medium text-[var(--share-body2)]">
                유형 분석 데이터가 없습니다.
              </div>
            ) : (
              <div className="mt-4 grid gap-3 md:grid-cols-2 xl:grid-cols-3">
                {typeRows.map((item) => (
                  <div key={item.type} className={`rounded-2xl p-4 ${item.tone.tile}`}>
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-sm font-extrabold text-[var(--share-ink)]">{item.type}</p>
                        <p className="mt-1 text-xs font-medium text-[var(--share-body2)]">
                          {item.correct}/{item.total} 정답 · {item.earned}/{item.points}점
                        </p>
                      </div>
                      <span className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-extrabold ${item.tone.chip}`}>
                        {item.tone.label}
                      </span>
                    </div>
                    {item.scoreRate!=null&&<div className="mt-3 flex items-center gap-3">
                      <div className="h-2 flex-1 rounded-full bg-[var(--share-line-strong)]">
                        <div className={`h-2 rounded-full ${item.tone.bar}`} style={{ width: `${boundedPercent(item.scoreRate)}%` }} />
                      </div>
                      <span className="w-10 text-right text-xs font-extrabold text-[var(--share-ink)]">{boundedPercent(item.scoreRate)}%</span>
                    </div>}
                    <div className="mt-3 flex items-center justify-between text-xs font-bold">
                      <span className="text-[var(--share-body2)]">손실</span>
                      <span className={item.lost > 0 ? 'text-[var(--share-red-deep)]' : 'text-[var(--share-blue-deep)]'}>{item.lost}점</span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {strongTypes.length > 0 && (
            <div className="mt-4 rounded-[24px] bg-[var(--share-blue-bg)] p-4">
              <div className="flex flex-col gap-2 md:flex-row md:items-center md:justify-between">
                <div>
                  <h3 className="text-sm font-extrabold text-[var(--share-blue-deep)]">유지할 강점</h3>
                  <p className="mt-1 text-xs font-medium text-[var(--share-body2)]">점수 손실이 적거나 성취율이 높은 유형</p>
                </div>
                <div className="flex flex-wrap gap-2">
                  {strongTypes.map((item) => (
                    <span key={item.type} className="rounded-full bg-[var(--share-card)] px-3 py-2 text-xs font-extrabold text-[var(--share-ink)]">
                      {item.type} {boundedPercent(item.scoreRate)}%
                    </span>
                  ))}
                </div>
              </div>
            </div>
          )}
        </section>

        {snapshot.teacher_comment && (
          <section className="learner-surface">
            <h2 className="text-lg font-extrabold">교사 기록</h2>
            <p className="mt-3 whitespace-pre-wrap text-sm leading-6 text-[var(--share-body2)]">{snapshot.teacher_comment}</p>
          </section>
        )}
      </div>
    </main>
  )
}
