import {directPortalEnabled} from '@/lib/direct-portal'
import type {Kind} from './notice-center'

export type TalkFormat='plain'|'image'|'title'|'list'
export type TalkKey=Kind|'guardian'
type Preset={format:TalkFormat;title:string;body:string;button:string;items?:[string,string][]}
export const formats:Record<TalkFormat,string>={plain:'기본형',image:'이미지형',title:'강조표기형',list:'아이템리스트형'}
export const presets:Record<TalkKey,Preset>={
  invite:{format:'plain',title:'학생 수업 연결 안내',body:directPortalEnabled?'[추지혜영어] 수강 등록 안내\n\n#{학생명} 학생, 수강 등록이 완료됐어요. 카카오로 로그인하면 수업 자료를 보고 시험에 응시할 수 있어요.':'[추지혜영어] 수강 등록 안내\n\n#{학생명} 학생의 수강 등록이 완료되었습니다. 수업 자료 확인과 시험 답안 입력을 위해 카카오계정을 연결해 주세요.\n\n이 링크는 발급 후 24시간 동안 유효합니다.',button:'내 수업 연결하기'},
  guardian:{format:'plain',title:'보호자 리포트 연결 안내',body:directPortalEnabled?'[추지혜영어] 학부모 리포트 안내\n\n#{학생명} 학생의 학부모 리포트가 준비됐어요. 보호자 본인의 카카오계정으로 로그인하면 출결, 숙제, 공개된 성적을 확인할 수 있어요.':'[추지혜영어] 보호자 리포트 안내\n\n#{학생명} 학생의 보호자 연락처로 등록되어 안내드립니다. 자녀의 출결, 숙제와 공개된 성적은 보호자 계정을 연결한 후 확인할 수 있습니다.',button:'보호자 계정 연결'},
  homework:{format:'title',title:'숙제 확인 결과',body:'제출 기록을 확인한 결과 완료되지 않은 숙제가 있습니다.\n\n확인 단계: #{확인단계}\n미완료 항목: #{미완료항목}\n\n자세한 내용은 해당 주차의 숙제 기록에서 확인해 주세요.',button:'숙제 기록 보기',items:[['확인 단계','#{확인단계}'],['미완료 항목','#{미완료항목}']]},
  check:{format:'title',title:'숙제 재확인',body:'숙제 #{확인단계} 결과, 아직 완료되지 않은 항목은 #{미완료항목}입니다. 수업 기록을 확인해 주세요.',button:'숙제 기록 보기'},
  again:{format:'title',title:'숙제 2차 재확인',body:'숙제 #{확인단계} 결과, 아직 완료되지 않은 항목은 #{미완료항목}입니다. 수업 기록을 확인해 주세요.',button:'숙제 기록 보기'},
  mock:{format:'list',title:'모의고사 오답 다시 풀기',body:'모의고사 채점 결과 다시 풀 문항이 있습니다. 내 수업에서 남은 오답만 다시 풀어 주세요.',button:'오답 다시 풀기',items:[['시험','#{시험명}'],['오답','#{오답수}문항'],['재시험','#{재시험차수}회차']]},
  vocab:{format:'list',title:'단어 재시험 안내',body:'단어시험 결과 재시험이 필요합니다. 틀린 단어를 복습한 뒤 내 수업에서 재시험에 응시해 주세요.',button:'단어 재시험 응시하기',items:[['시험','#{시험명}'],['남은 오답','#{오답수}개']]},
  overdue:{format:'title',title:'재시험 마감 안내',body:'#{학생명} 학생의 #{시험명} 재시험 응시 기록이 아직 없어요. #{마감}까지 응시해 주세요.',button:'재시험 응시하기'},
  absent:{format:'title',title:'결석이 기록됐어요',body:'#{학생명} 학생의 #{수업일} 수업이 결석으로 기록됐어요. 출결 기록이 다르면 담당 강사에게 알려 주세요.',button:'출결 기록 확인하기'},
  makeup:{format:'image',title:'보강 영상',body:'#{학생명} 학생, #{수업일}에 진행한 #{주차}주차 수업의 보강 영상이 등록됐어요. 아래 버튼으로 유튜브에서 시청해 주세요.',button:'보강 영상 보기'},
  answer:{format:'image',title:'질문 답변',body:'#{학생명} 학생, #{시험명} #{문항}번에 남긴 질문에 선생님이 답변을 등록했어요.',button:'답변 확인하기'},
  weekly:{format:'list',title:'주간 학습 리포트',body:'#{학생명} 학생의 #{주차}주차 학습 결과입니다. 상세 리포트에서 오답 유형과 재시험 내역을 확인해 주세요.',button:'자녀 학습 리포트 보기',items:[['출결','#{출결}'],['숙제','#{숙제결과}'],['모의고사','#{점수}점'],['단어시험','#{단어결과}']]},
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
