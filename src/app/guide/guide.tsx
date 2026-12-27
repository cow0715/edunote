'use client'

import { useEffect, useState, useSyncExternalStore } from 'react'
import { ChevronRight, GraduationCap, Users } from 'lucide-react'
import { ShareReport } from '@/app/share/[token]/share-client'
import { Segmented } from '@/app/share/[token]/share-ui'
import type { TabId } from '@/app/share/[token]/share-types'
import { CourseExamRecords } from '@/components/course/course-exam-records'
import { CourseTypeAnalysis, CourseWrongNote } from '@/components/course/course-type-analysis'
import { LessonMaterials, WeekContent } from '@/components/course/course-records'
import { LearningNavigation } from '@/components/course/learning-link'
import { VocabHistory } from '@/components/course/vocab-history'
import { pendingMock, type MockRound } from '@/lib/mock-retries'
import { GuideBoard } from './guide-board'
import { GuideJoin } from './guide-join'
import { GuideQuestions, initialQuestions } from './guide-questions'
import { GuideWeekly } from './guide-weekly'
import { GuideHomework } from './guide-homework'
import { GuideRetry, GuideStudy } from './study'
import { current, exams, history, latest, metrics, questions, report, vocabHistory, weeks } from './learning'

const roles = [
  {value:'student', label:<><GraduationCap size={18} aria-hidden/>학생용</>},
  {value:'parent', label:<><Users size={17} aria-hidden/>학부모용</>},
]
const studentTabs: TabId[] = ['menu','home','score','analysis','attendance','lessons','vocab','wrongnote']
const parentTabs: TabId[] = ['home','score','analysis','attendance']
const reviewByWord: Record<string,boolean> = {}
for (const item of vocabHistory[0].mistakes) {
  const word = report.vocabWords.find(row=>row.english_word===item.word && row.correct_answer===item.meaning)
  if (word) reviewByWord[word.id] = item.completed
}

function subscribe(callback: () => void) {
  window.addEventListener('hashchange',callback)
  return () => window.removeEventListener('hashchange',callback)
}

function Lessons() {
  return <section className="grid gap-3 rounded-[20px] bg-[var(--share-card)] p-5">
    <h2 className="font-extrabold">주차별 수업 자료</h2>
    <LessonMaterials>
      {weeks.map(({value}) => <WeekContent key={value} id={value}>
        <div className="grid gap-2 text-[13px] text-[var(--share-body2)] [&>a]:rounded-xl [&>a]:bg-[var(--share-box-on-card)] [&>a]:p-3 [&>a]:text-[var(--share-blue-deep)] [&>details]:rounded-xl [&>details]:bg-[var(--share-box-on-card)] [&>details]:px-3 [&_summary]:min-h-12 [&_summary]:cursor-pointer [&_summary]:content-center">
          <b>{value}주차</b>
          <a href="#student/resources" className="flex min-h-11 items-center justify-between gap-3 text-sm font-semibold">
            <span>수업 자료 · {history[Number(value)-1].topic}</span><ChevronRight aria-hidden size={16}/>
          </a>
        </div>
      </WeekContent>)}
    </LessonMaterials>
  </section>
}

// Always resolve to the in-page walkthrough, including unknown or new destinations.
function destination(href: string, tab: TabId, parent: boolean) {
  if (parent) return '#parent/home'
  const url = new URL(href, 'https://guide.invalid')
  if (url.pathname === '/course/account') return '#student/join'
  if (url.pathname === '/course/questions') {
    const q = questions.find(item=>String(item.number)===url.searchParams.get('number'))
    const week = weeks.find(row=>row.value === url.searchParams.get('weekId'))
    return '#student/questions'+(q ? '?number='+q.number : week ? '?week='+week.value : '')
  }
  if (url.pathname === '/course/task/omr/'+latest.exam.id) return '#student/practice'
  const type = url.pathname === '/course/practice/type' && url.searchParams.get('type')
  const q = questions.find(item => type ? item.type === type :
    url.pathname === '/course/review/'+latest.exam.id+'/'+item.number)
  if (q) {
    const search = new URLSearchParams({review:String(q.number)})
    const mode = type ? 'type' : url.searchParams.get('practice')
    if (mode) search.set('practice',mode)
    return '#student/'+tab+'?'+search
  }
  return '#student/home'
}

export function Guide() {
  const fragment = useSyncExternalStore(subscribe, () => window.location.hash.slice(1), () => null)
  const [path, search] = (fragment ?? '').split('?')
  const [role, section] = path.split('/')
  const parent = role === 'parent'
  const audience = parent ? 'parent' : 'student'
  const tab = (parent ? parentTabs : studentTabs).find(key=>key===section) ?? 'home'
  const query = new URLSearchParams(search)
  const standalone = query.get('view') === 'screen'
  const [questionRows,setQuestions] = useState(initialQuestions)
  const [rounds,setRounds] = useState<MockRound[]>([])
  const left = pendingMock(latest.items,latest.answers,rounds)
  const results = exams.map((exam,i)=>i===current ? {...exam,rounds} : exam)
  const move = (target:string) => { window.location.hash = audience+'/'+target }
  useEffect(()=>{ window.scrollTo(0,0) },[path])

  if (fragment === null) return <main aria-busy="true" aria-label="수업 화면 불러오는 중" className="min-h-dvh bg-[var(--share-canvas)]"/>
  if (section === 'join') return <GuideJoin parent={parent} standalone={standalone}/>
  if (section === 'resources') return <GuideBoard parent={parent} resources/>
  if (!parent && section === 'questions') {
    const q = questions.find(item=>String(item.number)===query.get('number'))
    return <GuideQuestions key={search} rows={questionRows} onAdd={row=>setQuestions(prev=>[row,...prev])}
      weekId={weeks.find(row=>row.value===query.get('week'))?.value} source={q ? '모의고사 '+q.number+'번' : undefined}/>
  }
  const progress = {left:left.length, roundCount:rounds.length}
  return <LearningNavigation.Provider value={{resolve:href=>destination(href,tab,parent), close:()=>move(tab)}}>
    {!parent && section === 'practice'
      ? <GuideRetry left={left} rounds={rounds} onSubmit={setRounds}/>
      : <>
        {!standalone && <nav aria-label="체험 메뉴" className="mx-auto flex w-full max-w-[430px] flex-wrap items-center gap-x-3 gap-y-1 border-b border-[var(--share-line)] px-4 pb-2 pt-[max(8px,env(safe-area-inset-top))]">
          <div className="min-w-[min(100%,13rem)] flex-1 [&>div]:w-full [&_button]:flex [&_button]:min-h-11 [&_button]:items-center [&_button]:justify-center [&_button]:gap-1 [&_button]:px-1 [&_button]:text-sm">
            <Segmented equalWidth options={roles} value={audience}
              onChange={key=>{ if (key !== audience) window.location.hash = key+'/home' }}/>
          </div>
          <a href={'#'+audience+'/join'} className="ml-auto inline-flex min-h-11 shrink-0 items-center gap-1 text-sm font-semibold text-[var(--share-blue-deep)]">가입 화면<ChevronRight size={15} aria-hidden/></a>
        </nav>}
        <ShareReport key={audience} audience={audience} token="guide" data={report} historyAllData={report}
          activeTab={tab} onTabChange={move} onResources={()=>move('resources')}
          rates={{homework:Math.round(100*history.filter(w=>w.homework===5).length/history.length),vocab:100}}
          selectedPeriodId={null} onSelectPeriod={()=>{}}
          portalHome={{
            readerKey:'', allowAuto:false, weeks, metrics,
            secondary:<GuideBoard parent={parent}/>,
            pendingExams:!parent && <GuideWeekly parent={false} all {...progress}/>,
            footer:!standalone && <p className="text-center text-xs text-[var(--share-muted)] md:col-span-2">체험 기록은 새로고침하면 초기화돼요.</p>,
          }}
          courseExam={{wrong:results.reduce((n,r)=>n+r.result.wrong.length,0),weekIds:report.weeks.map(w=>w.id)}}
          courseVocab={parent ? undefined : {reviewByWord, count:vocabHistory.reduce((n,v)=>n+v.mistakes.length,0),
            panel:<VocabHistory entries={vocabHistory} notes/>}}
          coursePanels={{
            home:<GuideWeekly parent={parent} {...progress}/>,
            lessons:!parent && <><GuideHomework parent={false} questions={questionRows}/><Lessons/></>,
            score:<>
              <CourseExamRecords chronological={results} weeks={report.weeks} own={!parent}/>
              <VocabHistory entries={parent ? vocabHistory.map(row=>({...row, mistakes:[],showWords:false})) : vocabHistory}/>
              {parent && <GuideHomework parent/>}
            </>,
            analysis:<CourseTypeAnalysis results={results} parent={parent}/>,
            wrongnote:!parent && <CourseWrongNote results={[...results].reverse()}/>,
          }}/>
        {!parent && <GuideStudy key={search} query={query}/>}
      </>}
  </LearningNavigation.Provider>
}
