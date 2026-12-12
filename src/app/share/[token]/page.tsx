import Link from 'next/link'
import { Metadata } from 'next'
import { Suspense } from 'react'
import { createClient, createServiceClient } from '@/lib/supabase/server'
import { canViewShareByStudentId, resolveShareToken } from '@/lib/share-access'
import { studentAccount } from '@/lib/course-access'
import { CourseSummary, courseExamOverview, courseVocabHistory } from '@/components/course/course-summary'
import { VocabHistory } from '@/components/course/vocab-history'
import ShareClient from './share-client'

export async function generateMetadata(
  { params }: { params: Promise<{ token: string }> }
): Promise<Metadata> {
  const { token } = await params
  const supabase = await createClient()
  const { data } = await supabase
    .from('student')
    .select('name')
    .eq('share_token', token)
    .single()

  return {
    title: data?.name ? `${data.name} 학습 현황` : '학습 현황',
  }
}

export default async function SharePage({ params, searchParams }: { params: Promise<{ token: string }>; searchParams: Promise<{periodId?:string}> }) {
  const {token}=await params
  const found=await resolveShareToken<{id:string}>(createServiceClient(),token,'id')
  const id=found.status==='ok'&&await canViewShareByStudentId(createServiceClient(),found.student.id)?found.student.id:null
  const own=!!id&&await studentAccount()===id
  const {periodId}=await searchParams
  const overview=id ? await courseExamOverview(id,periodId) : undefined
  const history = id ? await courseVocabHistory(id,periodId) : []
  return (
    <Suspense fallback={null}>
      <ShareClient params={params} courseVocab={history.length ? {count:history.reduce((sum,h)=>sum+h.mistakes.length,0),panel:<VocabHistory entries={history} notes/>} : undefined} canSubmit={own || !overview} courseExam={overview} coursePanels={id && (overview || own) ? {
        home: <>{own && <Link href="/course/questions" className="flex min-h-12 items-center justify-between rounded-[20px] bg-[var(--share-card)] px-5 font-bold">내 질문 <span aria-hidden="true">›</span></Link>}<CourseSummary studentId={id} periodId={periodId} /></>,
        score: <><CourseSummary studentId={id} periodId={periodId} view="score" /><VocabHistory entries={history}/></>,
        analysis: <CourseSummary studentId={id} periodId={periodId} view="analysis" />,
        wrongnote: own ? <CourseSummary studentId={id} periodId={periodId} view="wrongnote" /> : <p>학생 계정으로 로그인하면 오답을 다시 풀 수 있어요.</p>,
      } : undefined} />
    </Suspense>
  )
}
