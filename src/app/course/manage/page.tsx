import { CourseManagement } from '@/components/course/course-management'

export default async function CourseManage({searchParams}:{searchParams:Promise<{classId?:string;weekId?:string;role?:string;tab?:string}>}){
  return <CourseManagement params={await searchParams}/>
}
