import 'server-only'
import {createServiceClient} from './supabase/service'
import {appliedTemplate,type OperationalKey} from './operational-talk'

export async function operationalTemplate(key:OperationalKey,legacy?:string){
  const teacher=process.env.COURSE_REVIEW_TEACHER_ID
  if(!teacher)return
  const {data,error}=await createServiceClient().from('course_notice_settings').select('config')
    .match({teacher_id:teacher,scope:'review:'+key}).maybeSingle()
  if(error)throw Error('발송 문구를 확인하지 못했어요.')
  return appliedTemplate(key,data?.config,process.env.SOLAPI_KAKAO_PF_ID,legacy)
}
