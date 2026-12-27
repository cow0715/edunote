export default function CourseLoading(){
  return <main role="status" className="learner-app mx-auto grid max-w-[430px] gap-4 px-4 pt-8 text-sm font-semibold text-[var(--share-body2)]">
    수업 정보를 불러오고 있어요.
    <div aria-hidden className="h-52 rounded-[20px] bg-[var(--share-card)] motion-safe:animate-pulse"/>
    <div aria-hidden className="h-24 rounded-[20px] bg-[var(--share-card)] motion-safe:animate-pulse"/>
  </main>
}
