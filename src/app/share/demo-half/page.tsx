import { courseTypeLabel } from '@/lib/course-domain-scores'
import { CoursePractice } from "@/components/course/course-practice"
import { PackagePractice, packageQuestions } from "@/components/course/package-practice"
import { CourseTypeAnalysis, CourseWrongNote } from '@/components/course/course-type-analysis'
import { readFile } from 'node:fs/promises'
import path from 'node:path'
import Link from 'next/link'
import { cookies, headers } from 'next/headers'
import { notFound,redirect } from 'next/navigation'
import { parseCoursePackage } from '@/lib/course-package'
import { gradeCourseAttempt,validCourseAnswers } from '@/lib/course-exam'
import { StudentOmr } from '@/components/course/student-omr'
import { PackageReview } from '@/components/course/package-review'
import { DemoShell } from './shell'

const url='/share/demo-half'
const cookie='edunote_half_demo'
async function localOnly(){
  if(process.env.NODE_ENV!=='development'||!['localhost','127.0.0.1'].includes(((await headers()).get('host')??'').split(':')[0])) notFound()
}
async function submit(_: {ok:boolean;message:string},form:FormData){
  'use server'
  await localOnly()
  const answers:unknown=JSON.parse(String(form.get('answers')))
  if(!validCourseAnswers(answers,12))return {ok:false,message:'12문항 답안을 확인해 주세요.'}
  const jar=await cookies()
  if(!jar.has(cookie))jar.set(cookie,JSON.stringify(answers),{httpOnly:true,sameSite:'strict',path:url})
  return {ok:true,message:'제출 완료'}
}
async function restart(){
  'use server'
  await localOnly()
  ;(await cookies()).set(cookie,'',{path:url,maxAge:0})
  redirect(url)
}
export default async function DemoPage({searchParams}:{searchParams:Promise<{seat?:string;practice?:string;view?:string;omr?:string;sample?:string;type?:string;paper?:string}>}){
  await localOnly()
  const raw=await readFile(path.join(process.cwd(),'tmp/course-demo/data.json'),'utf8').catch(()=>notFound())
  const pkg=parseCoursePackage(JSON.parse(raw))
  const multi=(await searchParams).sample==='trend'
  const sample=multi || (await searchParams).sample==='review'
  const sampleParam=multi?'sample=trend':sample?'sample=review':''
  const reviewHref=(n:number)=>url+'?seat='+n+(sampleParam?'&'+sampleParam:'')
  const answers:unknown=sample ? pkg.keys.map((item,i)=>i%3===0?0:item.answer) : JSON.parse((await cookies()).get(cookie)?.value||'null')
  const samples=multi?[2,1].map(offset=>({
    exam:{id:'sample-'+offset,title:'연습 모의고사 · 예시 '+(3-offset)+'회',package_name:pkg.material.name},items:pkg.keys,
    result:gradeCourseAttempt(pkg.keys,pkg.keys.map((item,i)=>(i+offset)%4===0||i===3?0:item.answer))
  })):[]
  const latest=validCourseAnswers(answers,12)?gradeCourseAttempt(pkg.keys,answers):null
  const requestedPaper=(await searchParams).paper
  const samplePaper=samples.find(row=>row.exam.id===requestedPaper)
  if(requestedPaper && !samplePaper) notFound()
  const result=samplePaper?.result??latest
  const {view,omr}=await searchParams
  const parent=view==='parent'
  const seat=parent?0:Number((await searchParams).seat)
  if(omr && !parent && !result) return <main className="mx-auto grid max-w-[430px] gap-4 p-4 md:max-w-[800px]"><Link href={url}>‹ 홈으로</Link><h1 className="text-xl font-extrabold">{pkg.material.title} · OMR</h1><StudentOmr id="demo" exam={pkg.material.name} weekId="demo" classId="demo" size={12} submitAction={submit}/><Link href={url} className="min-h-11 text-center font-bold">홈으로 돌아가기</Link></main>
  const wrong=result?.wrong.find(q=>q.number===seat)
  const practice=(await searchParams).practice
  const results=latest?[...samples,{exam:{id:'demo',title:pkg.material.title,package_name:pkg.material.name},items:pkg.keys,result:latest}]:[]
  const fallback=url+(sample?'?'+sampleParam:'')
  if(practice==='type-set'){
    if(parent) notFound()
    const {type}=await searchParams
    const questions=results.flatMap(({exam,result})=>packageQuestions({items:pkg.items,tokens:pkg.tokens,assets:{},textStyles:pkg.textStyles,
      wrong:result.wrong.filter(q=>courseTypeLabel(q.type)===courseTypeLabel(type ?? ''))},exam))
    if(!questions.length) notFound()
    return <CoursePractice questions={questions} fallback={fallback}/>
  }
  if(wrong && result && (practice==='one'||practice==='all'||practice==='type')) return <PackagePractice items={pkg.items} tokens={pkg.tokens} assets={{}} textStyles={pkg.textStyles}
    wrong={practice==='all'?result.wrong:practice==='type'?result.wrong.filter(q=>courseTypeLabel(q.type)===courseTypeLabel(wrong.type)):[wrong]} fallback={sample?url+'?'+sampleParam:url}/>
  const retry=!sample && <form action={restart}><button className="min-h-11 underline">체험 OMR 초기화</button></form>
  if(wrong)return <main className="mx-auto grid max-w-[540px] gap-4 p-4"><Link href={url}>← 내 수업</Link>
    <header><h1 className="text-xl font-bold">{pkg.material.title} · {seat}번</h1><p>{wrong.type} · 내 답 {wrong.selected||'미응답'} · 정답 {wrong.answer} · {pkg.keys[seat-1].points}점</p></header>
    <Link className="min-h-11 underline" href={reviewHref(seat)+'&practice=one'}>이 문제 다시 풀기</Link>
    <PackageReview mine={wrong.selected || null} showOwnAnswer={false} textStyles={pkg.textStyles} question={pkg.items[seat-1]} tokens={pkg.tokens} assets={{}}/>{retry}</main>
  const card="grid gap-3 rounded-[20px] bg-[var(--share-card)] p-5"
  return <DemoShell initialTab={sample?'analysis':'home'} parent={parent} submitted={!!result} wrongCount={result?.wrong.length ?? 0} score={result && <p>{pkg.material.title} · {result.score}/{result.total}점</p>} analysis={result && <section className={card}><h2 className="font-extrabold">모의고사 학습 분석</h2>
    {sample && <Link href={url+(multi?'?sample=review':'?sample=trend')} className="text-sm text-[var(--share-blue)]">{multi?'3회 예시 · 첫 회차 보기':'3회 누적 예시 보기'}</Link>}
    <CourseTypeAnalysis parent={parent} typePracticeHref={parent?undefined:type=>url+'?'+new URLSearchParams({...(sample?{sample:multi?'trend':'review'}:{}),practice:'type-set',type})} results={results}
      /></section>} home={result?<p>{pkg.material.title} · {result.score}/{result.total}점</p>:parent?<p>하프 A형 1회 · 미제출</p>:<Link className="flex min-h-11 items-center justify-between rounded-xl bg-[var(--share-box-on-card)] px-3 text-sm font-bold text-[var(--share-blue-deep)]" href={url+'?omr=1'}>하프 A형 1회 · 12문항 <span>OMR 열기 ›</span></Link>}
    wrong={parent?<p>모의고사 오답 {result?.wrong.length??0}문항</p>:result?<CourseWrongNote results={[{exam:{id:'demo',title:pkg.material.title,package_name:pkg.material.name}, result}]} reviewHref={reviewHref}/>:<p className={card}>OMR을 제출하면 틀린 문항이 여기에 모여요.</p>}/>
}
