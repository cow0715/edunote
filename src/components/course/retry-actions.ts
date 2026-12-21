'use server'
import {z} from 'zod'
import {noticeOwner} from './notice-data'
import {defaults,type Config} from '@/lib/notice-center'
import {retryDeadline,type RetryKind,type RetryOverride} from '@/lib/retry-settings'

export async function retrySettings(classId:string,weekId:string,kind:RetryKind,input?:RetryOverride){
  const {db,teacher,classes}=await noticeOwner()
  if(!classes.some(c=>c.id===classId)||!['mock','vocab'].includes(kind))throw Error('권한 확인 필요')
  z.string().uuid().parse(weekId)
  const scope='retry:'+kind+':'+weekId
  const [week,settings]=await Promise.all([
    db.from('week').select('start_date,week_number').match({class_id:classId,id:weekId}).single(),
    db.from('course_notice_settings').select('scope,config').eq('teacher_id',teacher).in('scope',['all',classId,scope])
  ])
  if(week.error||settings.error||!week.data?.start_date)throw Error('수업일 확인 필요')
  const base:Config=settings.data.find(row=>row.scope===classId)?.config??settings.data.find(row=>row.scope==='all')?.config??defaults()
  const rule=base.rules[kind]
  const date=week.data.start_date.slice(0,10)
  let saved:RetryOverride=settings.data.find(row=>row.scope===scope)?.config??{}
  if(input!==undefined){
    saved=z.object({range:z.string().trim().max(80).optional(),deadline:z.string().regex(/^\d{4}-\d{2}-\d{2}T([01]\d|2[0-3]):[0-5]\d$/).optional()}).strict().parse(input)
    if(saved.deadline&&(saved.deadline<date||new Date(saved.deadline+'Z').toISOString().slice(0,16)!==saved.deadline))throw Error('기한 확인 필요')
    const match={teacher_id:teacher,scope}
    const result=saved.deadline||saved.range?await db.from('course_notice_settings').upsert({...match,config:saved,updated_at:new Date().toISOString()}):await db.from('course_notice_settings').delete().match(match)
    if(result.error)throw result.error
  }
  return {saved,date,week:week.data.week_number,automatic:retryDeadline(date,rule),rule:rule.text===defaults().rules[kind].text&&!rule.format&&!rule.headline&&!rule.buttonLabel&&!rule.template?undefined:rule}
}
