import TypePracticePage from '@/app/course/practice/type/page'
import { StudyOverlay } from '@/components/course/course-practice'

export default function OverlayPage(props: Parameters<typeof TypePracticePage>[0]) {
  return <StudyOverlay><TypePracticePage {...props}/></StudyOverlay>
}
