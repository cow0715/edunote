'use client'
import {type DispatchMap} from '@/lib/notice-dashboard'
import { ChoiceInput } from '@/components/ui/interaction'
import {NativeSelect} from '@/components/ui/native-select'
import {useEffect,useState} from 'react'
import {Input} from '@/components/ui/input'
import {Button} from '@/components/ui/button'
import {noticePlan,type PlanMember} from '@/lib/notice-planning'
import {policy,timing,audienceName,type Rules} from '@/lib/notification-policy'
import {events,type Config} from '@/lib/notice-center'
import {planningRoster} from './notice-actions'

export function NoticeSchedule({dispatch,classes,base,settings={},initialClass}:{dispatch?:DispatchMap;classes:{id:string;name:string}[],base:Config,settings?:Rules,initialClass:string}){
  const [group,setGroup]=useState(initialClass)
  const [search,setSearch]=useState('')
  const [errors,setErrors]=useState(false)
  const [reload,setReload]=useState(0)
  const [members,setMembers]=useState<PlanMember[]|null>()
  const [time,setTime]=useState(()=>new Date())
  useEffect(()=>{
    let active=true
    planningRoster().then(rows=>{if(active){setMembers(rows);setTime(new Date())}}).catch(()=>{if(active)setMembers(null)})
    const timer=setInterval(()=>setTime(new Date()),60000)
    return ()=>{active=false;clearInterval(timer)}
  },[reload])
  const weekly=settings.weekly??policy('weekly')
  const preview={...base,quiet:false,weekday:weekly.weekday%7,rules:{...base.rules}}
  const roster=(members??[]).map(m=>({...m,guardians:m.guardians.filter(g=>weekly.audience==='both'||g.role===weekly.audience)}))
  for(const key of ['homework','vocab','absent','makeup','material','again','overdue','answer','weekly'] as const){
    const config=settings[key]??policy(key)
    preview.rules[key]={...base.rules[key],student:config.audience==='student',parent:config.audience!=='student',time:key==='weekly'?String(config.hour).padStart(2,'0')+':00':''}
  }
  preview.rules.check={...preview.rules.check,student:false,parent:false}
  const plan=noticePlan(classes.filter(c=>group==='all'||group===c.id),roster,preview,{},time,dispatch)
  const rules=new Map<string,{rule:typeof plan.conditional[number];groups:string[]}>()
  for(const rule of plan.conditional){
    if(rule.kind==='mock'||rule.kind==='check')continue
    const saved=settings[rule.kind]??policy(rule.kind)
    rule.audience=audienceName[saved.audience]
    rule.timing=timing(rule.kind,saved)
    rule.actual=dispatch?.[rule.kind]?.unavailable??(saved.paused?'중지됨':dispatch?.[rule.kind]?'사용 중':'설정 확인 필요')
    const key=rule.kind
    const existing=rules.get(key)
    if(existing)existing.groups.push(rule.group)
    else rules.set(key,{rule,groups:[rule.group]})
  }
  const rows=plan.scheduled.filter(r=>(!errors||r.status!=='연결 완료')&&[r.name,r.role,r.group,r.phone].join(' ').includes(search.trim()))
  const count=plan.scheduled.filter(r=>r.status!=='연결 완료').length
  return <section className="grid min-w-0 gap-4 text-sm">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h2 className="text-lg font-semibold">예상 일정 <span className="text-sm font-normal text-muted-foreground">저장된 설정 기준 · 한국 시간</span></h2>
      <NativeSelect aria-label="예정 목록 수업" className="min-h-11 max-w-full rounded-xl border bg-background px-3" value={group} onChange={e=>setGroup(e.target.value)}>
        <option value="all">전체 수업</option>{classes.map(g=><option key={g.id} value={g.id}>{g.name}</option>)}
      </NativeSelect>
    </div>
    <div className="rounded-panel bg-card p-5">
      <h3 className="text-lg font-semibold">전체 수업 학습 알림 · 사용 중 {plan.active}개</h3>
      {plan.channels.map(c=><div key={c.key} className="mt-3 grid items-center gap-1 border-t pt-3 md:grid-cols-2">
        <div><b>{c.key==='homework'?'숙제 미완료':c.key==='answer'?'질문 답변':'단어 재시험'}</b>
        <p className="text-muted-foreground">{c.key==='homework'?'숙제 미완료 시 학생 안내 · 재확인별 문구는 시안':c.key==='answer'?'강사가 첫 답변을 등록하면':'재시험 대상 확정 시'} · 학생만</p></div>
        <span className={c.active?'font-medium text-primary':'font-medium'}>{c.status}</span></div>)}
      <p className="mt-4 text-muted-foreground">이 화면에서 실제 예약이나 발송은 없어요. 발생 시 수강·인증 상태를 다시 확인해요. 가입·재인증 전 기록은 제외해요. 수업 필터는 명부만 바꿔요.</p>
      <details><summary className="cursor-pointer py-3 font-medium">출결 안내 기준</summary>
        등원은 인증된 보호자별로 학생 번호와 중복 번호를 제외해요. 정정은 기존 안내 대상 중 같은 번호로 자격이 유지된 보호자에게만 가능해요. 각 상태는 발송 설정에서 확인하세요.
      </details>
    </div>
    {!members?<div role="status">{members===null?'명부를 불러오지 못했어요.':'명부 확인 중…'} {members===null&&<Button variant="outline" onClick={()=>{setMembers(undefined);setReload(v=>v+1)}}>다시 시도</Button>}</div>:<>
      <div className="rounded-panel bg-card p-4">
        <h3 className="font-semibold">주간 학습 리포트 시뮬레이션 · 명부 {plan.scheduled.length}건</h3>
        <p className="mt-1 text-muted-foreground">{audienceName[weekly.audience]} · {timing('weekly',weekly)} · {dispatch?.weekly?.unavailable??(weekly.paused?'중지됨':'사용 중')} · 연락처와 연결 상태는 참고용이에요. 검색 결과 {rows.length}건</p>
        <div className="my-3 flex flex-wrap items-center gap-3">
          <Input className="min-h-11 max-w-xs" aria-label="예정 대상 검색" placeholder="학생 이름, 수업, 번호 뒷자리" value={search} onChange={e=>setSearch(e.target.value)}/>
          <label className="flex min-h-11 items-center gap-2"><ChoiceInput type="checkbox" checked={errors} onChange={e=>setErrors(e.target.checked)}/>연결 확인 필요 {count}건만</label>
        </div>
        <div className="max-h-96 overflow-y-auto">{rows.map(r=><div key={r.id} className="grid items-center gap-1 border-t py-3 md:grid-cols-[1.2fr_1fr_1fr]">
          <div><b>{r.name}</b> · {r.role}<p className="text-xs text-muted-foreground">{r.group}</p></div>
          <span>{r.time} 예상</span>
          <div>{r.phone} <span className={r.status==='연결 완료'?'text-muted-foreground':'font-semibold text-primary'}>{r.status}</span></div>
        </div>)}</div>
        {!rows.length&&<p className="py-4 text-center text-muted-foreground">{plan.scheduled.length?'조건에 맞는 명부 기록이 없습니다.':'주간 시뮬레이션 명부가 없습니다.'}</p>}
      </div>
      <div className="rounded-panel bg-card p-4">
        <h3 className="font-semibold">조건별 알림 · {rules.size}개 · 시뮬레이션</h3>
        <p className="my-2 text-xs text-muted-foreground">대상과 시간이 같은 수업을 묶어 표시합니다.</p>
        {Array.from(rules,([key,{rule:r,groups}])=><div key={key} className="grid items-start gap-1 border-t py-3 md:grid-cols-3">
          <div><b>{events[r.kind][0]}</b>
            {groups.length===1?<p className="text-xs text-muted-foreground">{groups[0]}</p>:
              <details className="text-muted-foreground">
                <summary className="cursor-pointer py-3 text-primary">{groups.length}개 수업</summary>
                <ul className="space-y-1">{groups.map((name,i)=><li key={i}>{name}</li>)}</ul>
              </details>}
          </div>
          <span><span className="block text-muted-foreground">{r.audience} · {r.timing}</span></span>
          <span className="font-medium">{r.actual}</span>
        </div>)}
        {!rules.size&&<p className="py-3 text-muted-foreground">표시할 시뮬레이션 조건이 없어요.</p>}
      </div>
    </>}
  </section>
}
