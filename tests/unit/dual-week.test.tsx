import {it,expect,vi} from 'vitest'
import WeekRouter from '@/app/(admin)/dashboard/[classId]/weeks/[weekId]/week-router'
import Course from '@/app/(admin)/dashboard/[classId]/weeks/[weekId]/week-screen'

const fixture=vi.hoisted(()=>({mode:'legacy', found:true}))
vi.mock('next/navigation',()=>({redirect:(to:string)=>{throw Error(to)},notFound:()=>{throw Error('404')}}))
vi.mock('@/app/(admin)/dashboard/[classId]/weeks/[weekId]/week-screen',()=>({default:()=>null}))
vi.mock('@/lib/api',()=>({
  getTeacherId:async()=>'teacher',
  getAuth:async()=>{
    const q={select:()=>q,eq:()=>q,maybeSingle:async()=>({data:fixture.found?{class:{learning_mode:fixture.mode}}:null})}
    return {user:{id:'user'},supabase:{from:()=>q}}
  }
}))
const params=Promise.resolve({classId:'class',weekId:'week'})
it('uses the shared week, settings and records for existing classes',async()=>{
 fixture.mode='legacy'
 expect((await WeekRouter({params})).type).toBe(Course)
 expect((await WeekRouter({params,view:'settings'})).type).toBe(Course)
 const records=await WeekRouter({params,view:'records'})
 expect(records.type).toBe(Course)
 expect(records.props.view).toBe('records')
})
it('selects CSAT records and rejects unknown weeks',async()=>{
 fixture.mode='csat'
 expect((await WeekRouter({params,view:'records'})).type).toBe(Course)
 fixture.found=false
 try {await expect(WeekRouter({params})).rejects.toThrow('404')} finally {fixture.found=true}
})
