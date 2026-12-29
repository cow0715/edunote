'use client'
import { ChoiceInput } from '@/components/ui/interaction'
import {NativeSelect} from '@/components/ui/native-select'
import {useEffect,useState} from 'react'
import {Input} from '@/components/ui/input'
import {Button} from '@/components/ui/button'
import {noticePlan,type PlanMember} from '@/lib/notice-planning'
import {events,type Config,type Kind} from '@/lib/notice-center'
import {planningRoster} from './notice-actions'

export function NoticeSchedule({classes,base,overrides,triggers,initialClass}:{classes:{id:string;name:string}[],base:Config,overrides:Record<string,Config>,triggers:Record<Kind,string>,initialClass:string}){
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
  const plan=noticePlan(classes.filter(c=>group==='all'||group===c.id),members??[],base,overrides,time)
  const rules=new Map<string,{rule:typeof plan.conditional[number];groups:string[]}>()
  for(const rule of plan.conditional){
    const key=JSON.stringify([rule.kind,rule.audience,rule.timing])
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
    {!members?<div role="status">{members===null?'명부를 불러오지 못했어요.':'명부 확인 중…'} {members===null&&<Button variant="outline" onClick={()=>{setMembers(undefined);setReload(v=>v+1)}}>다시 시도</Button>}</div>:<>
      <div className="rounded-panel bg-card p-4">
        <h3 className="font-semibold">다음 주간 학습 리포트 · 대상 {plan.scheduled.length}건</h3>
        <div className="my-3 flex flex-wrap items-center gap-3">
          <Input className="min-h-11 max-w-xs" aria-label="예정 대상 검색" placeholder="학생 이름, 수업, 번호 뒷자리" value={search} onChange={e=>setSearch(e.target.value)}/>
          <label className="flex min-h-11 items-center gap-2"><ChoiceInput type="checkbox" checked={errors} onChange={e=>setErrors(e.target.checked)}/>연결 확인 필요 {count}건만</label>
        </div>
        <div className="max-h-96 overflow-y-auto">{rows.map(r=><div key={r.id} className="grid items-center gap-1 border-t py-3 md:grid-cols-[1.2fr_1fr_1fr]">
          <div><b>{r.name}</b> · {r.role}<p className="text-xs text-muted-foreground">{r.group}</p></div>
          <span>{r.time} 예상</span>
          <div>{r.phone} <span className={r.status==='연결 완료'?'text-muted-foreground':'font-semibold text-primary'}>{r.status}</span></div>
        </div>)}</div>
        {!rows.length&&<p className="py-4 text-center text-muted-foreground">{plan.scheduled.length?'조건에 맞는 대상이 없습니다.':'주간 리포트 대상이 없습니다.'}</p>}
      </div>
      <div className="rounded-panel bg-card p-4">
        <h3 className="font-semibold">조건별 알림 · {rules.size}개</h3>
        <p className="my-2 text-xs text-muted-foreground">대상과 시간이 같은 수업을 묶어 표시합니다.</p>
        {Array.from(rules,([key,{rule:r,groups}])=><div key={key} className="grid items-start gap-1 border-t py-3 md:grid-cols-3">
          <div><b>{events[r.kind][0]}</b>
            {groups.length===1?<p className="text-xs text-muted-foreground">{groups[0]}</p>:
              <details className="text-muted-foreground">
                <summary className="cursor-pointer py-3 text-primary">{groups.length}개 수업</summary>
                <ul className="space-y-1">{groups.map((name,i)=><li key={i}>{name}</li>)}</ul>
              </details>}
          </div>
          <span>{triggers[r.kind]} · {r.audience}</span><span>{r.timing}</span>
        </div>)}
        {!rules.size&&<p className="py-3 text-muted-foreground">사용 중인 조건별 알림이 없습니다.</p>}
      </div>
    </>}
  </section>
}
