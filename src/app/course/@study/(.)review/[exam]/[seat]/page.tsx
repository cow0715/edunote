import ReviewPage from '@/app/course/review/[exam]/[seat]/page'
import { StudyOverlay } from '@/components/course/course-practice'

export default function OverlayPage(props: Parameters<typeof ReviewPage>[0]) {
  return <StudyOverlay><ReviewPage {...props}/></StudyOverlay>
}
