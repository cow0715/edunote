import { brand } from '@/components/homepage/content'
import { block, type Document } from '@/components/homepage/studio/model'
import type { Item } from '@/components/homepage/studio/catalog'
import type { DemoQuestion } from '@/components/homepage/studio/demo-types'
import type { Answer } from '@/components/homepage/studio/site'

// 홈페이지 회귀 테스트 전용. 실제 학원, 연락처, 재원생, 성적 및 경력을 사용하지 않는다.
const academies: Item[] = [
  ['daechi', '대치', '가람예시학원', '서울 강남구 대치동', '02-XXXX-1101'],
  ['mokdong', '목동', '나래예시학원', '서울 양천구 목동', '02-XXXX-1102'],
  ['junggye', '중계', '다온예시학원', '서울 노원구 중계동', '02-XXXX-1103'],
  ['pyeongchon', '평촌', '라온예시학원', '경기 안양시 동안구 평촌동', '031-XXX-1104'],
].map(([id, area, title, address, phone]) => ({
  ...block(id, title), section: 'academy', fields: { area, phone, address },
}))

const schedules: Item[] = [
  ['daechi', '월', '18:30–21:30', '2027-01-04', '모집 중'],
  ['daechi', '토', '09:00–12:00', '2027-01-09', '대기 접수'],
  ['mokdong', '화', '18:30–21:30', '2027-01-05', '모집 중'],
  ['mokdong', '토', '15:00–18:00', '2027-01-09', '마감 임박'],
  ['junggye', '수', '18:30–21:30', '2027-01-06', '모집 중'],
  ['junggye', '일', '09:00–12:00', '2027-01-10', '모집 중'],
  ['pyeongchon', '목', '18:30–21:30', '2027-01-07', '모집 중'],
  ['pyeongchon', '일', '15:00–18:00', '2027-01-10', '대기 접수'],
].map(([academy, day, time, start, status], index) => ({
  ...block('class-' + academy + '-' + index, index % 2 ? '수능 정규 주말반' : '수능 정규 평일반'),
  section: 'schedule', fields: { academy, day, time, start, status },
}))

const seasons = [
  {
    id: 'syntax', title: '구문 기초', period: '1–3월', book: 'Syntax',
    lesson: '긴 문장에서 수식어를 걷어 내고 주어와 동사를 찾습니다. 관계절이 어디까지 이어지는지도 짚어 봅니다.',
    practice: '짧은 문장에 수식어를 하나씩 붙여 가며 읽는 구문 연습장',
  },
  {
    id: 'reading', title: '기출 독해', period: '4–8월', book: 'Reading',
    lesson: '빈칸에 들어갈 말을 먼저 써 본 뒤 선택지와 비교합니다. 순서·삽입 문제는 앞뒤 문장을 잇는 표현을 찾습니다.',
    practice: '빈칸·순서·삽입 기출문제와 오답 노트',
  },
  {
    id: 'final', title: '실전 완성', period: '9월–수능', book: 'Final',
    lesson: '실제 시험 시간에 맞춰 한 회씩 풉니다. 시간이 부족했다면 어느 문제에서 오래 고민했는지 함께 확인합니다.',
    practice: '실전 모의고사와 문항별 풀이 시간 기록표',
  },
]

export const sampleClasses = schedules.map((b,i) => ({
  id: '00000000-0000-4000-8000-' + String(i+1).padStart(12,'0'),
  name: academies.find(a => a.id === b.fields?.academy)?.fields?.area + ' ' + b.fields?.day + '요반',
}))
const allStudents = { web: false, course: 'all' as const, classIds: [], parents: false }
const byClass = (index: number, parents = false) => ({
  web: false, course: 'classes' as const, classIds: [sampleClasses[index].id], parents,
})
const notices: Item[] = [
  ['winter', '2026-12-14', '모집', '2027 겨울 정규반 모집 · 1월 4일부터 개강',
    '예비 고3·N수생 대상, 주 1회 3시간 수업입니다. 대치·목동·중계·평촌 모두 같은 교재로 진도를 맞춰 나갑니다.\n\n수강 신청은 각 학원에서 받습니다. 대기 신청을 하신 분께는 빈자리가 나는 대로 학원에서 순서대로 연락드립니다.'],
  ['first', '2026-12-12', '수업', '첫 수업 준비물과 구문 진단',
    '필기구와 최근에 풀어 본 영어 지문 한 편을 가져오세요. 해석이 막힌 문장에는 밑줄을 그어 두세요.\n\n첫 시간에는 짧은 구문 진단을 마치고 각자 가져온 문장에서 주어와 동사를 찾습니다. 진단지는 수업 때 나눠 드립니다.'],
  ['calendar', '2026-12-10', '일정', '1월 주차별 진도표',
    '1주차　주어와 동사 찾기\n2주차　전치사구와 분사구 묶기\n3주차　관계절의 시작과 끝 표시하기\n4주차　긴 문장의 핵심을 한 줄로 쓰기\n\n매주 마지막 지문을 다시 읽고 가장 어려웠던 문장 하나를 골라 오세요.'],
  ['textbook', '2026-12-08', '교재', '1월 수업 교재와 받는 곳',
    '1~3월에는 Syntax 한 권만 씁니다. 교재는 등록한 학원에서 안내하는 대로 받아 주세요.\n\nReading과 Final은 각 수업을 시작할 때 따로 안내하겠습니다.'],
  ['open', '2026-12-06', '자료', '구문·빈칸·순서 연습지 3종',
    '자료실에 구문·빈칸·순서 연습지를 올렸습니다. 첫 장은 문제, 두 번째 장은 정답과 해설입니다.'],
  ['waiting', '2026-12-03', '모집', '대치 토요반·평촌 일요반 대기 접수',
    '두 반은 현재 대기 신청만 받습니다. 빈자리가 나면 신청 순서대로 학원에서 연락드립니다.'],
  ['routine', '2026-11-30', '학습', '오답 기록표 쓰는 법',
    '수업 당일에는 내가 고른 답과 그 이유를 적습니다. 다음 날은 해설을 덮고 지문에서 답의 근거를 찾아보세요.\n\n일주일 뒤 같은 문제를 다시 풀고, 처음에 놓친 단어가 있다면 기록표에 남겨 두세요.'],
].map(([id, date, category, title, text], index) => ({
  ...block('notice-' + id, title, text), section: 'notice',
  fields: { date, category, pin: index < 2 ? 'yes' : 'no' },
  ...(['first', 'calendar', 'textbook'].includes(id) ? { audience: { ...allStudents, parents: id === 'first' } } : {}),
}))

export const sampleResources: Item[] = [
  ['syntax', '구문', '긴 문장의 주어와 동사 찾기', '주어와 동사 찾기 3문항 · 정답과 해설', 'html'],
  ['blank', '독해', '빈칸 추론 연습지와 해설', '빈칸 추론 1문항 · 선택지별 해설', 'html'],
  ['order', '독해', '글의 순서를 정하는 연결 단서', '세 문단의 순서를 정하고 단서가 된 표현을 짚어 봅니다.', 'html'],
  ['vocab', '어휘', '문맥으로 익히는 다의어 8개', 'address, claim 등 단어별 뜻 두 가지와 예문', 'csv'],
  ['review', '복습', '일주일 오답 기록표', '처음 고른 답, 틀린 이유, 다시 푼 결과를 적는 양식입니다.', 'csv'],
  ['schedule', '일정', '겨울 정규반 지역별 시간표', '평일반·주말반 개강일, 수업 시간, 모집 현황', 'csv'],
].map(([key, category, title, text, extension]) => ({
  ...block('resource-' + key, title, text), section: 'resource',
  fields: { category, date: '2026-12-06', file: 'sample-' + key, filename: '추지혜 영어_예시_' + title + '.' + extension },
}))

const courseExamples: Item[] = [
  {
    ...block('notice-monday', '대치 월요반 강의실 변경', '1월 11일 월요일 수업은 3층 302호입니다. 평소처럼 오후 6시 30분에 시작합니다.'),
    section: 'notice', audience: byClass(0, true), fields: { date: '2026-12-13', category: '강의실' },
  },
  {
    ...block('resource-monday', '구문 1주차 복습 문장', 'The book I borrowed was short.\n주어와 동사를 찾고, I borrowed가 꾸미는 말에 밑줄을 그어 오세요.'),
    section: 'resource', audience: byClass(0), fields: { date: '2026-12-14', category: '과제' },
  },
  {
    ...block('resource-sunday', '평촌 일요반 빈칸 오답 정리', '교재 18쪽 3번과 19쪽 5번을 다시 풀고, 지문에서 답의 근거가 되는 문장을 하나씩 적어 오세요.'),
    section: 'resource', audience: byClass(7), fields: { date: '2026-12-13', category: '복습' },
  },
  {
    ...block('resource-calendar', '1월 수업 범위', '첫째 주에는 주어와 동사, 둘째 주에는 수식어, 셋째 주에는 관계절을 공부합니다. 넷째 주엔 긴 문장을 한 줄로 정리합니다.'),
    section: 'resource', audience: { ...allStudents, web: true, parents: true },
    fields: { date: '2026-12-01', category: '진도' },
  },
]

const reviews: Item[] = [
  ['구문 수업', '긴 문장을 처음부터 다시 읽는 일이 줄었어요', '문장 끝에 가면 앞에 뭐가 나왔는지 잊어버렸어요. 선생님이 중간에 낀 수식어를 가리고 읽어 보라고 하셨는데, 남은 게 네 단어밖에 안 돼서 놀랐어요.'],
  ['기출 독해', '선택지를 읽기 전에 한 줄 적어요', '빈칸 문제는 보기부터 읽으면 다 맞는 말 같았어요. 그래서 요즘은 보기를 손으로 가리고 빈칸에 들어갈 말을 우리말로 적어 봐요.'],
  ['실전 수업', '맞힌 문제도 다시 보게 됐어요', '②번이랑 ④번 중에 고민하다가 맞히면 그냥 넘어갔거든요. 다음 날 다시 풀었더니 틀려서, 이젠 맞혀도 헷갈린 번호를 옆에 써 둬요.'],
  ['복습', '오답 노트를 짧게 쓰게 됐어요', '매번 해설을 통째로 베끼다가 요즘엔 제가 놓친 부분만 적어요. ‘some을 전부라고 읽음’ 딱 이 정도요.'],
].map(([topic, title, text], index) => ({
  ...block('review-' + index, title, text), section: 'review', visible: index < 3,
  fields: { author: '후기 예시 · ' + topic, approved: index < 3 ? 'yes' : 'no' },
}))

const faq: Item[] = [
  ['고3만 들을 수 있나요?', '예비 고3과 N수생이 함께 듣는 수능 영어 수업입니다. 학교별 내신은 다루지 않습니다.'],
  ['평일반과 주말반 중 한 반만 들으면 되나요?', '네. 주 1회 3시간 수업입니다. 지역과 요일이 달라도 교재와 진도는 같아요.'],
  ['개강 후에 들어가면 지난 진도는 어떻게 따라가나요?', '등록한 학원에 이번 주 진도를 문의해 주세요. 첫 수업 때 지난 단원에서 꼭 풀어 볼 문제를 짚어 드립니다.'],
  ['수강료와 남은 자리는 어디에 문의하나요?', '수강할 학원에 원하는 요일을 말씀해 주세요. 학원별 전화번호는 아래 수강 문의에 있습니다.'],
  ['겨울에는 어떤 문제를 풀어요?', '1월에는 한 문장이 긴 기출 지문을 골라 읽습니다. 자료실의 ‘긴 문장의 주어와 동사 찾기’에 예시가 있어요.'],
].map(([title, text], index) => ({ ...block('faq-' + index, title, text), section: 'faq' }))

const blocks: Item[] = [
  {
    ...block('cover', '추지혜의\n수능 영어', '예비 고3·N수생 겨울 정규반\n주 1회 3시간 · 1월 개강※ 사진과 수업 일정은 예시입니다.', 'portrait', '수능 영어 강사 프로필 예시'),
    section: 'banner',
  },
  {
    ...block('autumn', '수능 직전 실전 특강', '모의고사를 한 회 풀고, 오래 걸린 문제부터 다시 봅니다.'),
    section: 'banner', visible: false, fields: { start: '2026-09-01', end: '2026-10-31' },
  },
  {
    ...block('profile', '추지혜 선생님', '“왜 ③번을 골랐어?”\n맞힌 문제에도 꼭 물어봅니다. ②번과 ③번 사이에서 망설였다면, 지문의 어느 표현 때문에 ②번을 지웠는지 같이 찾아봅니다.', 'lesson', '영어 수업 사진 예시'),
    section: 'profile',
  },
  {
    ...block('method', '예습과 복습', '수업 전에는 해석이 막힌 문장에 밑줄만 그어 오세요. 수업이 끝나면 해설을 덮고 그 문장을 다시 읽어 보세요.'),
    section: 'info',
  },
  ...academies, ...schedules,
  ...seasons.map(({ id, title, lesson, period, book }): Item => ({
    ...block('course-' + id, title, lesson), section: 'course', fields: { period, book },
  })),
  ...seasons.map(({ id, book, period, practice }): Item => ({
    ...block('book-' + id, book, practice, 'book-' + id, book + ' 교재 표지 시안'), section: 'book', fields: { period },
  })),
  ...notices, ...sampleResources, ...courseExamples, ...reviews, ...faq,
]
export const sample: Document = { brand, channel: '', phones: '', blocks }

export const sampleAnswers: Answer[] = [
  {
    id: 'qa-level', category: '수업', title: '긴 문장을 거의 못 읽는데 수업을 따라갈 수 있을까요?',
    body: '단어는 아는데 한 문장이 세 줄만 넘어가도 앞에서 읽은 걸 잊어버려요. 구문 공부를 따로 하고 들어가야 할까요?',
    answer: '겨울반 첫 시간에 바로 그런 문장을 다뤄요. 수식어를 가리고 주어와 동사부터 찾습니다. 자료실의 구문 연습지 첫 문제를 풀어 보면 어떤 수업인지 감이 올 거예요.',
  },
  {
    id: 'qa-classes', category: '수업', title: '대치 월요반이랑 목동 토요반 진도가 같나요?',
    body: '평일에는 대치에서, 주말에는 목동에서 들을 수 있어서 어느 반으로 갈지 고민이에요.',
    answer: '네, 두 반 모두 같은 주에 같은 단원을 배워요. 교재도 같으니 다니기 편한 요일로 고르세요.',
  },
  {
    id: 'qa-book', category: '교재', title: '겨울반 교재는 세 권 다 사야 하나요?',
    body: '커리큘럼에 Syntax, Reading, Final이 있던데 처음부터 다 필요한가요?',
    answer: '1월부터 3월까지는 Syntax 한 권만 써요. Reading과 Final은 해당 수업이 시작할 때 안내합니다.',
  },
  {
    id: 'qa-blank', category: '학습', title: '빈칸 문제에서 보기 두 개가 다 맞아 보여요',
    body: '둘 다 지문에 나온 단어가 들어 있어서 자꾸 헷갈려요. 마지막엔 뭘 보고 골라야 하나요?',
    answer: '두 보기가 어디서 달라지는지 표시해 보세요. 글에는 some students라고 했는데 한쪽 보기만 all students라면, 글에 없던 ‘전부’라는 뜻이 들어갔죠. 이렇게 범위를 바꾼 단어가 있는지 확인해 보세요.',
  },
  {
    id: 'qa-order', category: '학습', title: 'However 앞에는 어떤 문단이 와야 해요?',
    body: '순서 문제에서 However를 찾아도 나머지 두 문단 중에 뭐가 앞에 와야 할지 모르겠어요.',
    answer: 'However 뒤에 “실제로는 시간이 더 걸렸다”가 나온다고 해 볼게요. 그럼 앞에 “시간이 줄어들 거라고 예상했다”가 오면 자연스럽겠죠? 이렇게 앞뒤에서 무엇이 달라졌는지 짝을 지어 보세요.',
  },
  {
    id: 'qa-work', category: '수업', title: '내신 기간에도 수능 진도가 계속 나가나요?',
    body: '학교마다 시험 범위가 다른데 시험 기간에는 어떤 수업을 하는지 궁금해요.',
    answer: '시험 기간에도 같은 진도로 수능 기출을 풉니다. 학교별 시험 범위는 따로 다루지 않아요.',
  },
  {
    id: 'qa-material', category: '기타', title: '연습지에서 문제만 인쇄할 수 있나요?',
    body: '정답이랑 해설은 나중에 보고 싶어요.',
    answer: '인쇄할 때 페이지 범위에 1만 입력하세요. 미리보기에서 문제만 나오는지 확인하고 인쇄하면 돼요.',
  },
  {
    id: 'qa-reading', category: '교재', title: '독해 교재에는 어떤 문제가 실려 있나요?',
    body: '한 회씩 시간을 재고 푸는 모의고사인지, 유형별로 묶인 문제집인지 궁금합니다.',
    answer: 'Reading은 빈칸, 순서, 삽입처럼 유형별로 기출을 묶은 교재예요. 한 회씩 시간을 재는 연습은 Final에서 합니다.',
  },
  {
    id: 'qa-timing', category: '학습', title: '지금부터 시간을 재고 풀어야 할까요?',
    body: '시간을 재기 시작하니까 지문도 다 못 읽고 답부터 골라요.',
    answer: '우선 시간제한 없이 한 문제를 풀어 보세요. 지문을 다 읽었을 때와 답을 골랐을 때 시간을 각각 적으면, 읽는 데 오래 걸리는지 보기를 비교하는 데 오래 걸리는지 알 수 있어요.',
  },
]

// 미답변, 공개 검토 대기, 비공개 답변 상태도 관리 화면에서 각각 확인한다.
const inbox = [
  {
    id: 'qa-inbox-1', category: '학습', title: 'The book 다음에 바로 I가 나와도 되나요?',
    body: '“The book I borrowed was short.”에서 어디를 끊어 읽어야 할지 모르겠어요. book이랑 I가 연달아 나와도 되나요?',
    requested_public: true, answer: null,
  },
  {
    id: 'qa-inbox-2', category: '수업', title: '평촌 일요반 대기 신청은 어디서 하나요?',
    body: '목요일엔 시간이 안 돼서 일요일 수업을 듣고 싶어요. 평촌 학원으로 전화하면 될까요?',
    requested_public: false, answer: null,
  },
  {
    id: 'qa-inbox-3', category: '교재', title: 'Reading은 유형별로 나뉘어 있나요?',
    body: '순서와 삽입이 특히 어려워서 같은 유형을 모아 풀어 보고 싶어요.',
    requested_public: true, answer: null,
  },
  {
    id: 'qa-inbox-4', category: '학습', title: '오답 기록표에 맞힌 문제도 적어도 되나요?',
    body: '근거를 정확히 찾지 못하고 맞힌 문제가 꽤 있어요.',
    requested_public: true, answer: '네. 두 보기 중에서 헷갈렸다면 둘 다 적어 두세요. 다음 날 어느 쪽이 왜 틀렸는지 지문에서 찾아보면 돼요.',
  },
  {
    id: 'qa-inbox-5', category: '기타', title: '전에 남긴 비공개 질문은 어디서 보나요?',
    body: '아직 수업 등록을 안 했는데 지난주에 올린 질문을 다시 볼 수 있을까요?',
    requested_public: false, answer: '네. 질문을 올린 카카오 계정으로 로그인하면 ‘내 질문’에서 볼 수 있어요.',
  },
]

export const sampleQuestions: DemoQuestion[] = [
  ...inbox.map(q => ({ ...q, published: false })),
  ...sampleAnswers.map(q => ({ ...q, requested_public: true, published: true })),
].map((q, index) => ({
  ...q, photo: null, photo_expires_at: null,
  created_at: new Date(Date.UTC(2026, 11, 14, 0) - index * 13 * 60 * 60 * 1000).toISOString(),
}))
