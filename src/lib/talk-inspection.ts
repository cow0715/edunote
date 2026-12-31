import {autoLink} from './talk-destinations'
import {validOrigin} from './notice-planning'
import {listItems,talkSample,type TalkKey} from './talk-presets'
import type {Version} from './talk-review'

const reasons={
  again:'숙제 최종 확인 후 미완료 항목이 남은 학생의 보호자에게 안내합니다.',
  weekly:'보호자에게 이번 주 공개된 학습 기록을 안내합니다.',
  material:'수업 자료가 공개되면 수강생에게 안내합니다.',
  makeup:'강사가 보강 영상을 공개한 학생에게 안내합니다.',
  overdue:'단어 재시험 마감 하루 전 미응시 학생에게 안내합니다.',
  absent:'수업 종료 30분 후 결석으로 기록된 학생의 보호자에게 안내합니다.',
  invite:'수강 등록을 마친 학생에게 본인 수업에 접근할 수 있는 개인별 연결 방법을 안내합니다.',
  guardian:'수강 등록 시 보호자로 등록된 분에게 자녀의 학습 기록을 확인할 수 있는 연결 방법을 안내합니다.',
  homework:'숙제지 확인 후 미완료 항목이 있는 수강생에게만 발송합니다. 확인 단계는 최초 확인, 재확인, 재재확인 중 하나입니다.',
  mock:'모의고사 채점 후 남은 오답이 있는 수강생에게 해당 회차 재시험을 안내합니다.',
  vocab:'단어시험 결과 재시험 대상인 수강생에게만 안내합니다.',
}
const paths={
  again:'login',weekly:'login',absent:'login',material:'course',makeup:'course',overdue:'course',
  invite:'join?invite=EXAMPLE_STUDENT_INVITE',
  guardian:'join?role=parent&share=00000000-0000-0000-0000-000000000000&guardian=mother',
  homework:'course?notice=homework~00000000-0000-0000-0000-000000000000',
  mock:'course?notice=mock~00000000-0000-0000-0000-000000000000',
  vocab:'course?notice=vocab~00000000-0000-0000-0000-000000000000',
}
export function templateOrigin(key:TalkKey,env:{common?:string;student?:string;parent?:string}){
  const parent=['guardian','weekly','absent','again'].includes(key)
  const value=(parent?env.parent:env.student)||env.common||''
  if(!validOrigin(value))return ''
  const host=new URL(value).hostname
  if(host.startsWith('admin.')||host.startsWith(parent?'student.':'parent.'))return ''
  return value
}
export function inspectionIssues(key:TalkKey,copy:Version['copy'],origin?:string){
  if(key==='check')return ['학생용 재확인 안내는 숙제 미완료 템플릿의 확인 단계로 구분합니다.']
  if(!Object.hasOwn(reasons,key))return []
  if(key==='again'&&!copy.content.includes('#{미완료항목}'))return ['미완료 항목 변수가 필요합니다.']
  if((key==='invite'||key==='guardian')&&copy.button&&copy.url!==autoLink){
    if(copy.content.includes('#{')||copy.format!=='plain')return ['로그인 안내는 변수 없이 기본형으로 작성해 주세요.']
    if(origin&&copy.url===origin+'/login')return []
    return ['가입 버튼은 해당 학생용 또는 학부모용 서비스의 /login 주소를 사용하세요.']
  }
  if(!copy.button||copy.url!==autoLink)return ['개인별 화면으로 연결하려면 버튼 설정에서 자동 연결을 선택하세요.']
  return []
}
export function inspectionComment(key:TalkKey,copy:Version['copy']){
  if(!Object.hasOwn(reasons,key))return undefined
  const id=key as keyof typeof reasons
  const items=copy.format==='list'?listItems(key,copy.listLabels).map(([,v])=>v):[]
  const fields=[copy.content,copy.title,...items,copy.url].join(' ').match(/#\{[^{}]+\}/g)??[]
  const examples=Array.from(new Set(fields),field=>{
    const value=field===autoLink?paths[id]:id==='vocab'&&field==='#{시험명}'?'3주차 · Day 11~15':talkSample(field)
    return field+' = '+value
  })
  const reason=(id==='invite'||id==='guardian')&&copy.url!==autoLink
    ? (id==='invite'?'수강 명부에 등록된 학생에게 학생용 카카오 로그인을 안내합니다.':'수강 명부에 등록된 보호자에게 학부모용 카카오 로그인을 안내합니다.')
    : reasons[id]
  return [reason,...(examples.length?['가상 데이터 예시',...examples]:[])].join('\n')
}
