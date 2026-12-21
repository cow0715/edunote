import { notFound } from 'next/navigation'
import { TaskLine, WeeklyCard } from '@/components/course/course-summary'
import { Preview } from './preview'

export default async function Roles({searchParams}:{searchParams:Promise<{role?:string}>}){
  if(process.env.NODE_ENV!=='development')notFound()
  const {role}=await searchParams
  const previewStyle=<style>{`nextjs-portal {display:none} html {scrollbar-width:none} @media(max-width:675px){.role-pair{zoom:calc(100vw / 786px);width:786px}}`}</style>
  if(role!=='student'&&role!=='parent')return <main className="role-pair mx-auto grid max-w-[840px] grid-cols-2 gap-3 bg-[var(--share-box)] p-3">
    {previewStyle}
    {(['student','parent'] as const).map(item=><section key={item} className="min-w-0">
      <h2 className="mb-2 text-center text-sm font-bold">{item==='student'?'학생':'학부모'} · 홈 미리보기</h2>
      <div className="overflow-hidden rounded-[20px] bg-[var(--share-canvas)]">
        <iframe title={item==='student'?'내 수업':'학부모 리포트'} src={'?role='+item} className="block h-[calc(100dvh-68px)] w-full border-0"/>
      </div>
    </section>)}
  </main>
  const own=role==='student'
  const week={id:'w',week_number:4,start_date:'2026-09-25',class_id:'demo'}
  return <Preview audience={role}>{previewStyle}<WeeklyCard own={own} all={false} studentHome={own} guardianHome={!own}
    extra={false} started={[week]} past={[]} overview={{attendance:[{class_id:'demo',date:week.start_date,status:'present'}]}}
    thisWeek={[
      {id:'mock',week:'w',pending:false,status:'done',name:'모의고사',body:
        <TaskLine name="모의고사" detail="하프 모의고사 4회" indicator={own||undefined} value="46 / 50점" note="재시험 통과"/>},
      {id:'word',week:'w',pending:true,status:'retry',name:'단어시험',body:<>
        <TaskLine name="단어시험" detail="Day 16–20" indicator={own?false:undefined} value="47 / 50개" note={own?'오답 3개':'재시험 대기'} warn/>
        {own&&<button type="button" className="mt-2 min-h-12 w-full rounded-xl bg-primary text-sm font-bold text-primary-foreground">단어 1차 재시험 시작</button>}
      </>},
      {id:'work',week:'w',pending:false,status:'done',name:'숙제',body:
        <TaskLine name="숙제" indicator={own||undefined} value="5 / 5 완료" note=""/>},
    ]}/></Preview>
}
