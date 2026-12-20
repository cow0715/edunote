/* These local images are rendered by both Pages and Next. */
/* eslint-disable @next/next/no-img-element */
const assets = '/revision/'

const profile = [
  '現 미래탐구 ｜ 학림학원',
  '고려대학교 영어교육과 졸업',
  '중등임용시험(서울) 합격',
  '前 공립 고등학교 정교사',
  '前 전국연합학력평가 고3 출제위원 및 검토위원',
  '前 한국교육과정평가원 서·논술형 채점위원',
  '2022 개정 영어 1·2 교과서 해설서·평가문제집 집필\u00a0등',
]

export function GreetingPage() {
  return <section className="revision-greeting wrap">
    <div className="revision-greeting-layout">
      <div className="greetingPhoto">
        <img className="revision-greeting-portrait" src={assets+'greeting_photo_full_web.jpg'} width={840} height={1600} alt="추지혜 선생님" decoding="async"/>
      </div>
      <div>
        <h2>인사말</h2>
        <div className="revision-greeting-body">
        <p>안녕하세요.<br/>출제자의 시선으로 수능 영어를 가르치는 <span className="keepTogether">추지혜입니다.</span></p>
        <p>임용시험 합격 후 고등학교에서<br/>10년 넘게 학생들을 지도했습니다.</p>
        <p>학교 내신 시험 출제<br/>전국 연합 학력평가 출제위원<br/>한국교육과정평가원 채점위원으로 활동하고<br/>각종 고등 영어 문제집을 집필, 검토하였습니다.</p>
        <p>시험이 어떻게 출제되고 어떤 학생들이 1등급을 받는지<br/>또한 어떻게 해야 성적을 올릴 수 있는지<br/>현장에서 직접 경험하고 전문성을 쌓았습니다.</p>
        <h3>1. 출제자의 눈으로 본 전략적 학습법</h3>
        <p>시험을 만드는 사람의 시선에서,<br/>무엇이 중요한 문제이고 어떻게 답을 찾아야 하는지<br/>그 원리를 나눕니다.</p>
        <h3>2. 흔들리지 않는 1등급을 위한 인사이트</h3>
        <p>단순한 해설과 설명을 넘어<br/>변화하는 입시 환경 속 들쑥날쑥한 난이도에서도<br/>흔들리지 않는 실력을 위한 학습 방향을 제시합니다.</p>
        <h3>3. 성장을 이끄는 1:1 밀착 케어</h3>
        <p>학생들의 모든 TEST를 누적 분석한<br/>개인별 성적 프로그램을 바탕으로 개인별 맞춤형 관리를 진행합니다.</p>
        <p>&apos;2027년 11월 18일&apos;이라는 결승점까지<br/>자신감있게 달릴 수 있도록,<br/>목표하는 기록을 반드시 가질 수 있도록<br/>확신의 페이스 메이커가 되어드리겠습니다.</p>
        <p className="greetingSignature">추지혜 드림</p>
        </div>
        <div className="revision-greeting-profile">
      <h2>약력</h2><ul>{profile.map(item=><li key={item}>{item}</li>)}</ul>
        </div>
      </div>
    </div>
  </section>
}

const mainBooks = [
  { season: 'SEASON 01', title: '추세전환', description: '독해편 · 구문편', covers: ['book_s1_reading.png'] },
  { season: 'SEASON 02', title: '기출지혜', description: '대의편 · 논리편', covers: ['book_s2_logic.png'] },
  { season: 'SEASON 03', title: '추격삼점', description: '대의편 · 논리편', covers: ['book_s3_logic.png'] },
  {
    season: 'SEASON 04', title: '필승지혜',
    description: '실전편 · 모의고사',
    covers: ['book_s4_practice.png'],
  },
]

const supplementaryBooks = [
  { title: '출제자의 시선', description: '해설서', covers: ['book_eye.png'] },
  { title: '출제자의 문장', description: '문장 구문 분석 및 의도 확인', covers: ['book_sentence.png'] },
  { title: '출제자의 어휘', description: '어휘 · 예문 수록', covers: ['book_vocab.png'] },
  { title: '낭중지추', description: '주간 과제 · 실전 해설', covers: ['book_weekly.png'] },
  { title: '출제자의 시선 모의고사', description: '시즌별 자체 모의고사', covers: ['mock_full_01_cover.png'] },
]

function Textbook({ season, title, description, covers }: {
  season?: string
  title: string
  description: string
  covers: string[]
}) {
  return (
    <li className="revision-book" data-season={season?.slice(-1)}>
      <div className="revision-book-covers" data-paired={covers.length === 2}>
        {covers.map((image, index) => (
          <img
            key={image}
            src={assets + image}
            alt={covers.length === 2 ? title + (index === 0 ? ' 하프 표지' : ' 풀 표지') : title + ' 표지'}
            decoding="async"
            loading={season ? 'eager' : 'lazy'}
          />
        ))}
      </div>
      {season && <small>{season}</small>}
      <h3>{title}</h3>
      <p>{description}</p>
    </li>
  )
}

export function BooksPage() {
  return (
    <section className="revision-books">
      <div className="wrap revision-editorial-wrap">
        <div className="revision-book-group">
          <h2>본교재</h2>
          <ul className="revision-books-grid">{mainBooks.map(book => <Textbook key={book.title} {...book} />)}</ul>
        </div>
        <div className="revision-book-group">
          <h2>부교재</h2>
          <ul className="revision-books-grid supplementaryBooks">{supplementaryBooks.map(book => <Textbook key={book.title} {...book} />)}</ul>
        </div>
      </div>
    </section>
  )
}
