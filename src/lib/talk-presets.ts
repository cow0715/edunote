import type {Kind} from './notice-center'

export type TalkFormat='image'|'title'|'list'
export type TalkKey=Kind|'guardian'
type Preset={format:TalkFormat;title:string;body:string;button:string;items?:[string,string][]}
export const formats:Record<TalkFormat,string>={image:'이미지형',title:'강조표기형',list:'아이템리스트형'}
export const presets:Record<TalkKey,Preset>={
  invite:{format:'image',title:'내 수업 초대',body:'#{학생명} 학생, 카카오 계정을 연결하면 수업 자료를 보고 시험 결과를 입력할 수 있어요. 초대 링크는 24시간 동안 유효합니다.',button:'내 수업 가입하기'},
  guardian:{format:'image',title:'보호자 초대',body:'#{학생명} 학생의 보호자님, 카카오 계정을 연결하면 출결과 숙제, 시험 결과를 확인할 수 있어요.',button:'보호자 인증하기'},
  homework:{format:'list',title:'숙제 미완료 안내',body:'#{학생명} 학생의 숙제 체크리스트에 완료하지 않은 항목이 있어요. 아래 기록을 확인해 주세요.',button:'숙제 기록 보기',items:[['수업','#{주차}주차 영어'],['미완료','#{숙제}'],['범위','#{범위}']]},
  check:{format:'title',title:'숙제 재확인',body:'#{학생명} 학생, #{주차}주차 숙제 중 다시 확인할 부분이 있어요. #{숙제} #{범위}의 누락된 부분을 확인해 주세요.',button:'재확인 내용 보기'},
  again:{format:'title',title:'숙제 2차 재확인',body:'#{학생명} 학생의 #{주차}주차 숙제를 두 번째로 확인했습니다. 아직 남은 항목은 #{숙제} #{범위}입니다.',button:'미완료 항목 보기'},
  mock:{format:'list',title:'모의고사 오답 다시 풀기',body:'#{학생명} 학생, 이번 모의고사에서 틀린 문제만 다시 풀어 주세요.',button:'오답 다시 풀기',items:[['시험','#{시험명}'],['오답','#{오답수}문항'],['응시 기한','#{마감}']]},
  vocab:{format:'list',title:'단어 재시험 안내',body:'#{학생명} 학생, 틀린 단어를 복습한 뒤 재시험에 응시해 주세요.',button:'단어 재시험 응시하기',items:[['시험 범위','#{주차}주차 · #{단어범위}'],['남은 오답','#{오답수}개'],['응시 기한','#{마감}']]},
  overdue:{format:'title',title:'재시험 마감 안내',body:'#{학생명} 학생의 #{시험명} 재시험 응시 기록이 아직 없어요. #{마감}까지 응시해 주세요.',button:'재시험 응시하기'},
  absent:{format:'title',title:'결석이 기록됐어요',body:'#{학생명} 학생의 #{수업일} 수업이 결석으로 기록됐어요. 출결 기록이 다르면 담당 강사에게 알려 주세요.',button:'출결 기록 확인하기'},
  makeup:{format:'image',title:'보강 영상',body:'#{학생명} 학생, #{수업일}에 진행한 #{주차}주차 수업의 보강 영상이 등록됐어요. 아래 버튼으로 유튜브에서 시청해 주세요.',button:'보강 영상 보기'},
  answer:{format:'image',title:'질문 답변',body:'#{학생명} 학생, #{시험명} #{문항}번에 남긴 질문에 선생님이 답변을 등록했어요.',button:'답변 확인하기'},
  weekly:{format:'list',title:'주간 학습 리포트',body:'#{학생명} 학생의 #{주차}주차 학습 결과입니다. 상세 리포트에서 오답 유형과 재시험 내역을 확인해 주세요.',button:'자녀 학습 리포트 보기',items:[['출결','#{출결}'],['숙제','#{숙제결과}'],['모의고사','#{점수}점'],['단어시험','#{단어결과}']]},
}
const samples:Record<string,string>={학생명:'김민수',주차:'3',숙제:'구문 독해',범위:'24~25쪽',시험명:'하프 모의고사 3회',오답수:'3',단어범위:'Day 11~15',마감:'12월 16일 오후 9시',수업일:'12월 12일',문항:'18',출결:'출석',숙제결과:'5개 중 4개 완료',점수:'88',단어결과:'재시험 2회차 통과'}
export function listItems(key:TalkKey,labels?:string[]){
  const items=presets[key].items??[]
  if(labels===undefined)return items
  if(!Array.isArray(labels)||new Set(labels).size!==labels.length)return []
  const ordered=labels.flatMap(label=>items.filter(([name])=>name===label))
  return ordered.length===labels.length?ordered:[]
}
export function talkSample(text:string,values:Record<string,string>=samples){
  return text.replace(/#\{([^}]+)\}/g,(token,key)=>Object.hasOwn(values,key)?values[key]:token)
}
