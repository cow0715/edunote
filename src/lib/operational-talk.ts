import type {Review,Version,Remote} from './talk-review'

export const operational = {
  attendance:{
    body:'[추지혜영어] 등원 안내\n\n#{학생명} 학생이 #{등원시각}에 #{수업명} 수업에 등원했어요.',
    fields:['학생명','등원시각','수업명'],
    reason:'출석이 기록된 학생의 보호자에게 등원 시각을 안내합니다.',
  },
  correction:{
    body:'[추지혜영어] 출결 정정 안내\n\n#{학생명} 학생의 #{수업일} #{수업명} 출결 기록이 변경됐어요.\n\n변경 전  #{기존출결}\n변경 후  #{변경출결}',
    fields:['학생명','수업일','수업명','기존출결','변경출결'],
    reason:'등원 안내를 받은 보호자에게 출결 기록의 변경 내용을 안내합니다.',
  },
  online:{
    body:'[추지혜영어] 온라인 단어시험 안내\n\n#{시험명} 시험이 열렸어요. 내 수업에서 총 #{문항수}문항을 풀어 주세요.',
    fields:['시험명','문항수'],
    reason:'수강생에게 공개된 온라인 단어시험 응시 방법을 안내합니다.',
  },
}
export type OperationalKey=keyof typeof operational
export type MessageDraft={content:string;button:string;category:string}
export type DraftMap=Partial<Record<OperationalKey,MessageDraft>>
export const isOperational=(key:string):key is OperationalKey=>Object.hasOwn(operational,key)
export const sampleValues:Record<string,string>={학생명:'김민수',등원시각:'오후 4:10',수업명:'고2 영어',수업일:'2026-12-12',기존출결:'지각',변경출결:'출석',시험명:'3주차 단어',문항수:'30'}
export const studentOrigin='https://student.chujihye.com'
export function messageCopy(key:OperationalKey,content=operational[key].body,button='시험 응시하기'):Version['copy']{
  return {format:'plain',title:'',content,button:key==='online'?button:'',url:key==='online'?'#{이동경로}':''}
}
export function messageIssues(key:OperationalKey,copy:Version['copy'],category:string){
  const issues:string[]=[]
  const {content,button,url}=copy
  if(!content.trim()||content.length>1000)issues.push('본문을 1~1,000자로 입력해 주세요.')
  const fields=operational[key].fields
  const missing=fields.filter(field=>!content.includes('#{'+field+'}'))
  if(missing.length)issues.push('필수 변수를 넣어 주세요. '+missing.join(', '))
  if(/[{}]/.test(fields.reduce((s,f)=>s.replaceAll('#{'+f+'}',''),content)))issues.push('목록에 있는 변수만 사용할 수 있어요.')
  if(copy.format!=='plain'||copy.title||copy.listLabels)issues.push('기본형만 사용할 수 있어요.')
  if(key==='online'?!button.trim()||button.length>14||/[{}\n]/.test(button)||url!=='#{이동경로}':button||url)issues.push('버튼 이름과 연결 주소를 확인해 주세요.')
  if(!/^\d{6}$/.test(category))issues.push('카테고리를 선택해 주세요.')
  return issues
}
export function remoteMessage(key:OperationalKey,r:Remote,channel:string){
  const buttons=r.buttons??[]
  const b=buttons[0]
  const link=studentOrigin+'/#{이동경로}'
  if(!r.content||r.channelId!==channel||r.isDeleted||r.messageType!=='BA'||r.emphasizeType!=='NONE'||
    (key==='online'?buttons.length!==1||b.buttonType!=='WL'||b.linkMo!==link||b.linkPc!==link:buttons.length>0))return
  const copy=messageCopy(key,r.content,b?.buttonName??'')
  if(!messageIssues(key,copy,r.categoryCode??'').length)return copy
}
export function appliedTemplate(key:OperationalKey,review:Review|undefined,channel?:string,legacy?:string){
  const v=review?.live
  if(!v)return legacy
  if(v.status==='APPROVED'&&channel&&v.channel===channel&&v.origin===studentOrigin&&!messageIssues(key,v.copy,v.category).length)return v.id
}
