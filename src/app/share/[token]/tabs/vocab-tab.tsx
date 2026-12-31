'use client'
import { ActionControl, NativePanel } from '@/components/ui/interaction'
import { Input as FieldInput } from '@/components/ui/input'

import { WordPractice } from './word-practice'
import { ReportPicker } from '@/components/course/report-picker'
import { useDeferredValue, useMemo, useRef, useState } from 'react'
import { Search } from 'lucide-react'
import { Card, EmptyNote } from '../share-components'
import { Chevron } from '../share-ui'
import { PRESS, PRESS_ROW, T } from '../share-tokens'
import { VocabStudyWordCard } from '../vocab-word-card'
import { ShareModel } from '../use-share-model'
import {
  VocabExampleFilter,
  VocabFilterState,
  VocabStudyItem,
  VocabStudyMode,
  countVocabFilters,
  fmtShortDate,
  getWeekLabel,
  matchesVocabSearch,
  normalizeVocabText,
} from '../share-utils'


const SELECT_LABEL_CLASS = 'text-[13px] font-bold text-[var(--share-muted)]'

const MODE_CHIPS: { id: VocabStudyMode; label: string }[] = [
  { id: 'all', label: '전체' },
  { id: 'wrong_only', label: '오답' },
  { id: 'retake_pending', label: '재시험 남음' },
  { id: 'unanswered', label: '미작성만' },
]

export function VocabTab({
  showHeading = true,
  practice=false,
  reviewByWord,
  model,
  filter,
  onFilterChange,
  onResetFilters,
}: {
  showHeading?: boolean
  practice?:boolean
  reviewByWord?: Record<string,boolean>
  model: ShareModel
  filter: VocabFilterState
  onFilterChange: (patch: Partial<VocabFilterState>) => void
  onResetFilters: () => void
}) {
  const { vocabStudyGroups, vocabStudyItems, vocabWeekOptions, vocabPassageOptions, vocabPosOptions } = model
  const scope = useRef<HTMLDialogElement>(null)
  const [expandedWeekIds, setExpandedWeekIds] = useState<Set<string>>(()=>new Set(filter.week==='all'?[]:[filter.week]))

  // 검색어 입력은 즉시 반영하고, 1600개 단어 필터링만 지연시킨다
  const deferredSearch = useDeferredValue(filter.search)

  const filteredVocabItems = useMemo(() => {
    const query = normalizeVocabText(deferredSearch)
    return vocabStudyItems.filter((item) => {
      const completed = reviewByWord?.[item.word.id]
      const wrong = item.wrongAnswer || completed !== undefined
      const hasExample = !!item.word.example_sentence
      if (filter.studyMode === 'wrong_only' && !wrong) return false
      if (filter.studyMode === 'retake_pending' && (!wrong || (completed ?? item.wrongAnswer?.retake_is_correct) === true)) return false
      // 미작성 = 오답 중에서도 답을 아예 안 쓴 것. "몰라서 못 쓴 단어" 만 모아 보는 자리다
      if (filter.studyMode === 'unanswered' && (!item.wrongAnswer || !!item.wrongAnswer.student_answer?.trim())) return false
      if (filter.week !== 'all' && item.week.id !== filter.week) return false
      if (filter.passage !== 'all' && (item.word.passage_label ?? '') !== filter.passage) return false
      if (filter.pos !== 'all' && (item.word.part_of_speech ?? '') !== filter.pos) return false
      if (filter.wrong === 'wrong' && !wrong) return false
      if (filter.wrong === 'not_wrong' && wrong) return false
      if (filter.example === 'with' && !hasExample) return false
      if (filter.example === 'without' && hasExample) return false
      return matchesVocabSearch(item.word, query)
    })
  }, [reviewByWord, vocabStudyItems, deferredSearch, filter.studyMode, filter.week, filter.passage, filter.pos, filter.wrong, filter.example])

  const filteredByWeek = useMemo(() => {
    const map = new Map<string, VocabStudyItem[]>()
    filteredVocabItems.forEach((item) => {
      const list = map.get(item.week.id) ?? []
      list.push(item)
      map.set(item.week.id, list)
    })
    return map
  }, [filteredVocabItems])

  const groups = useMemo(() => vocabStudyGroups
    .map(({ week, words, className }) => ({
      week,
      className,
      totalCount: words.length,
      items: filteredByWeek.get(week.id) ?? [],
    }))
    .filter((group) => group.items.length > 0), [vocabStudyGroups, filteredByWeek])

  const detailFilterCount = countVocabFilters({ ...filter, studyMode: 'all', search: '' })

  if (vocabStudyGroups.length === 0) {
    return <EmptyNote title="이 기간엔 공개된 단어장이 없어요" hint="단어 시험이 등록되면 여기에 표시됩니다." />
  }

  const toggleWeek = (weekId: string) => setExpandedWeekIds((prev) => {
    const next = new Set(prev)
    if (next.has(weekId)) next.delete(weekId)
    else next.add(weekId)
    return next
  })

  return (
    <>
      <div className="px-3 pt-1">
        {showHeading && <h1 className="text-[22px] font-extrabold tracking-[-0.02em]">단어장</h1>}
        <p className="mt-0.5 text-[13px] text-[var(--share-muted)] tabular-nums">
          {filteredVocabItems.length}/{vocabStudyItems.length}개 표시
        </p>
      </div>



      {/* 검색 + 칩 */}
      <div className="flex flex-col gap-2.5">
        <div className="relative">
          <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[var(--share-disabled)]" />
          <FieldInput
            type="search" value={filter.search}
            onChange={(e) => onFilterChange({ search: e.target.value })}
            aria-label="단어장 검색" placeholder="단어, 뜻, 유의어, 반의어 검색"
            className="h-14 w-full rounded-[18px] bg-[var(--share-card)] pr-3 pl-10 text-base font-medium text-[var(--share-ink)] outline-none focus-visible:ring-2 focus-visible:ring-[var(--share-blue)] placeholder:text-[var(--share-muted)]"
          />
        </div>

      </div>

      {/* 상세 조건 — 주차·지문·품사·예문. 평소엔 접어 둔다 */}
      <Card noPad>
        <ActionControl
          type="button"
          aria-haspopup="dialog"
          onClick={() => { scope.current?.showModal(); onFilterChange({ lookupOpen: true }) }}
          aria-expanded={filter.lookupOpen}
          className={`${PRESS_ROW} flex w-full items-center justify-between gap-3 px-[18px] py-3.5 text-left`}
        >
          <span className="min-w-0">
            <span className="block text-[14px] font-extrabold">학습 범위{filter.studyMode!=='all'&&' · '+MODE_CHIPS.find(mode=>mode.id===filter.studyMode)?.label}</span>
            <span className="mt-0.5 block text-[12px] text-[var(--share-muted)]">
              {detailFilterCount > 0 ? `${detailFilterCount}개 조건 적용 중` : '오답 · 재시험 · 주차 · 품사'}
            </span>
          </span>
          <Chevron open={filter.lookupOpen} />
        </ActionControl>

        <NativePanel ref={scope} aria-label="학습 범위" onClose={()=>onFilterChange({lookupOpen:false})}
          onClick={event=>{if(event.target===event.currentTarget)scope.current?.close()}}
          className="fixed inset-0 mx-auto mt-auto mb-0 max-h-[85dvh] w-full max-w-[430px] overflow-hidden rounded-t-[26px] bg-[var(--share-card)] p-0 text-[var(--share-ink)] backdrop:bg-black/35 sm:my-auto sm:rounded-[24px]">
          <div className="flex max-h-[85dvh] flex-col px-5 pt-5 pb-[max(16px,env(safe-area-inset-bottom))]">
          <h2 className="text-xl font-bold">학습 범위</h2>
          <div className="grid min-h-0 grid-cols-2 gap-3 overflow-y-auto overscroll-contain py-4">
          <div className="col-span-2">
        <div className="flex flex-wrap gap-1.5">
          {MODE_CHIPS.filter(mode => !reviewByWord || mode.id !== 'unanswered' || vocabStudyItems.some(i=>i.wrongAnswer)).map((mode) => {
            const active = filter.studyMode === mode.id
            return (
              <ActionControl
                key={mode.id}
                type="button"
                aria-pressed={active}
                onClick={() => onFilterChange({ studyMode: mode.id })}
                className={`${PRESS} min-h-11 rounded-full px-3 py-1.5 text-[12px] font-bold transition-colors`}
                style={active ? { background: 'var(--share-blue-solid)', color: 'var(--share-on-solid)' } : { background: T.card, color: T.body2 }}
              >
                {mode.label}
              </ActionControl>
            )
          })}
        </div>
          </div>
            <div className="min-w-0 space-y-1">
              <span className={SELECT_LABEL_CLASS}>주차</span>
              <ReportPicker title="주차" value={filter.week} onPick={value => onFilterChange({ week: value })}
                options={[{ value: 'all', label: '전체' }, ...vocabWeekOptions.map(o => ({ value: o.id, label: o.label }))]} />
            </div>
            <div className="min-w-0 space-y-1">
              <span className={SELECT_LABEL_CLASS}>지문</span>
              <ReportPicker title="지문" value={filter.passage} onPick={value => onFilterChange({ passage: value })}
                options={[{ value: 'all', label: '전체' }, ...vocabPassageOptions.map(p => ({ value: String(p), label: '지문 ' + p }))]} />
            </div>
            <div className="min-w-0 space-y-1">
              <span className={SELECT_LABEL_CLASS}>품사</span>
              <ReportPicker title="품사" value={filter.pos} onPick={value => onFilterChange({ pos: value })}
                options={[{ value: 'all', label: '전체' }, ...vocabPosOptions.map(value => ({ value, label: value }))]} />
            </div>
            <div className="min-w-0 space-y-1">
              <span className={SELECT_LABEL_CLASS}>예문</span>
              <ReportPicker title="예문" value={filter.example} onPick={value => onFilterChange({ example: value as VocabExampleFilter })}
                options={[{ value: 'all', label: '전체' }, { value: 'with', label: '예문 있음' }, { value: 'without', label: '예문 없음' }]} />
            </div>
            <div className="col-span-2">
              <ActionControl treatment="surface"
                type="button"
                onClick={onResetFilters}
                disabled={countVocabFilters(filter) === 0}
                className={`${PRESS} min-h-11 w-full rounded-[12px] text-[12px] font-bold text-white disabled:bg-[var(--share-box)] disabled:text-[var(--share-body2)]`}
                style={countVocabFilters(filter) === 0 ? undefined : { background: T.panel }}
              >
                초기화
              </ActionControl>
            </div>
          </div>
          <ActionControl type="button" className="min-h-12 shrink-0 rounded-xl bg-[var(--share-blue-solid)] text-base font-bold text-[var(--share-on-solid)]" onClick={()=>scope.current?.close()}>단어 {filteredVocabItems.length}개 보기</ActionControl>
          </div>
        </NativePanel>
      </Card>

      {practice && <WordPractice key={JSON.stringify(filter)} items={filteredVocabItems} review={reviewByWord??{}} busy={deferredSearch!==filter.search}/>}
      {filteredVocabItems.length === 0 ? (
        <EmptyNote
          title={filter.studyMode === 'wrong_only' && !vocabStudyItems.some((item) => item.wrongAnswer || reviewByWord?.[item.word.id] !== undefined)
            ? '이 기간엔 틀린 단어가 없어요'
            : '조건에 맞는 단어가 없어요'}
          hint="검색어나 필터를 바꿔 보세요."
        />
      ) : (
        groups.map(({ week, className, totalCount, items }) => {
          const isOpen = expandedWeekIds.has(week.id)
          const wrongCount = items.filter((item) => !!item.wrongAnswer || reviewByWord?.[item.word.id] !== undefined).length
          const preview = items.slice(0, 3).map((item) => item.word.english_word).join(', ')

          return (
            <Card key={week.id} noPad>
              <ActionControl
                type="button"
                onClick={() => toggleWeek(week.id)}
                aria-expanded={isOpen}
                className={`${PRESS_ROW} flex w-full items-center justify-between gap-3 px-[18px] py-3.5 text-left`}
              >
                <span className="min-w-0">
                  <span className="flex flex-wrap items-center gap-2">
                    <span className="text-[15px] font-extrabold">
                      {[className, getWeekLabel(week)].filter(Boolean).join(' ')}
                    </span>
                    {week.start_date && (
                      <span className="text-[12px] text-[var(--share-muted)]">{fmtShortDate(week.start_date)}</span>
                    )}
                    {wrongCount > 0 && (
                      <span
                        className="rounded-full px-2 py-0.5 text-[13px] font-bold tabular-nums"
                        style={{ color: T.red, background: T.redBg }}
                      >
                        오답 {wrongCount}
                      </span>
                    )}
                  </span>
                  <span className="mt-1 block truncate text-[12px] text-[var(--share-muted)]">
                    {items.length}/{totalCount}개{preview ? ` · ${preview}` : ''}
                  </span>
                </span>
                <Chevron open={isOpen} />
              </ActionControl>

              {isOpen && (
                <div className="divide-y divide-[var(--share-line)] border-t border-[var(--share-line)]">
                  {items.map((item) => (
                    <VocabStudyWordCard key={item.word.id} item={item} completed={reviewByWord?.[item.word.id]} />
                  ))}
                </div>
              )}
            </Card>
          )
        })
      )}

      <p className="px-2 pb-2 text-[13px] leading-relaxed text-[var(--share-muted)]">
        시험에 나온 단어와 사전학습 단어장을 함께 보여드려요. 주차·지문·품사는 학습 범위에서 좁힐 수 있어요.
      </p>
    </>
  )
}
