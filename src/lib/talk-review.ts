import {isOperational,type OperationalKey} from './operational-talk'
import {channels} from './notice-dashboard'
export type ReviewKey=TalkKey|OperationalKey
import {defaults,events,type Config} from './notice-center'
import {listItems,presets,type TalkKey} from './talk-presets'
import {directPortalEnabled,portalLoginUrls} from './direct-portal'

export const states={creating:'등록 확인 필요',PENDING:'등록 완료',INSPECTING:'검수 중',APPROVED:'승인 완료',REJECTED:'반려'} as const
export function copyFor(config:Config,key:TalkKey){
  const kind=key==='guardian'?'invite':key
  const r=config.rules[kind]??defaults().rules[kind]
  const signup=key==='guardian'||key==='invite'
  const button=signup?config.signupButtons?.[key]:undefined
  const login=portalLoginUrls[key==='guardian'?'parent':'student']
  return {...(r.format==='list'&&r.listLabels?{listLabels:r.listLabels}:{}),content:key==='guardian'?config.parentInvite:r.text,format:r.format||(r.headline?'title':'plain'),
    title:r.headline||'',button:signup?button?.label??presets[key].button:r.buttonLabel||'',
    url:signup?button?.url??(directPortalEnabled?login:'#{이동경로}'):r.buttonUrl||''}
}
type Copy=ReturnType<typeof copyFor>
export type Version={origin?:string;channel?:string;n:number,copy:Copy,category:string,image:string,status:keyof typeof states,id?:string,reason?:string}
export type Review={latest:Version,approved?:Version,live?:Version|null,history?:Version[],handledId?:string}
export type Reviews=Partial<Record<ReviewKey,Review>>
export function registration(key:ReviewKey,v:Version,channelId:string,origin:string){
  const {content,format,title,button,url}=v.copy
  const link=url==='#{이동경로}'?origin+'/#{이동경로}':url
  if((v.channel&&v.channel!==channelId)||(v.origin&&v.origin!==origin)||!channelId||!/^\d{6}$/.test(v.category)||!content.trim()||content.length>1000||
    (button&&(!/^https:\/\/[^/\s]+/.test(link)||button.length>14||/[{}]/.test(button)||link.length>300)))throw Error('invalid template')
  const list=isOperational(key)?[]:listItems(key,v.copy.listLabels).map(([title,description])=>({title,description}))
  if((format==='image'&&!/^[\w-]{1,100}$/.test(v.image))||(format==='title'&&!title)||(format==='list'&&!list?.length))throw Error('invalid emphasis')
  return {channelId,name:(isOperational(key)?channels[key][0]:key==='guardian'?'학부모 초대':events[key][0])+' v'+v.n,content,categoryCode:v.category,messageType:'BA',
    buttons:button?[{buttonType:'WL',buttonName:button,linkMo:link,linkPc:link}]:[],
    ...(format==='image'?{emphasizeType:'IMAGE',imageId:v.image}:format==='list'?{emphasizeType:'ITEM_LIST',header:title,item:{list}}:
      format==='title'?{emphasizeType:'TEXT',emphasizeTitle:title,emphasizeSubtitle:'추지혜영어'}:{emphasizeType:'NONE'})}
}
export type Remote={templateId:string,code?:string,status:Exclude<Version['status'],'creating'>,content?:string,channelId?:string,categoryCode?:string,messageType?:string,emphasizeType?:string,emphasizeTitle?:string,emphasizeSubtitle?:string,imageId?:string,header?:string,item?:{list?:{title:string;description:string}[]},isDeleted?:boolean,buttons?:{buttonType:string;buttonName:string;linkMo?:string;linkPc?:string}[],comments?:{isAdmin:boolean,content:string|null,dateCreated:string}[]}
export function reconcile(review:Review,result:Remote,channel:string):Review{
  const v=review.latest
  if(result.isDeleted||(v.channel&&v.channel!==channel)||!/^[\w-]{1,100}$/.test(result.templateId||'')||(v.id&&v.id!==result.templateId)||
    !['PENDING','INSPECTING','APPROVED','REJECTED'].includes(result.status)||
    (result.channelId&&result.channelId!==channel)||(result.content&&result.content!==v.copy.content)||
    (result.status==='APPROVED'&&(result.content!==v.copy.content||result.channelId!==channel)))throw Error('unexpected response')
  const reason=result.status==='REJECTED'?result.comments?.filter(c=>c.isAdmin&&c.content).sort((a,b)=>b.dateCreated.localeCompare(a.dateCreated))[0]?.content||'SOLAPI에서 반려 사유를 확인하세요.':''
  const latest={...v,id:result.templateId,status:result.status,reason}
  return {...review,latest,approved:latest.status==='APPROVED'?latest:review.approved}
}
