import type {DispatchMap} from './notice-dashboard'
import {videoTemplate} from './talk-destinations'
import {events,kinds,plannedTime,type Config,type Member} from './notice-center'
import {listItems,presets,talkSample,type TalkKey} from './talk-presets'
import type {Version} from './talk-review'

export function fieldsFor(key:TalkKey){
  const p=presets[key]
  const text=[p.body,...(p.items??[]).map(item=>item[1])].join(' ')
  return Array.from(new Set(Array.from(text.matchAll(/#\{([^}]+)\}/g),m=>m[1])))
}

export function preflight(key:TalkKey,copy:Version['copy'],category:string,hasImage:boolean,hasOrigin:boolean){
  const issues:string[]=[]
  const {content,title,format,button,url}=copy
  if(!content.trim())issues.push('본문을 입력하세요.')
  if(content.length>1000||talkSample(content).length>1000)issues.push('예시 값 적용 후 본문을 1,000자 이내로 줄이세요.')
  const fields=fieldsFor(key)
  const source=[content,title,...(format==='list'?listItems(key,copy.listLabels).map(([,value])=>value):[])].join('\n')
  const remaining=source.replace(/#\{([^{}\n]+)\}/g,(_,name:string)=>{
    if(!fields.includes(name))issues.push('이 알림에서 지원하지 않는 변수 · '+name)
    return ''
  })
  if(/[{}]|＃\{/.test(remaining))issues.push('변수 표기를 확인하세요. 예시 #{학생명}')
  if(format==='title'&&!title.trim())issues.push('강조 제목을 입력하세요.')
  if(format==='list'&&!listItems(key,copy.listLabels).length)issues.push('목록 항목이 있는 유형을 선택하세요.')
  if(format==='image'&&!hasImage)issues.push('문구 수정에서 이미지를 첨부하고 저장하세요.')
  if(/[{}]/.test(button))issues.push('버튼 이름에는 변수를 사용할 수 없어요.')
  if(button.length>14||button&&!button.trim())issues.push('버튼 이름은 1~14자로 입력하세요.')
  if(button||url){
    if(!button||!url)issues.push('버튼 이름과 주소를 모두 입력하세요.')
    else if(url==='#{이동경로}'){
      if(!hasOrigin)issues.push('자동 연결용 HTTPS 서비스 주소 설정이 필요합니다.')
    }else if(!(key==='makeup'&&url===videoTemplate)){
      try{
        const parsed=new URL(url)
        if(parsed.protocol!=='https:'||parsed.username||parsed.password||/[{}\s]/.test(url))throw Error()
      }catch{issues.push('버튼 주소를 올바른 HTTPS 주소로 수정하세요.')}
    }
  }
  if(!/^\d{6}$/.test(category))issues.push('실제 SOLAPI 카테고리를 선택하세요.')
  return [...new Set(issues)]
}

export function validOrigin(value:string){
  try{
    const url=new URL(value)
    return url.protocol==='https:'&&url.origin===value&&!['localhost','127.0.0.1','[::1]'].includes(url.hostname)
  }catch{return false}
}

export type PlanMember=Pick<Member,'id'|'name'|'classIds'|'phone'|'status'|'guardians'>
export function noticePlan(classes:{id:string;name:string}[],members:PlanMember[],base:Config,overrides:Record<string,Config>,now:Date,dispatch:DispatchMap={}){
  const channels=(['homework','vocab','answer'] as const).map(key=>{
    const info=dispatch[key]
    const status=!info?'설정 확인 필요':info.paused?'중지됨'+(info.unavailable?' · '+info.unavailable:''):
      info.unavailable?'발송 불가 · '+info.unavailable:'사용 중 · 발생 시 자격 확인'
    return {key,status,active:!!info&&!info.paused&&!info.unavailable}
  })
  const scheduled:{classId:string;group:string;name:string;role:string;phone:string;status:string;time:string;id:string}[]=[]
  const conditional:{classId:string;group:string;kind:keyof typeof events;actual:string;audience:string;timing:string}[]=[]
  for(const group of classes){
    const cfg=overrides[group.id]??base
    const roster=members.filter(m=>m.classIds.includes(group.id))
    if(!roster.length)continue
    for(const kind of kinds){
      const r=cfg.rules[kind]
      if(kind==='mock'||kind==='invite'||(!r.parent&&!r.student))continue
      if(kind!=='weekly'){
        const channel=kind==='answer'?channels[2]:kind==='vocab'?channels[1]:['homework','check','again'].includes(kind)?channels[0]:null
        const actual=channel?'학생만 · '+channel.status:'발송 설정 및 예약 작업 확인 필요'
        conditional.push({actual,classId:group.id,group:group.name,kind,audience:[r.student?'학생':'',r.parent?'학부모':''].filter(Boolean).join(' · '),
          timing:(r.time?'발생 후 첫 '+r.time:'발생 즉시')+(cfg.quiet?' · 야간은 오전 8시':'')})
        continue
      }
      if(!r.time)continue
      const previous=plannedTime(cfg,kind,new Date(now.getTime()-86400000))
      const time=Date.parse(previous.replace(' ','T')+':00+09:00')>=now.getTime()?previous:plannedTime(cfg,kind,now)
      for(const m of roster){
        function add(role:string,phone:string,status:string){
          scheduled.push({id:[group.id,m.id,role].join(':'),classId:group.id,group:group.name,name:m.name,role,phone,status,time})
        }
        if(r.student)add('학생',m.phone,m.status)
        if(r.parent){
          if(!m.guardians.length)add('학부모','미등록','번호 없음')
          for(const g of m.guardians)add(g.label,g.phone,g.linked?'연결 완료':'미연결')
        }
      }
    }
  }
  scheduled.sort((a,b)=>a.time.localeCompare(b.time)||a.name.localeCompare(b.name,'ko'))
  return {scheduled,conditional,channels,active:channels.filter(c=>c.active).length}
}
