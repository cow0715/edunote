'use client'

import { CourseTextBoard, type BoardText } from '@/components/course/course-board'

const lesson: BoardText = {
  id: 'insertion', section: 'resource', category: '3주차', date: '2027-01-20', pinned: false,
  title: '문장 삽입을 푸는 두 가지 단서',
  text: '① 지시어가 가리키는 대상을 찾아요.\n“The team drew a new map. This map showed only the main trails.”\nThis map은 앞 문장의 a new map을 가리켜요. 지시어가 있다면 바로 앞 문장에 그 대상이 등장했는지 살펴보세요.\n\n② 연결어 앞뒤의 관계를 확인해요.\n“The park was cool. But the streets were hot.”\nBut 앞의 cool과 뒤의 hot처럼 서로 대조되는 표현에 밑줄을 그으면 문장이 들어갈 자리가 보여요.',
}

const studentPosts: BoardText[] = [
  {
    id: 'review', section: 'notice', category: '복습', date: lesson.date, pinned: true,
    title: '3주차 모의고사 복습 안내',
    text: '오답노트에서 틀린 문제의 해설을 읽고 답을 고른 근거를 한 문장으로 적어 보세요. 문장 삽입이 어렵다면 자료실에서 두 가지 단서를 먼저 확인하세요.',
  },
  lesson,
  {
    id: 'sequence', section: 'resource', category: '2주차', date: '2027-01-13', pinned: false,
    title: '글의 순서와 시간 표현',
    text: 'first, later, finally에 동그라미를 쳐 보세요.\n\n“First, we planted the seeds. A week later, we saw green shoots.”\n\n시간 표현과 함께 사건의 순서를 생각해 보세요. 씨앗을 심는 일이 새싹을 발견하는 일보다 먼저예요.',
  },
  {
    id:'reference', section:'resource', category:'1주차', date:'2027-01-06', pinned:false,
    title:'지시어와 연결어 찾기',
    text:'“A bird landed on the fence. It carried a small twig.”\n\nIt이 가리키는 말을 첫 문장에서 찾아보세요. 두 문장에 같은 새가 등장하죠. 이번에는 however, so 같은 연결어가 앞 문장과 어떤 관계를 나타내는지 표시해 보세요.',
  },
]
const parentPosts: BoardText[] = [
  {
    id: 'report', section: 'notice', category: '수업 안내', date: lesson.date, pinned: true,
    title: '3주차 재시험 결과 확인 방법',
    text: '주간기록에서 3주차를 선택해 주세요. 모의고사 최초 점수는 재시험을 통과해도 바뀌지 않아요. 재시험 진행 상황을 함께 보시면 자녀의 복습 과정을 확인할 수 있어요.',
  },
  lesson,
]

export function GuideBoard({parent, resources = false}: {parent: boolean; resources?: boolean}) {
  const role = parent ? 'parent' : 'student'
  return <CourseTextBoard key={role + (resources ? '/resources' : '/home')}
    posts={parent ? parentPosts : studentPosts}
    resources={resources}
    onBack={() => { window.location.hash = role + '/home' }}
    onResources={parent ? () => { window.location.hash = role + '/resources' } : undefined}
  />
}
