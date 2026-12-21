'use client'
import { useSyncExternalStore, useState, type ReactNode } from 'react'
import { Card } from '../[token]/share-components'
import { ShareReport } from '../[token]/share-client'
import { VocabHistory } from '@/components/course/vocab-history'
import { WordCards } from '@/components/course/word-cards'
import { paperResult, gradeQuizAnswer, retryRound, retryChoices, roundStatus, vocabMistakes, type QuizRound } from '@/lib/course-vocab-quiz'
import { previewData, words } from './preview-data'


const card = 'grid gap-2 rounded-[20px] bg-[var(--share-card)] p-4'
const action = 'flex min-h-11 items-center justify-between rounded-xl bg-[var(--share-box-on-card)] px-3 text-left text-sm font-bold text-[var(--share-blue-deep)]'

const storeKey = 'demo-half-paper-retries-v1'
function subscribe(update:()=>void) {
  window.addEventListener('storage',update)
  return ()=>window.removeEventListener('storage',update)
}

export function DemoShell({home,wrong,analysis,score,wrongCount,parent,submitted,initialTab}:{initialTab:"analysis"|"home";score:ReactNode;wrongCount:number;home:ReactNode;wrong:ReactNode;analysis:ReactNode;parent:boolean;submitted:boolean}) {
  const [period,setPeriod] = useState<string|null>('winter')
  const [testing,setTesting] = useState(false)
  const saved = useSyncExternalStore(subscribe,()=>localStorage.getItem(storeKey),()=>null)
  const rounds:QuizRound[] = saved ? JSON.parse(saved) : []
  const latest = rounds[rounds.length-1]
  const status = latest ? roundStatus(latest,rounds.length-1) : 'paper'
  const marks=(rounds[0]??[]).map(w=>({id:w.id,missed:w.verdict==='wrong'}))
  const pending = latest && status==='retry' ? retryRound(latest,rounds.length-1) : []
  const entry = {id:'w3',week:4,title:'4주차 필수 어휘',marks,rounds,mistakes:vocabMistakes(marks,rounds,words)}
  const remaining = Number(status==='retry'||status==='paper')+Number(!submitted)
  if (testing && status==='paper') return <main className="mx-auto grid max-w-[430px] gap-4 p-4">
    <button className={action} onClick={()=>setTesting(false)}>‹ 홈으로</button>
    <h1 className="text-xl font-extrabold">종이 단어시험 오답 체크</h1>
    <form className={card} onSubmit={event=>{
      event.preventDefault()
      const missed=new Set(new FormData(event.currentTarget).getAll('missed'))
      const paper=paperResult(words,words.map(w=>({id:w.id,missed:missed.has(w.id)})))
      localStorage.setItem(storeKey,JSON.stringify([paper]))
      window.location.reload()
    }}>
      <fieldset><legend>종이에 한글 뜻을 쓴 뒤 틀린 번호만 체크하세요. 모두 맞혔다면 바로 저장하세요.</legend>
        {words.map((w,i)=><label key={w.id} className="flex min-h-12 items-center gap-3"><input name="missed" type="checkbox" value={w.id}/>{i+1}번 · {w.word}</label>)}</fieldset>
      <button className={action}>첫 시험 결과 저장</button>
    </form></main>
  if (testing && status === 'retry') return <main className="mx-auto grid min-h-dvh max-w-[430px] content-start gap-5 px-4 py-5">
    <button className={action} onClick={()=>setTesting(false)}>‹ 홈으로</button>
    <WordCards title="4주차 단어 재시험" words={pending.map(word=>({...word,choices:retryChoices(word,rounds[0],rounds.length)}))} fields={{}} submitAction={async (_,form)=>{
      const next=pending.map(word=>gradeQuizAnswer(word,rounds[0],rounds.length,form))
      localStorage.setItem(storeKey,JSON.stringify([...rounds,next]))
      window.location.reload()
      setTesting(false)
      return {ok:true,message:'제출 완료'}
    }}/>
  </main>
  return <ShareReport initialTab={initialTab} token="demo-half" data={previewData} historyAllData={previewData} selectedPeriodId={period} onSelectPeriod={setPeriod}
    courseExam={{wrong:wrongCount,weekIds:previewData.weeks.map(w=>w.id)}} courseVocab={{count:entry.mistakes.length,panel:<VocabHistory entries={latest?[entry]:[]} notes/>}}
    coursePanels={{home:<Card title={parent?'이번 주 진행 상황':'이번 주 할 일'} aside={(!parent?'':'남은 할 일 ')+remaining+'개'}><div className="grid gap-3 text-sm">
      {!parent && status==='paper'?<button className={action} onClick={()=>setTesting(true)}>첫 시험 오답 체크 ›</button>:!parent&&status==='retry'?<button className={action} onClick={()=>setTesting(true)}>단어 재시험 · 오답 {pending.length}개 <span>시작 ›</span></button>:<p>단어 재시험 · {status==='passed'?'통과':status==='review'?'조교 확인 중':status==='paper'?'첫 시험 오답 체크 전':'재시험 대상'}</p>}
      {home}</div></Card>, wrongnote:wrong, analysis:analysis||<p className={card}>모의고사 제출 후 유형별 정답과 오답을 확인할 수 있어요.</p>,
      score:<>{score}<VocabHistory entries={latest?[entry]:[]}/></>}}/>
}
