import {staffClasses,studentAccount,activeClasses,canStartExam} from '@/lib/course-access'
import {createServiceClient} from '@/lib/supabase/service'
import {NextResponse} from 'next/server'

type Context={params:Promise<{classId:string;weekId:string}>}
const fail=(message:string,status=400)=>NextResponse.json({error:message},{status})
async function access(ctx:Context){
 const {classId,weekId}=await ctx.params
 const db=createServiceClient()
 const staff=await staffClasses()
 const teacher=staff.teacher&&staff.classes.some(c=>c.id===classId)
 const week=await db.from('week').select('id,start_date').eq('id',weekId).eq('class_id',classId).maybeSingle()
 if(!week.data)return null
 return {db,teacher,week:week.data,store:db.storage.from('weekly-papers'),folder:classId+'/'+weekId,classId}
}
export async function POST(req:Request,ctx:Context){
 const a=await access(ctx)
 if(!a?.teacher)return fail('담당 강사만 등록할 수 있어요.',403)
 const {name,kind,share}=await req.json()
 if(typeof name!=='string'||!name.toLowerCase().endsWith('.pdf')||!['paper','guide','material'].includes(kind))return fail('PDF를 선택하세요.')
 const key=kind+'-'+crypto.randomUUID()+'.pdf'
 const path=a.folder+'/'+key
 const token=await a.store.createSignedUploadUrl(path)
 if(!token.data)return fail('업로드 주소를 만들지 못했어요.',500)
 return NextResponse.json({url:token.data.signedUrl,key,share:!!share})
}
export async function GET(req:Request,ctx:Context){
 const a=await access(ctx)
 if(!a)return fail('접근할 수 없습니다.',403)
 const file=new URL(req.url).searchParams.get('file')
 if(!file){
   if(!a.teacher)return fail('담당 강사만 확인할 수 있습니다.',403)
   const list=await a.store.list(a.folder,{sortBy:{column:'created_at',order:'desc'}})
   if(list.error)return fail('파일 목록 조회 실패',500)
   const shared=await a.db.from('course_activity').select('title,url').eq('kind','material').eq('week_id',a.week.id)
   if(shared.error)return fail('공개 정보 조회 실패',500)
   return NextResponse.json(list.data.map(f=>({key:f.name,date:f.created_at,title:shared.data.find(t=>t.url===new URL(req.url).pathname+'?file='+f.name)?.title})))
 }
 if(!/^(paper|guide|material)-[a-f0-9-]{36}\.pdf$/.test(file))return fail('파일을 확인하세요.')
 if(!a.teacher){
   const student=await studentAccount()
   if(!student||!(await activeClasses(student)).includes(a.classId)||!await canStartExam(student,a.classId,a.week.start_date))return fail('수강 권한이 필요합니다.',403)
   const task=await a.db.from('course_activity').select('id').eq('week_id',a.week.id).eq('kind','material').eq('url',new URL(req.url).pathname+'?file='+file).is('student_id',null).limit(1)
   if(!task.data?.length)return fail('공개된 자료가 아닙니다.',403)
 }
 const signed=await a.store.createSignedUrl(a.folder+'/'+file,120,{download:true})
 if(!signed.data)return fail('파일이 없습니다.',404)
 return NextResponse.redirect(signed.data.signedUrl,{headers:{'Cache-Control':'private, no-store'}})
}
export async function PATCH(req:Request,ctx:Context){
 const a=await access(ctx)
 if(!a?.teacher)return fail('담당 강사만 공유할 수 있어요.',403)
 const {key,title}=await req.json()
 if(typeof key!=='string'||!/^(paper|guide|material)-[a-f0-9-]{36}\.pdf$/.test(key)||typeof title!=='string'||!title.trim())return fail('자료를 확인하세요.')
 const info=await a.store.info(a.folder+'/'+key)
 if(!info.data)return fail('파일을 찾을 수 없습니다.')
 const url=new URL(req.url).pathname+'?file='+key
 const existing=await a.db.from('course_activity').select('id').eq('week_id',a.week.id).eq('url',url)
 if(existing.error)return fail('공개 상태 확인 실패',500)
 if(!existing.data.length){
 const task=await a.db.from('course_activity').insert({week_id:a.week.id,kind:'material',student_id:null,notify_on_publication:true,title:title.trim().slice(0,150),url})
 if(task.error)return fail('자료 공개 실패',500)
 }
 return NextResponse.json({ok:true})
}