'use client'
import { ActionControl } from '@/components/ui/interaction'

// 오답 카드의 원본. 오답노트 탭과 분석 탭 태그 드로어가 같은 컴포넌트를 쓴다.
// (예전에는 두 곳이 각자 그려서 해설 박스가 blue / indigo 로 갈렸다.)
//
// 오답 표시 규칙
//   1. 색은 정오에만 — 내 답 빨강 취소선 / 정답 잉크. 태그·해설·첨삭은 무채색.
//   2. 상자를 겹치지 않는다. 카드 안에 또 배경 상자를 넣는 대신 구분선·들여쓰기로 나눈다.

import { RotateCcw } from 'lucide-react'
import { questionLabel, withoutSharedPassage } from '@/lib/question-presentation'
import { FormattedQuestionText } from '@/components/grade/formatted-question-text'
import { SourceImagePreview } from '@/components/grade/source-image-preview'
import { ExampleSentenceInline, isExampleSourceValue } from '@/components/grade/vocab-example-inline'
import { parseChoiceOptions } from '@/lib/vocab-example-blank'
import { StudentAnswer, VocabAnswer } from './share-types'
import { formatCorrectAnswer, formatMyAnswer, groupAnswersByQuestion, splitQuestionTexts } from './share-utils'
import {
  ConceptChip, ExampleBox, NoteBlock, WordRelationChips,
  SHARE_RIGHT_CLASS as ANSWER_RIGHT_CLASS,
  SHARE_WRONG_CLASS as ANSWER_WRONG_CLASS,
} from './share-word-parts'
import { Chevron } from './share-ui'

export function WrongAnswerPassageList({ answers, token, weekLabelByWeekId }: {
  answers: StudentAnswer[]
  token: string
  weekLabelByWeekId?: Map<string, string>
}) {
  const runs: { key: string; passage: string | null; groups: StudentAnswer[][] }[] = []
  for (const group of groupAnswersByQuestion(answers)) {
    const q = group[0].exam_question!
    const key = `${q.week_id}:${q.passage_group ? `passage:${q.passage_group}` : `question:${q.question_number}`}`
    const previous = runs.at(-1)
    if (previous?.key === key) previous.groups.push(group)
    else runs.push({ key, passage: q.shared_passage ?? null, groups: [group] })
  }
  return runs.map((run, index) => {
    const cards = run.groups.map((group) => (
      <WrongAnswerCard key={group[0].id} answers={group} token={token} sharedPassage={run.passage}
        weekLabel={weekLabelByWeekId?.get(group[0].exam_question!.week_id)} />
    ))
    if (!run.passage) return cards
    return (
      <section key={`${run.key}:${index}`} aria-label="공통 지문 그룹">
        <div className="space-y-2 px-5 py-4">
          <p className="text-[13px] font-semibold text-[var(--share-ink)]">
            공통 지문 · {run.groups.map((group) => questionLabel(group[0].exam_question!, false)).join(' · ')}
          </p>
          <FormattedQuestionText text={run.passage} className="text-base leading-7 text-[var(--share-ink)]" />
        </div>
        {cards}
      </section>
    )
  })
}
import { PRESS_ROW, PRESS_STRONG, T } from './share-tokens'

const LABEL_CLASS = 'mr-1.5 text-[12px] font-semibold text-[var(--share-muted)]'

/** 내 답 · 정답 한 줄 — 라벨을 위에 쌓지 않고 인라인으로 붙인다 */
function AnswerLine({ mine, correct }: { mine: string; correct: string }) {
  return (
    <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1 text-[15px] leading-relaxed">
      <span className="min-w-0">
        <span className={LABEL_CLASS}>내 답</span>
        <span className={`${ANSWER_WRONG_CLASS} break-words`}>{mine}</span>
      </span>
      <span className="min-w-0">
        <span className={LABEL_CLASS}>정답</span>
        <span className={`${ANSWER_RIGHT_CLASS} break-words`}>{correct}</span>
      </span>
    </div>
  )
}

// ── 독해(진단평가) 오답 문항 ────────────────────────────────────────────────
/**
 * 한 문항(소문항 포함)을 카드 하나로 그린다.
 *
 * 내신은 한 지문에 소문항이 여러 개 달린다 (요약문 빈칸 7개짜리도 있다).
 * 소문항마다 카드를 그리면 같은 지문이 그 횟수만큼 반복돼서, 지문·유형칩은 한 번만 그리고
 * 답만 소문항별로 나열한다. 채점·통계 단위는 그대로 소문항이다 — 그리는 방식만 바꾼다.
 *
 * 소문항 답이 전부 같으면 답 줄도 한 번만 그린다. 조합 선택형((A)(B) 를 ①~⑤ 중 하나로
 * 고르는 문항)이 소문항으로 잘못 쪼개져 저장된 과거 데이터가 그렇다 — 같은 답이 복제돼
 * 있을 뿐이라 두 번 보여줄 이유가 없다.
 */
export function WrongAnswerCard({
  answers,
  token,
  weekLabel,
  sharedPassage,
}: {
  /** 같은 문항 번호의 오답들 (소문항 순 정렬) */
  answers: StudentAnswer[]
  token: string
  /** 드로어처럼 여러 주차가 섞여 나올 때만 넘긴다 */
  weekLabel?: string
  sharedPassage?: string | null
}) {
  const first = answers[0]
  if (!first?.exam_question) return null
  const q = first.exam_question

  // 유형칩 — 소문항끼리 태그가 다르면(어법 문항) 전부 보여준다
  const tagMap = new Map<string, string>()
  answers.forEach((a) => a.exam_question?.exam_question_tag.forEach((t) => {
    if (t.concept_tag) tagMap.set(t.concept_tag.id, t.concept_tag.name)
  }))

  // 지문은 소문항마다 "같은 본문 + 자기 문장" 형태로 복제돼 있다.
  // 아무거나 하나만 그리면 나머지 소문항 문장이 사라진다 (T/F 5문장 중 1개만 보이던 버그).
  // 공통 본문은 한 번만, 각자 문장은 자기 답 옆에 붙인다.
  const { shared, tails: originalTails } = splitQuestionTexts(answers.map((a) => a.exam_question!))
  const questionText = withoutSharedPassage(shared, sharedPassage ?? null)
  const tails = originalTails.map((tail) => withoutSharedPassage(tail, sharedPassage ?? null))

  // 소문항별로 [문장 + 답 + 그 소문항의 첨삭·해설] 을 한 덩어리로 묶는다.
  // 답을 7줄 몰아놓고 해설 14개를 뒤에 붙이면 어느 해설이 어느 빈칸 것인지 알 수 없다.
  const items = answers.map((a, index) => ({
    key: a.id,
    sub: a.exam_question!.sub_label,
    tail: tails[index] ?? '',
    mine: formatMyAnswer(a),
    correct: formatCorrectAnswer(a.exam_question!),
    notes: [
      a.ai_feedback ? { label: '첨삭', text: a.ai_feedback } : null,
      a.exam_question?.explanation ? { label: '해설', text: a.exam_question.explanation } : null,
    ].filter((n): n is { label: string; text: string } => n !== null),
  }))
  const uniform = items.every((r) => r.mine === items[0].mine && r.correct === items[0].correct && !r.tail)

  // 답이 전부 같으면(오분리 레거시) 답은 한 줄만 쓰고 해설은 모아서 붙인다.
  // 이때 소문항마다 같은 해설이 복제돼 있으면 한 번만.
  const mergedNotes = items.flatMap((i) => i.notes)
  const uniqueNotes = mergedNotes.filter((n, i) => mergedNotes.findIndex((m) => m.text === n.text) === i)

  return (
    // 자리표시자 높이는 375px 폭에서 실측한 중앙값(773px)을 쓴다. 너무 작게 잡으면
    // 첫 스크롤에서 카드가 펼쳐지며 페이지가 튄다 (실측 범위 625~1230px).
    <article className="px-5 py-4 [content-visibility:auto] [contain-intrinsic-size:auto_780px]">
      <div className="flex items-start justify-between gap-2">
        <p className="min-w-0 text-[12px] font-bold text-[var(--share-blue-deep)]">
          {weekLabel && <span className="mr-1.5 font-semibold text-[var(--share-muted)]">{weekLabel}</span>}
          {questionLabel(q, false)}
          {answers.length > 1 && (
            <span className="ml-1.5 text-[13px] font-semibold text-[var(--share-muted)]">
              소문항 {answers.length}개
            </span>
          )}
        </p>
        {tagMap.size > 0 && (
          <div className="flex flex-wrap justify-end gap-1">
            {[...tagMap].map(([id, name]) => <ConceptChip key={id} name={name} />)}
          </div>
        )}
      </div>

      {questionText && (
        <FormattedQuestionText
          text={questionText}
          className="mt-4 text-left text-[16px] font-normal leading-[1.75] break-words text-[var(--share-body)]"
        />
      )}

      <SourceImagePreview
        sourceQuestionId={q.needs_source_image ? q.id : undefined}
        question={{
          source_image_path: q.source_image_path ?? null,
          needs_source_image: q.needs_source_image === true,
          source_page: q.source_page ?? null,
        }}
        compact
        signedUrlEndpoint={`/api/share/${token}/source-image-url`}
      />

      {uniform ? (
        <>
          <div className="mt-2.5">
            <AnswerLine mine={items[0].mine} correct={items[0].correct} />
          </div>
          {uniqueNotes.length > 0 && (
            <div className="mt-2.5 space-y-1.5">
              {uniqueNotes.map((note, index) => (
                <NoteBlock key={index} label={note.label}>{note.text}</NoteBlock>
              ))}
            </div>
          )}
        </>
      ) : (
        <div className="mt-2.5 space-y-3">
          {items.map((item) => (
            <div key={item.key}>
              {item.tail && (
                <FormattedQuestionText
                  text={item.tail}
                  className="mb-2 text-left text-[16px] font-normal leading-[1.75] break-words text-[var(--share-body)]"
                />
              )}
              <div className="flex items-baseline gap-2">
                {item.sub && (
                  <span className="w-6 shrink-0 text-[13px] font-bold text-[var(--share-muted)]">({item.sub})</span>
                )}
                <AnswerLine mine={item.mine} correct={item.correct} />
              </div>
              {item.notes.length > 0 && (
                // 답 줄의 라벨 폭(w-6 + gap-2)만큼 들여써서 어느 소문항 것인지 보이게
                <div className="mt-1.5 space-y-1.5 pl-8">
                  {item.notes.map((note, index) => (
                    <NoteBlock key={index} label={note.label}>{note.text}</NoteBlock>
                  ))}
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </article>
  )
}

// ── 단어 오답 행 ────────────────────────────────────────────────────────────
export function WrongVocabRow({ answer }: { answer: VocabAnswer }) {
  const vw = answer.vocab_word
  if (!vw) return null

  const exampleSource = isExampleSourceValue(answer.test_source) ? answer.test_source : null
  const isEnglishAnswer = answer.test_source === 'example' || answer.test_source === 'example_choice'
  // 카드 뼈대는 유형 무관하게 통일: [문제 — 시험지 그대로] → 내 답 · 정답
  // 빈칸/선택은 문장 속 문제 자리에 내 답을 넣어 "시험지에 쓴 그대로" 보여주고, 정답만 따로.
  const correctText = isEnglishAnswer ? answer.example_answer : vw.correct_answer
  const studentInSentence = isEnglishAnswer && !!answer.student_answer
  const retakeDone = answer.retake_is_correct === true

  return (
    // 375px 폭 실측 중앙값 166px (범위 142~251).
    <div className={`px-5 py-3.5 [content-visibility:auto] [contain-intrinsic-size:auto_170px] ${retakeDone ? 'opacity-60' : ''}`}>
      {/* 1. 문제 (시험지 그대로) */}
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0 flex-1">
          {exampleSource && answer.test_prompt ? (
            <>
              <ExampleSentenceInline
                source={exampleSource}
                promptText={answer.test_prompt}
                answer={correctText}
                studentAnswer={answer.student_answer}
                isCorrect={false}
                fill="student"
              />
              {vw.example_translation && (
                <p className="mt-0.5 text-[13px] leading-4 text-[var(--share-muted)]">{vw.example_translation}</p>
              )}
            </>
          ) : (
            <span className="text-[15px] font-extrabold">{answer.test_word ?? vw.english_word}</span>
          )}
          {answer.test_word && answer.test_word !== vw.english_word && !exampleSource && (
            <span className="ml-2 text-[13px] font-medium text-[var(--share-muted)]">원본 {vw.english_word}</span>
          )}
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          {answer.retake_is_correct !== null && (
            <span
              className="rounded-full px-2 py-0.5 text-[13px] font-bold"
              style={retakeDone
                ? { color: T.blue, background: T.blueBg }
                : { color: T.muted, background: T.box }}
            >
              재시험 {retakeDone ? '✓' : '✗'}
            </span>
          )}
          <span className="text-[13px] text-[var(--share-muted)] tabular-nums">#{answer.test_number ?? vw.number}</span>
        </div>
      </div>

      {/* 2. 내 답 · 정답 — 한 줄 */}
      <div className="mt-1.5 flex flex-wrap items-baseline gap-x-4 gap-y-1 text-[15px] leading-relaxed">
        {!studentInSentence && (
          <span>
            <span className={LABEL_CLASS}>내 답</span>
            <span className={ANSWER_WRONG_CLASS}>{answer.student_answer || '미작성'}</span>
          </span>
        )}
        {exampleSource === 'example_choice' && answer.test_prompt ? (
          // 선택형: 두 후보를 뜻과 함께 나란히. 정답 쪽 초록, 학생이 고른 오답 빨강 취소선
          (() => {
            const options = parseChoiceOptions(answer.test_prompt)
            if (!options) return null
            const answerLower = (correctText ?? '').toLowerCase()
            const pickedLower = (answer.student_answer ?? '').toLowerCase()
            return options.map((option, index) => {
              const isAnswer = option.toLowerCase() === answerLower
              const isPicked = !isAnswer && option.toLowerCase() === pickedLower
              return (
                <span key={index}>
                  <span className={isAnswer ? ANSWER_RIGHT_CLASS : isPicked ? ANSWER_WRONG_CLASS : 'font-semibold text-[var(--share-body2)]'}>{option}</span>
                  <span className="ml-1 text-[var(--share-muted)]">{answer.choice_meanings?.[index] ?? ''}</span>
                </span>
              )
            })
          })()
        ) : (
          <>
            <span>
              <span className={LABEL_CLASS}>정답</span>
              <span className={ANSWER_RIGHT_CLASS}>{correctText || '-'}</span>
            </span>
            {/* 예문 유형은 단어의 뜻도 참고로 */}
            {exampleSource && (
              <span className="text-[var(--share-muted)]">
                <span className={LABEL_CLASS}>{vw.english_word}</span>
                {vw.correct_answer}
              </span>
            )}
          </>
        )}
      </div>

      <WordRelationChips word={vw} className="mt-2" />

      {/* 예문 유형 카드는 같은 문장이 위에 이미 있으므로 하단 예문 박스 생략 */}
      {vw.example_sentence && !exampleSource && (
        <ExampleBox sentence={vw.example_sentence} translation={vw.example_translation} className="mt-2" />
      )}
    </div>
  )
}

// ── 주차 헤더(아코디언 트리거) ──────────────────────────────────────────────
export function WeekAccordionHeader({
  title,
  date,
  count,
  countLabel,
  isOpen,
  onToggle,
}: {
  title: string
  date: string | null
  count: number
  countLabel: string
  isOpen: boolean
  onToggle: () => void
}) {
  return (
    <ActionControl
      type="button"
      onClick={onToggle}
      aria-expanded={isOpen}
      className={`${PRESS_ROW} flex w-full items-center justify-between gap-3 px-[18px] py-3.5 text-left`}
    >
      <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
        <span className="truncate text-[15px] font-extrabold">{title}</span>
        {date && <span className="text-[12px] text-[var(--share-muted)]">{date}</span>}
        <span className="rounded-full bg-[var(--share-box-on-card)] px-2 py-0.5 text-[13px] font-bold text-[var(--share-muted)] tabular-nums">
          {count}{countLabel}
        </span>
      </span>
      <Chevron open={isOpen} />
    </ActionControl>
  )
}

/**
 * 진단평가 오답 주차의 "다시 풀기" 행.
 * 단어의 RetakeActionRow 와 같은 자리·같은 모양이다 — 두 오답이 같은 문법으로 읽히게.
 */
export function ReviewActionRow({ count, onStart }: { count: number; onStart: () => void }) {
  return (
    <div className="px-[18px] py-2.5">
      <ActionControl treatment="surface"
        type="button"
        onClick={onStart}
        className={`${PRESS_STRONG} flex min-h-[52px] w-full items-center justify-center gap-1.5 rounded-[15px] px-4 py-2.5 text-base font-bold`}
        style={{ background: T.blueSolid, color: T.onSolid }}
      >
        <RotateCcw className="h-3.5 w-3.5" />
        이 회차 {count}문항 다시 풀기
      </ActionControl>
    </div>
  )
}

/** 단어 오답 주차의 재시험 액션 행 */
export function RetakeActionRow({
  originalWrong,
  mastered,
  started,
  onStart,
}: {
  originalWrong: number
  mastered: number
  /** 재시험을 한 번이라도 봤는지 — 아직이면 "남음" 대신 문항 수만 보여준다 */
  started: boolean
  onStart: () => void
}) {
  const remaining = originalWrong - mastered

  if (remaining <= 0) {
    return (
      <div className="flex items-center gap-1.5 px-[18px] py-2.5 text-[12px] text-[var(--share-muted)]">
        <RotateCcw className="h-3 w-3" style={{ color: T.blue }} />
        재시험 완료
        <strong className="tabular-nums" style={{ color: T.blue }}>{mastered}/{originalWrong}</strong>
      </div>
    )
  }

  return (
    <div className="px-[18px] py-2.5">
      <ActionControl treatment="surface"
        type="button"
        onClick={onStart}
        className={`${PRESS_STRONG} flex min-h-[52px] w-full items-center justify-center gap-1.5 rounded-[15px] px-4 py-2.5 text-base font-bold`}
        style={{ background: T.blueSolid, color: T.onSolid }}
      >
        <RotateCcw className="h-3.5 w-3.5" />
        재시험 보기 · {remaining}개{started ? ' 남음' : ''}
      </ActionControl>
    </div>
  )
}
