import { CourseManagement } from '@/components/course/course-management'

export default async function WeekOperations({params,searchParams}:{searchParams:Promise<{tab?:string}>;params:Promise<{classId:string;weekId:string}>}){
  return <CourseManagement params={{...await params,tab:(await searchParams).tab}} fromWeek/>
}
