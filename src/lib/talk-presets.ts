import {operational} from './operational-talk'
import {directPortalEnabled} from '@/lib/direct-portal'
import type {Kind} from './notice-center'

export const weeklyBanner='/course/weekly-report.jpg'
export type TalkFormat='plain'|'image'|'title'|'list'
export type TalkKey=Kind|'guardian'
type Preset={format:TalkFormat;title:string;body:string;button:string;items?:[string,string][]}
export const formats:Record<TalkFormat,string>={plain:'기본형',image:'이미지형',title:'강조표기형',list:'아이템리스트형'}
export const presets:Record<TalkKey,Preset>={
  invite:{format:'plain',title:'학생 수업 연결 안내',body:directPortalEnabled?'[추지혜영어] 수강 등록 안내\n\n수강 등록이 완료되었습니다.\n카카오계정으로 로그인하면 내 수업을 확인할 수 있습니다.':'[추지혜영어] 수강 등록 안내\n\n#{학생명} 학생의 수강 등록이 완료되었습니다.\n카카오계정 연결 링크는 24시간 동안 유효합니다.',button:'내 수업 연결하기'},
  guardian:{format:'plain',title:'보호자 리포트 연결 안내',body:directPortalEnabled?'[추지혜영어] 학부모 가입 안내\n\n자녀의 수강 등록이 완료되었습니다.\n보호자 본인의 카카오계정으로 로그인하시면 자녀의 학습 기록을 확인하실 수 있습니다.':'[추지혜영어] 학부모 가입 안내\n\n보호자 계정을 연결하시면 #{학생명} 학생의 학습 기록을 확인하실 수 있습니다.',button:'보호자 계정 연결'},
  homework:{format:'title',title:'숙제 확인 결과',body:'숙제 #{확인단계} 결과를 안내드립니다.\n아직 마치지 않은 항목은 #{미완료항목}입니다.',button:'숙제 기록 보기',items:[['확인 단계','#{확인단계}'],['미완료 항목','#{미완료항목}']]},
  check:{format:'title',title:'숙제 재확인',body:'숙제 #{확인단계} 결과를 안내드립니다.\n아직 마치지 않은 항목은 #{미완료항목}입니다.',button:'숙제 기록 보기'},
  again:{format:'title',title:'숙제 최종 확인 안내',body:'#{학생명} 학생이 아직 마치지 않은 숙제는 #{미완료항목}입니다.',button:'학습 기록 보기'},
  mock:{format:'list',title:'모의고사 오답 다시 풀기',body:'내 수업에서 틀린 문항을 다시 풀 수 있습니다.',button:'오답 다시 풀기',items:[['시험','#{시험명}'],['오답','#{오답수}문항'],['재시험','#{재시험차수}회차']]},
  vocab:{format:'list',title:'단어 재시험 안내',body:'틀린 단어를 복습한 뒤 재시험에 응시해 주시기 바랍니다.',button:'단어 재시험 응시하기',items:[['시험','#{시험명}'],['남은 오답','#{오답수}개']]},
  overdue:{format:'title',title:'재시험 마감 안내',body:'#{학생명} 학생의 #{시험명} 재시험 응시 기록이 없습니다.\n응시 기한은 #{마감}입니다.',button:'재시험 응시하기'},
  absent:{format:'title',title:'결석 안내',body:'#{학생명} 학생이 #{수업일} 수업에 결석한 것으로 기록되었습니다.\n기록이 다르면 담당 강사에게 연락 부탁드립니다.',button:'출결 기록 확인하기'},
  material:{format:'plain',title:'',body:'[추지혜영어] 수업 자료 안내\n\n#{주차}주차 수업 자료가 등록되었습니다.',button:'수업 자료 보기'},
  makeup:{format:'title',title:'보강 영상 안내',body:'#{학생명} 학생의 #{주차}주차 수업(#{수업일}) 보강 영상이 등록되었습니다.',button:'보강 영상 보기'},
  answer:{format:'plain',title:'',body:operational.answer.body,button:'답변 확인하기'},
  weekly:{format:'image',title:'',body:'#{학생명} 학생의 #{주차}주차 학습 리포트가 준비되었습니다.',button:'자녀 학습 리포트 보기'},
}
const samples:Record<string,string>={확인단계:'재확인',미완료항목:'Day 3 · 2~5번',재시험차수:'2',학생명:'김민수',주차:'3',숙제:'구문 독해',범위:'24~25쪽',시험명:'하프 모의고사 3회',오답수:'3',단어범위:'Day 11~15',마감:'12월 16일 오후 9시',수업일:'12월 12일',문항:'18',출결:'출석',숙제결과:'5개 중 4개 완료',점수:'88',단어결과:'재시험 2회차 통과'}
export function listItems(key:TalkKey,labels?:string[]){
  const items=presets[key].items??[]
  if(labels===undefined)return items
  if(!Array.isArray(labels)||new Set(labels).size!==labels.length)return []
  // Keep previously saved lists editable. The review step rejects unsupported fields.
  const legacy:Partial<Record<TalkKey,[string,string][]>>={
    homework:[['수업','#{주차}주차 영어'],['미완료','#{숙제}'],['범위','#{범위}']],
    mock:[['응시 기한','#{마감}']],vocab:[['시험 범위','#{주차}주차 · #{단어범위}'],['응시 기한','#{마감}']]
  }
  const available=[...items,...(legacy[key]??[])]
  const ordered=labels.flatMap(label=>available.filter(([name])=>name===label))
  return ordered.length===labels.length?ordered:[]
}
export function talkSample(text:string,values:Record<string,string>=samples){
  return text.replace(/#\{([^}]+)\}/g,(token,key)=>Object.hasOwn(values,key)?values[key]:token)
}
