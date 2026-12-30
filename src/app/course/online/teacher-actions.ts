'use server'

import { randomUUID } from 'node:crypto'
import { VOCAB_GRADING_RULES } from '@/lib/prompts'
import { after } from 'next/server'
import { z } from 'zod'
import { createServiceClient } from '@/lib/supabase/service'
import { aiReady,prepare,audit } from './ai'
import { grade,exam,source,isOpen,paper,now } from './service'
import { delivery,roster,send } from './notice'
import { conflicts,problem,type Mode,type Item } from './model'

export async function viewExam(testId:string){
  const test=await exam(testId)
  const saved=await paper(testId)
  const members=saved?.published_at?await roster(test):[]
  return {paper:saved,open:isOpen(test),title:test.title,ai:aiReady(),delivery:!!(await delivery()),
    members:members.map(m=>({id:m.id,name:m.name,canSend:m.canSend,status:String(m.status),state:m.state,score:m.score}))}
}

type Command={op:'discard'}|{op:'prepare';mode:Mode}|{op:'review';items:Item[];redo:number[]}|{op:'publish';acceptFamilies:boolean}|{op:'send';targets:string[]}|{op:'retry';student:string}
const changes=z.array(z.object({answer:z.string().trim().min(1).max(120),options:z.array(z.string().trim().min(1).max(120)).max(5),why:z.string().trim().max(350)}))
export async function manageExam(testId:string,revision:string|null,cmd:Command){
  const test=await exam(testId)
  const saved=await paper(testId)
  const db=createServiceClient()
  if((saved?.revision??null)!==revision)return '다른 화면에서 변경됐어요. 새로고침하세요.'
  if(saved?.published_at){
    if(cmd.op==='send'){
      const ids=z.array(z.string().uuid()).min(1).max(100).parse(cmd.targets)
      if(!(await delivery())||!isOpen(test))return '알림톡 설정과 시험 공개 기간을 확인하세요.'
      await send(test,ids)
      return '발송 처리를 마쳤어요. 아래 학생별 접수 상태를 확인하세요.'
    }
    if(cmd.op==='retry'&&(await roster(test)).some(m=>m.id===cmd.student&&m.state==='failed')){
      after(()=>grade(testId,cmd.student,true))
      return '저장된 답안으로 채점을 다시 요청했어요.'
    }
    return '이미 공개한 시험이에요.'
  }
  const submitted=await db.from('course_vocab_check').select('test_id').eq('test_id',testId).limit(1)
  if(submitted.error||submitted.data.length)return '이미 첫 시험 기록이 있어 온라인으로 전환할 수 없어요.'
  const table=()=>db.from('course_online_vocab')
  if(cmd.op==='discard'&&saved){
    const dropped=await table().delete().eq('test_id',testId).eq('revision',saved.revision).is('published_at',null).select('test_id').single()
    return dropped.error?'초안이 변경됐어요. 다시 확인하세요.':'온라인 초안을 취소했어요. 기존 종이 시험지는 유지됩니다.'
  }
  if(cmd.op==='publish'&&saved){
    const live=await source(test)
    if(live.length!==saved.items.length||live.some((q,i)=>q.id!==saved.items[i].id||q.original!==saved.items[i].original||q.prompt!==saved.items[i].prompt))return '단어장이 달라졌어요. 시험지를 다시 만들어 주세요.'
    if(saved.items.some(q=>problem(q,saved.mode)||!q.retryMeaning.trim()))return '문항과 정답을 모두 확인하세요.'
    if(!aiReady()&&saved.items.some(q=>!q.options.length&&q.source!=='example'))return '주관식 채점에 필요한 GPT 설정이 없습니다.'
    if(conflicts(saved.items).length&&cmd.acceptFamilies!==true)return '같은 어근의 문항을 확인하세요.'
    let gradingRules:string|null=null
    if(saved.mode==='written'){
      const rules=await db.from('prompts').select('content').eq('key','vocab_grading_rules').maybeSingle()
      if(rules.error)return '채점 기준을 불러오지 못했어요. 다시 확인하세요.'
      gradingRules=rules.data?.content?.trim()||VOCAB_GRADING_RULES
    }
    const r=await table().update({published_at:now(),revision:randomUUID(),grading_rules:gradingRules}).eq('test_id',testId).eq('revision',saved.revision).is('published_at',null).select().single()
    return r.error?'공개하지 못했어요. 기존 제출과 시험지 변경 여부를 확인하세요.':'온라인 시험을 공개했어요. 알림톡은 대상 확인 후 발송하세요.'
  }
  if(cmd.op!=='prepare'&&cmd.op!=='review')return '요청을 확인하세요.'
  const mode=cmd.op==='prepare'?z.enum(['written','choice']).parse(cmd.mode):saved?.mode
  if(!mode)return '시험 구성을 먼저 저장해 주세요.'
  const items=await source(test)
  const missing=items.findIndex(q=>!q.original||!q.retryMeaning)
  if(missing>=0)return (missing+1)+'번의 뜻 또는 원문이 없어요. 단어장을 보완한 뒤 시험 구성을 다시 저장해 주세요.'
  const first=cmd.op==='prepare'
  const redo=first?items.map((_,i)=>i):[...new Set(z.array(z.number().int().min(0).max(items.length-1)).max(items.length).parse(cmd.redo))]
  if(!first){
    const parsed=changes.length(items.length).safeParse(cmd.items)
    if(!parsed.success)return '빈 정답이나 보기, 해설 길이를 확인하세요.'
    const edits=parsed.data
    if(!saved||items.length!==saved.items.length||items.some((q,i)=>q.id!==saved.items[i].id||q.original!==saved.items[i].original||q.prompt!==saved.items[i].prompt))return '원본이 변경됐어요. 구성을 다시 만들어 주세요.'
    edits.forEach((edit,i)=>{
      const q=items[i]
      if(q.source!=='example_choice'&&q.source!=='example')q.answer=edit.answer
      if(mode==='choice'&&q.source!=='example_choice')q.options=edit.options
      q.why=edit.why
      q.issue=saved.items[i].issue
    })
  }
  try{
    if(redo.length)await prepare(items,mode,redo)
    await audit(items,mode)
    const failed=items.flatMap((q,i)=>q.issue&&q.source!=='example_choice'?[i]:[])
    if(first&&failed.length){
      await prepare(items,mode,failed)
      await audit(items,mode)
    }
  }catch{return 'AI 작업이 완료되지 않아 새 구성을 저장하지 않았어요. 설정과 사용량을 확인하세요.'}
  for(const q of items)if(!['example','example_choice'].includes(q.source))q.retryMeaning=q.answer
  const row={test_id:testId,mode,items,revision:randomUUID()}
  const r=saved?await table().update(row).eq('test_id',testId).eq('revision',saved.revision).is('published_at',null).select().single():await table().insert(row)
  if(r.error)return '저장하지 못했어요. 시험지 변경 또는 기존 응시 기록을 확인하세요.'
  return items.some(q=>problem(q,mode))?'수정이 필요한 문항이 있어요.':'검수가 끝났어요. 최종 문항을 확인한 후 공개하세요.'
}
