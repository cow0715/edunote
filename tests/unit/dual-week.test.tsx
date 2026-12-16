import {it,expect,vi} from 'vitest'
import WeekRouter from '@/app/(admin)/dashboard/[classId]/weeks/[weekId]/week-router'
import School from '@/app/(admin)/dashboard/[classId]/weeks/[weekId]/school-week'
import Course from '@/app/(admin)/dashboard/[classId]/weeks/[weekId]/week-screen'

const fixture=vi.hoisted(()=>({mode:'legacy', found:true}))
vi.mock('next/navigation',()=>({redirect:(to:string)=>{throw Error(to)},notFound:()=>{throw Error('404')}}))
vi.mock('@/app/(admin)/dashboard/[classId]/weeks/[weekId]/school-week',()=>({default:()=>null}))
vi.mock('@/app/(admin)/dashboard/[classId]/weeks/[weekId]/week-screen',()=>({default:()=>null}))
vi.mock('@/lib/api',()=>({
  getTeacherId:async()=>'teacher',
  getAuth:async()=>{
    const q={select:()=>q,eq:()=>q,maybeSingle:async()=>({data:fixture.found?{class:{learning_mode:fixture.mode}}:null})}
    return {user:{id:'user'},supabase:{from:()=>q}}
  }
}))
const params=Promise.resolve({classId:'class',weekId:'week'})
it('selects the original school week and redirects course-only settings',async()=>{
 fixture.mode='legacy'
 expect((await WeekRouter({params})).type).toBe(School)
 await expect(WeekRouter({params,view:'settings'})).rejects.toThrow('/dashboard/class/weeks/week')
})
it('selects CSAT records and rejects unknown weeks',async()=>{
 fixture.mode='csat'
 expect((await WeekRouter({params,view:'records'})).type).toBe(Course)
 fixture.found=false
 try {await expect(WeekRouter({params})).rejects.toThrow('404')} finally {fixture.found=true}
})
