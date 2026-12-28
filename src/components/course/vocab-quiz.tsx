import { NativeSelect } from '@/components/ui/native-select'
import { VocabResult } from './vocab-result'
import { RetryFocus } from './retry-focus'
import { ReviewWords } from './vocab-history'
import { WordCards } from './word-cards'
import type { ComponentProps } from 'react'
import { ActionForm } from './action-form'
import { vocabMistakes, retryChoices, roundStatus, type QuizRound } from '@/lib/course-vocab-quiz'

type Props = {dedicated?:boolean; rounds: QuizRound[]; fields: Record<string,string>; submitAction?: ComponentProps<typeof ActionForm>['submitAction']}

export function StudentVocabQuiz({rounds,fields,submitAction,dedicated=false}:Props) {
  const index = rounds.length - 1
  const round = rounds[index]
  if (!round) return <ActionForm submitAction={submitAction} fields={{...fields,op:'vocabStart'}} label="첫 시험 결과 확인">
    <p>첫 시험에서 체크한 오답만 4지선다로 다시 풉니다.</p>
  </ActionForm>
  const status = roundStatus(round,index)
  const title = index === 0 ? (round[0]?.paper?'첫 시험':'온라인시험') : index+'차 재시험'
  const cards = status==='open' && <WordCards key={index} title={title} fields={{...fields,op:'vocabSubmit'}} submitAction={submitAction}
    words={round.map(item=>({id:item.id,word:item.word,choices:retryChoices(item,rounds[0],index)}))}/>
  if (dedicated && status==='open') return cards
  if (dedicated && !round[0]?.paper && (status==='retry'||status==='passed')) {
    const wrong=round.filter(item=>item.verdict==='wrong')
    const right=round.filter(item=>item.verdict==='correct')
    return <VocabResult title={title} correct={right.length} total={round.length} passed={status==='passed'} wrong={wrong} right={right}>
      {status==='retry' && <ActionForm submitAction={submitAction} fields={{...fields,op:'vocabRetry'}} label={'남은 '+wrong.length+'개 다시 풀기'}/>}
    </VocabResult>
  }
  if (dedicated && status==='retry') return <ActionForm submitAction={submitAction} fields={{...fields,op:'vocabRetry'}} label={(index+1)+'차 재시험 · 오답 '+round.filter(item=>item.verdict==='wrong').length+'개 다시 풀기'}/>
  if (status === 'retry' || (status === 'open' && index > 0)) {
    const active = status === 'open'
    return <RetryFocus active={active} title={'오답 재시험 '+(active ? index : index+1)+'회'}>
      {active ? cards : <ActionForm submitAction={submitAction} fields={{...fields,op:'vocabRetry'}}
        label={'오답 '+round.filter(item=>item.verdict==='wrong').length+'개 재시험 시작'}/>}
    </RetryFocus>
  }
  if (status === 'open') return cards
  return <div className="grid gap-2 py-2"><h3 className="font-bold">{title} · {status==='review'?'조교 확인 중':status==='passed'?'통과':'재시험 대상'}</h3>
    <p>정답 {round.filter(item=>item.verdict==='correct').length} / {round.length}개
      {status==='review' && ' · 확인이 끝나면 최종 결과가 표시됩니다.'}</p>
    {round.filter(item=>item.verdict!=='correct').map(item=><p key={item.id}>{item.word} · 내 답 {item.answer || '미응답'} · {item.verdict==='review'?'확인 중':'오답'}</p>)}
    {status==='passed' && index>0 && <ReviewWords mistakes={vocabMistakes([],rounds,[]).filter(item=>item.completed)}/>}
  </div>
}

export function StaffVocabReview({rounds,fields,submitAction}:Props) {
  const round = rounds[rounds.length-1]
  if (!round?.some(item=>item.verdict==='review')) return null
  return <ActionForm submitAction={submitAction} fields={{...fields,op:'vocabReview'}} label="판정 저장">
    {round.filter(item=>item.verdict==='review').map(item=><label className="grid min-w-0 gap-3 rounded-[20px] border bg-background p-4" key={item.id}>
      <strong className="break-words text-2xl">{item.word}</strong><span className="text-sm text-muted-foreground">등록된 뜻 · {item.meaning || '미등록'}</span><span className="break-words rounded-xl bg-secondary p-3 font-bold">학생 답 · {item.answer}</span>
      <NativeSelect className="min-h-12 w-full rounded-xl border bg-background px-3 text-base" name={'decision-'+item.id} required defaultValue=""><option value="" disabled>판정 선택</option>
        <option value="correct">정답 인정</option><option value="wrong">오답</option></NativeSelect>
    </label>)}
  </ActionForm>
}
