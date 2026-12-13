// 공개 시안 전용 데이터. 승인된 원고, 시간표, 교재와 채널 주소로 교체한다.
export const home = '/teacher'
export const brand = '추지혜 영어'
export const channelUrl: string | null = null
export const menu = [
  { label: '선생님 소개', href: home + '/about' },
  { label: '시간표', href: home + '#schedule' },
  { label: '교재와 진도', href: home + '#books' },
  { label: '공지사항', href: home + '#news' },
  { label: '수강후기', href: home + '/reviews' },
  { label: '수강상담', href: home + '/contact' },
]

export const courseName = '수능 영어 정규반'

// 출강 일정과 공통 과정은 독립적이다. 지역을 바꿔도 학습 단계는 그대로 유지한다.
export const locations = [
  { id: 'area-a', area: 'A지역', academy: '가 학원', day: '월 · 수', time: '18:00 – 20:00', start: '1월 4일' },
  { id: 'area-b', area: 'B지역', academy: '나 학원', day: '화 · 목', time: '19:00 – 21:00', start: '1월 5일' },
  { id: 'area-c', area: 'C지역', academy: '다 학원', day: '토', time: '09:00 – 12:00', start: '1월 9일' },
]

export const stages = [
  {
    id: 'syntax' as const, name: '구문 기초', book: 'Syntax', position: 'left',
    months: ['문장 구조 진단', '수식어와 절 구분', '긴 문장 끊어 읽기', '기출 어법 적용'],
    lesson: '주어와 동사를 찾고 수식어를 묶어 봅니다. 긴 기출 문장의 핵심 의미를 한 줄로 정리합니다.',
    material: '구문 표시와 직독직해를 함께 연습하는 워크북',
  },
  {
    id: 'reading' as const, name: '기출 독해', book: 'Reading', position: 'center',
    months: ['주제와 요지 찾기', '6월 모의평가 분석', '빈칸 추론 훈련', '순서와 삽입 집중'],
    lesson: '핵심 문장과 뒷받침 문장을 구별합니다. 연결어를 가린 채 문단 순서를 정하고, 그 이유를 한 줄로 설명합니다.',
    material: '수능과 모의평가 지문을 전개 방식별로 엮은 독해 연습서',
  },
  {
    id: 'final' as const, name: '실전 완성', book: 'Final', position: 'right',
    months: ['9월 모의평가 분석', '시간 배분 훈련', '수능 직전 총정리', '수능 기출 해설'],
    lesson: '제한 시간 안에 기출 세트를 풀고, 헷갈린 선택지를 지문과 대조합니다. 다음 시간에는 같은 유형의 새 문제로 다시 확인합니다.',
    material: '실전 모의고사와 유형별 오답 기록지',
  },
]

export const features = [
  ['문장의 뼈대 찾기', '긴 문장에서 주어와 동사를 먼저 표시하고, 수식어를 하나씩 붙이며 의미가 어떻게 달라지는지 살펴봅니다.'],
  ['선택지의 근거 설명하기', '정답을 고른 뒤 지문에서 결정적인 한 줄을 찾습니다. 다른 선택지를 지운 이유도 자기 말로 설명해 봅니다.'],
  ['틀린 문제 다시 풀기', '단어를 몰랐는지, 문장 연결을 놓쳤는지 기록합니다. 다음 수업에서 비슷한 지문을 만나면 같은 방법으로 다시 풀어 봅니다.'],
]

export const reviews = [
  {
    id: 'sentence', stage: 'syntax', course: '구문 기초',
    title: '긴 문장을 만나면 먼저 동사부터 찾아요',
    detail: '처음엔 주어 바로 뒤에 동사가 나올 거라고 생각했어요. 그래서 주어를 꾸미는 말이 길어지면 중간에 나온 동사를 문장 전체의 동사로 읽곤 했어요.\n\n수업에서 수식어를 종이로 가리고 남은 문장만 소리 내어 읽어 봤어요. 집에서는 같은 문장을 다시 펴고, 가렸던 부분이 어떤 단어를 설명하는지 화살표로 이어 봅니다.',
    text: '예전엔 문장이 길어지면 아는 단어만 이어 붙였어요. 이제는 동사부터 찾고, 어디까지가 주어인지 괄호를 쳐 봐요.',
  },
  {
    id: 'sequence', stage: 'reading', course: '기출 독해',
    title: '문단 사이를 잇는 단서에 밑줄을 그었어요',
    detail: '순서 문제를 풀 때는 첫 문장만 해석하고 나머지는 느낌으로 골랐어요. 해설을 읽을 때는 다 맞는 말 같아서 다음 문제에서도 똑같이 막혔고요.\n\n이제는 this change가 나오면 앞에서 무엇이 바뀌었는지 찾아요. 앞 문단에 그 변화가 없으면 일단 두 문단을 붙이지 않고 다른 조합부터 확인해요.',
    text: '글의 순서를 맞히고도 왜 그 순서인지 설명하기가 어려웠어요. 앞 문장과 이어지는 단어를 표시하니 흐름이 보였어요.',
  },
  {
    id: 'choices', stage: 'final', course: '실전 완성',
    title: '마지막 두 선지에서 고민할 때 달라진 점',
    detail: '저는 본문에 나온 단어가 많이 보이는 선택지에 끌렸어요. 수업 시간에 틀린 선택지를 한 단어만 바꿔 맞는 문장으로 만들어 보면서 이유를 알았어요.\n\n지문에는 some이라고 쓰여 있는데 선지에서는 all로 바뀐 식이었죠. 요즘 오답노트에는 틀린 이유와 함께 제가 다시 쓴 선지를 나란히 남깁니다.',
    text: '두 개의 답이 남으면 늘 고민했는데, 선지에서 지문과 다른 단어 하나를 찾아보는 습관이 생겼어요.',
  },
]

const previewNotices = [
  {
    id: 'winter', category: '모집', pinned: true, date: '2026.12.10',
    attachment: { name: '겨울방학 예시 시간표.csv', href: home + '/schedule.csv' },
    title: '2027 겨울방학 수능 영어 신규 수강생 모집 안내',
    body: '겨울방학부터 모든 지역에서 같은 수능 영어 과정을 시작합니다. 출강 학원마다 개강일과 수업 시간이 다릅니다.\n\n가까운 지역의 수업을 확인하고 해당 학원에 등록 방법과 잔여 좌석을 문의해 주세요.',
    link: { label: '반별 시간표 보기', href: home + '/classes' },
  },
  {
    id: 'materials', category: '수업', pinned: false, date: '2026.12.12',
    title: '1월 개강반 교재와 첫 수업 준비물',
    body: '첫 수업에는 필기구와 복습용 노트를 준비해 주세요. 모든 출강 학원에서 같은 교재를 사용합니다. 수업 안내에서 표지와 교재명을 함께 확인해 주세요.',
    link: { label: '교재 확인하기', href: home + '/classes#books' },
  },
  {
    id: 'course-login', category: '학습관', pinned: false, date: '2026.12.08',
    title: '내 수업에서 학습 기록을 확인하는 방법',
    body: '상단의 ‘내 수업’을 누르고 카카오로 로그인해 주세요. 처음 연결하는 학생은 담당 선생님께 받은 초대코드를 입력해 주세요.\n\n연결을 마치면 학습관에서 수업 기록과 오답을 확인할 수 있습니다.',
    link: { label: '내 수업 열기', href: '/course' },
  },
  {
    id: 'calendar', category: '수업', pinned: false, date: '2026.12.03',
    title: '2027 연간 커리큘럼과 월별 수업 일정',
    body: '올해의 학습 주제와 시험 대비 기간을 정리했습니다. 모든 지역에 공통으로 적용하는 학습 계획입니다.',
    link: { label: '연간 일정 보기', href: home + '/classes#calendar' },
  },
]

export const notices = previewNotices.sort((a, b) =>
  Number(b.pinned) - Number(a.pinned) || b.date.localeCompare(a.date)
)
