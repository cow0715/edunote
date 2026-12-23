import {TalkExample} from './talk-preview'
import {invitationPlan} from '@/lib/invite-delivery'
import {presets} from '@/lib/talk-presets'

export type Invitation={student?:string;parent?:string}
export function InvitePreview({parent,name,invitation,button}:{parent:boolean;name:string;invitation?:Invitation;button?:string}){
  const preset=presets[parent?'guardian':'invite']
  const text=parent?invitation?.parent:invitation?.student
  const plan=invitationPlan(parent,text||preset.body,name,'[개인별 인증 경로]','[서비스 주소]')
  return <section aria-label="가입 알림톡 미리보기">
    <TalkExample id={parent?'guardian':'invite'} preview={{...plan.preview,button:button??plan.preview.button}}/>
    <p className="text-center text-xs text-muted-foreground">{button===undefined?'버튼에서 개인별 계정 연결 화면을 열어요.':'버튼에서 가입용 로그인 화면을 열어요.'}</p>
  </section>
}
