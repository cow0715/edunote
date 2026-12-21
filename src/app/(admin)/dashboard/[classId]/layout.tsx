import { loadCoursePanel } from '@/app/course/load-panel'
import { CourseLoaderProvider } from '@/components/course/course-panel'

export default function ClassLayout({ children }: { children: React.ReactNode }) {
  return <CourseLoaderProvider loadAction={loadCoursePanel}>{children}</CourseLoaderProvider>
}
