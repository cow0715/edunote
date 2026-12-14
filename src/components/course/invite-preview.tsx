import {TalkExample} from './talk-preview'
import {invitationPlan} from '@/lib/invite-delivery'
import {presets} from '@/lib/talk-presets'
import {defaults} from '@/lib/notice-center'

export type Invitation={student?:string;parent?:string}
export function InvitePreview({parent,name,invitation}:{parent:boolean;name:string;invitation?:Invitation}){
  const preset=presets[parent?'guardian':'invite']
  const text=parent?invitation?.parent:invitation?.student
  const initial=parent?defaults().parentInvite:defaults().rules.invite.text
  const sample=!text||text===initial
  const plan=invitationPlan(parent,sample?preset.body:text,name,'[개인별 인증 경로]','[서비스 주소]')
  return <section aria-label="알림톡 미리보기">
    <TalkExample id={parent?'guardian':'invite'} preview={plan.preview}/>
    <p className="text-center text-xs text-muted-foreground">{sample?'추천 문구':'저장한 문구'} · 이미지는 예시예요.</p>
  </section>
}
