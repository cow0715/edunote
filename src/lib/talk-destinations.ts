import type {Kind} from './notice-center'

export const videoTemplate='https://www.youtube.com/watch?v=#{영상ID}'
export const autoLink='#{이동경로}'
const homework=['숙제 기록','해당 주차 숙제 기록','주간기록 · 숙제 기록'] as const
export const screens={
  mock:['모의고사 응시 화면','해당 모의고사 답안 · 재시험','주간기록 · 모의고사 결과'],
  vocab:['단어시험 응시 화면','해당 단어시험 결과 입력 · 재시험','주간기록 · 단어시험 기록'],
  overdue:['재시험 목록','시험 · 재시험 목록','주간기록'],
  homework,check:homework,again:homework,
  absent:['출결 기록','내 출결 기록','자녀 출결 기록'],
  material:['수업 자료','내 수업 자료','주간기록'],
  makeup:['에듀노트 보강 영상 안내','수업 · 보강 영상','주간기록 · 보강 영상'],
  answer:['질문게시판','수업 질문 · 답변','학부모 리포트 홈'],
  weekly:['주간 학습 리포트','내 수업 홈','학부모 리포트 홈'],
} satisfies Record<Exclude<Kind,'invite'>,readonly [string,string,string]>

export function youtubeLink(raw:string){
  let url:URL
  try{url=new URL(raw)}catch{return}
  if(url.protocol!=='https:'||url.username||url.password||url.port)return
  const host=url.hostname.replace(/^www\./,'')
  const id=host==='youtu.be'?url.pathname.slice(1):
    ['youtube.com','m.youtube.com'].includes(host)?
      url.pathname==='/watch'?url.searchParams.get('v'):url.pathname.match(/^\/(?:shorts|live|embed)\/([\w-]+)\/?$/)?.[1]:null
  if(id&&/^[\w-]{11}$/.test(id))return videoTemplate.replace('#{영상ID}',id)
}

export function directLink(raw:string){
  try{
    const url=new URL(raw)
    if(url.protocol==='https:'&&!url.username&&!url.password&&!/[{}\s]/.test(raw))return raw
  }catch{return}
}
