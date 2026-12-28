import type { ExtraMedia } from './post-media'
import { audienceError, isBoard, isPost, newAudience, websiteBlocks, type Audience } from './audience'
import { block, question, safeLink, type Block, type Document } from './model'

export const sections = {
  profile:'강사 프로필', banner:'메인 배너', academy:'출강 학원', schedule:'시간표',
  course:'커리큘럼', book:'교재', notice:'공지사항', resource:'자료실',
  review:'수강후기', faq:'자주 묻는 질문', info:'수업 소개',
} as const
export type Section = keyof typeof sections
export type Item = Block & ExtraMedia & { section?: Section; fields?: Record<string,string>; audience?: Audience; pending?: boolean }
export const extras: Record<Section,Record<string,string>> = {
  profile:{career:'약력'}, banner:{start:'게시 시작일',end:'게시 종료일'},
  academy:{area:'지역',phone:'문의 전화',address:'주소',map:'지도 URL'},
  schedule:{academy:'학원',day:'요일',time:'수업 시간',start:'개강일',status:'모집 상태'},
  course:{period:'기간',book:'사용 교재'},book:{period:'사용 기간'},
  notice:{date:'표시 날짜',category:'분류',pin:'상단 고정'},resource:{date:'표시 날짜',category:'분류',pin:'상단 고정'},
  review:{author:'표시 이름'},faq:{},info:{},
}
export function category(b: Item): Section {
  if (b.section && Object.hasOwn(sections,b.section)) return b.section
  if (question(b)) return 'faq'
  if (b.id === 'cover') return 'banner'
  if (b.id === 'news') return 'notice'
  if (/선생님 소개|강사 소개/.test(b.title)) return 'profile'
  if (/시간표|출강/.test(b.title)) return 'schedule'
  if (/교재/.test(b.title)) return 'book'
  if (/연간|커리큘럼/.test(b.title)) return 'course'
  return 'info'
}
export function newItem(section: Section): Item {
  const item:Item = {...block(crypto.randomUUID()), section, fields:{}, visible:section !== 'review'}
  if (isBoard(item)) item.audience = newAudience()
  return item
}
export function koreanDate(date = new Date()) {
  return new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Seoul'}).format(date)
}
export function validate(item: Item, doc: Document, attaching = false) {
  const f = item.fields || {}
  const key = category(item)
  const error = audienceError(item)
  if (error) return error
  if (isPost(item) && !isBoard(item) && Object.hasOwn(item, 'audience')) return '홈페이지 전용 글은 반을 지정할 수 없습니다.'
  if (isPost(item) && item.pending) {
    return attaching || item.title.trim() || item.text.trim() || item.image || f.file || item.link ? '' : '임시저장할 내용을 입력해 주세요.'
  }
  if (isBoard(item) && !item.title.trim()) return '제목을 입력해 주세요.'
  if (key === 'faq' && (!item.title.trim() || !item.text.trim())) return '질문과 답변을 모두 입력해 주세요.'
  if (key === 'review' && !item.title.trim() && !item.text.trim() && !item.image) return '후기 내용이나 이미지를 입력해 주세요.'
  if (key !== 'review' && !item.title.trim() && !item.alt.trim() && !item.text.trim()) return '제목이나 설명을 입력해 주세요.'
  if (item.extraLinks?.some(url => url && !safeLink(url)) || (item.link && !safeLink(item.link)) || (f.map && !safeLink(f.map))) return '링크에 올바른 HTTPS 주소를 입력해 주세요.'
  if (item.image && !item.alt.trim() && !item.title.trim()) return '사진 설명을 입력해 주세요.'
  if (key === 'schedule' && item.section && (!f.academy || !f.day?.trim() || !f.time?.trim())) return '학원, 요일과 수업 시간을 입력해 주세요.'
  if (f.academy && !doc.blocks.some(b=>category(b)==='academy' && b.id===f.academy)) return '출강 학원을 선택해 주세요.'
  if (f.start && f.end && f.start>f.end) return '게시 종료일이 시작일보다 빠릅니다.'
  if (key==='academy' && (!f.area?.trim() || !item.title.trim())) return '학원명과 지역을 입력해 주세요.'
  if (key==='review' && item.visible && f.approved!=='yes') return '후기는 공개 승인 후 표시할 수 있습니다.'
  return ''
}
export function publicItems(doc:Document, today=koreanDate()) {
  const rows = websiteBlocks(doc.blocks)
  return rows.filter(b=>{
    const f=b.fields || {}
    switch(category(b)){
      case 'review': return f.approved==='yes'
      case 'schedule': return !f.academy || rows.some(a=>category(a)==='academy' && a.id===f.academy)
      case 'banner': return (!f.start || f.start<=today) && (!f.end || f.end>=today)
      default: return true
    }
  })
}
export function saveItem(doc: Document,item:Item,attaching = false): Document {
  const error=validate(item,doc,attaching)
  if(error) throw new Error(error)
  const exists=doc.blocks.some(b=>b.id===item.id)
  return {...doc,blocks:exists?doc.blocks.map(b=>b.id===item.id?item:b):[...doc.blocks,item]}
}
export function removeItem(doc:Document,id:string):Document {
  if(doc.blocks.some((b:Item)=>b.fields?.academy===id)) throw new Error('이 학원에 연결된 시간표를 먼저 수정하거나 삭제해 주세요.')
  return {...doc,blocks:doc.blocks.filter(b=>b.id!==id)}
}
export function ready(doc: Document):Document {
  // Do not serialize unapproved reviews or schedules of hidden academies into the public response.
  return {...doc,blocks:websiteBlocks(doc.blocks).filter((b:Item)=>{
    if(category(b)==='review') return b.fields?.approved==='yes'
    const school=b.fields?.academy
    return !school || doc.blocks.some(a=>a.visible && a.id===school && category(a)==='academy')
  })}
}
