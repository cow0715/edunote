import {koreanKakaoMobile} from './course-kakao-phone'
import {presets} from './talk-presets'

// SOLAPI selects SMS or LMS by the encoded length, including the individual URL.
export function invitationSmsPlan(parent:boolean,content:string,name:string,path:string,origin:string){
  const preset=presets[parent?'guardian':'invite']
  const text=(content.trim()||preset.body).replaceAll('#{학생명}',()=>name)
  return {channel:'sms' as const,text:[text,preset.button+' '+origin+'/'+path].join('\n')}
}

type Roster={phone:string|null;mother_phone:string|null;father_phone:string|null}
export function invitationRecipient(row:Roster,role:'student'|'mother'|'father'){
  const phone=koreanKakaoMobile(row[role==='student'?'phone':role==='mother'?'mother_phone':'father_phone'])
  return phone?{phone,error:null}:{phone:null,error:'발송 실패 · 명부 번호 누락 또는 오류'}
}

export function invitationPlan(parent:boolean,content:string,name:string,path:string,origin:string){
  const preset=presets[parent?'guardian':'invite']
  const text=(content.trim()||preset.body).replaceAll('#{학생명}',()=>name)
  return {channel:'kakao' as const,type:'ATA' as const,
    text:[text,preset.button+' '+origin+'/'+path].join('\n'),
    kakaoOptions:{disableSms:true,variables:{'#{학생명}':name,'#{이동경로}':path}},
    preview:{text,button:preset.button}}
}
