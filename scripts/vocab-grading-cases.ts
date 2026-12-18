type Case = { number: number; english_word: string; correct_answer: string; student_answer: string; expected: boolean; why: string }

// 기존 기대값을 보존한다. 일부 품사/-ed 사례는 현재 규칙과 충돌하므로 정확도는 확정 기준이 아니다.
// 모델 교체 평가는 교사가 기대값을 확정한 뒤 실행해야 한다. 이 구조 변경에서 채점 정책은 바꾸지 않는다.
export const CASES: Case[] = [
  // ── 다의어: correct_answer 에 없어도 사전적 뜻이면 정답 ──
  { number: 1, english_word: 'run', correct_answer: '달리다', student_answer: '운영하다', expected: true, why: '다의어, 동사 유지' },
  { number: 2, english_word: 'run', correct_answer: '달리다', student_answer: '경영하다', expected: true, why: '다의어' },
  { number: 3, english_word: 'address', correct_answer: '주소', student_answer: '연설하다', expected: true, why: '다의어 (명사→동사지만 address 자체가 두 품사)' },
  { number: 4, english_word: 'address', correct_answer: '주소', student_answer: '다루다', expected: true, why: '다의어 (문제를 다루다)' },
  { number: 5, english_word: 'bank', correct_answer: '은행', student_answer: '강둑', expected: true, why: '다의어' },
  { number: 6, english_word: 'fine', correct_answer: '좋은', student_answer: '벌금', expected: true, why: '다의어 (형용사/명사 모두 fine 의 품사)' },
  { number: 7, english_word: 'book', correct_answer: '책', student_answer: '예약하다', expected: true, why: '다의어' },
  { number: 8, english_word: 'match', correct_answer: '경기', student_answer: '어울리다', expected: true, why: '다의어' },
  { number: 9, english_word: 'present', correct_answer: '선물', student_answer: '현재의', expected: true, why: '다의어' },
  { number: 10, english_word: 'present', correct_answer: '선물', student_answer: '발표하다', expected: true, why: '다의어' },
  { number: 11, english_word: 'object', correct_answer: '물체', student_answer: '반대하다', expected: true, why: '다의어' },
  { number: 12, english_word: 'suit', correct_answer: '정장', student_answer: '어울리다', expected: true, why: '다의어' },
  { number: 13, english_word: 'firm', correct_answer: '회사', student_answer: '단단한', expected: true, why: '다의어' },
  { number: 14, english_word: 'spring', correct_answer: '봄', student_answer: '용수철', expected: true, why: '다의어' },
  { number: 15, english_word: 'charge', correct_answer: '요금', student_answer: '충전하다', expected: true, why: '다의어' },
  // ── 유사어 관대 (같은 뜻의 다른 표현) ──
  { number: 16, english_word: 'inevitable', correct_answer: '불가피한', student_answer: '피할 수 없는', expected: true, why: '동의 표현' },
  { number: 17, english_word: 'demonstrate', correct_answer: '보여주다', student_answer: '증명하다', expected: true, why: '사전적 뜻' },
  { number: 18, english_word: 'considerable', correct_answer: '상당한', student_answer: '꽤 많은', expected: true, why: '동의 표현' },
  { number: 19, english_word: 'abandon', correct_answer: '버리다', student_answer: '포기하다', expected: true, why: '사전적 뜻' },
  { number: 20, english_word: 'restrict', correct_answer: '제한하다', student_answer: '한정하다', expected: true, why: '동의' },
  // ── 명백한 오답 ──
  { number: 21, english_word: 'abandon', correct_answer: '버리다', student_answer: '유지하다', expected: false, why: '반의어' },
  { number: 22, english_word: 'provoke', correct_answer: '자극하다', student_answer: '칭찬하다', expected: false, why: '무관' },
  { number: 23, english_word: 'necessary', correct_answer: '필수적인', student_answer: '불필요한', expected: false, why: '반의어' },
  { number: 24, english_word: 'diminish', correct_answer: '줄어들다', student_answer: '증가하다', expected: false, why: '반의어' },
  // ── 품사 불일치 (규칙: 엄격) ──
  { number: 25, english_word: 'considerable', correct_answer: '상당한', student_answer: '고려하다', expected: false, why: 'consider 와 혼동, 품사 다름' },
  { number: 26, english_word: 'considerate', correct_answer: '사려 깊은', student_answer: '고려하다', expected: false, why: '품사 다름' },
  { number: 27, english_word: 'economic', correct_answer: '경제의', student_answer: '경제', expected: false, why: '형용사→명사' },
  { number: 28, english_word: 'various', correct_answer: '다양한', student_answer: '다양성', expected: false, why: '형용사→명사' },
  { number: 29, english_word: 'evaluate', correct_answer: '평가하다', student_answer: '평가', expected: false, why: '동사 뜻에 명사형만 쓴 답은 오답' },
  { number: 30, english_word: 'restrict', correct_answer: '제한하다', student_answer: '제한', expected: false, why: '동사 뜻에 명사형만 쓴 답은 오답' },
  // ── 표기와 오타 ──
  { number: 31, english_word: 'sustain', correct_answer: '유지하다', student_answer: '유지 하다', expected: true, why: '띄어쓰기' },
  { number: 32, english_word: 'phenomenon', correct_answer: '현상', student_answer: '현삼', expected: false, why: '오타로 다른 단어 (인삼류) — 규칙: 다른 유효 단어가 되면 오답' },
  { number: 33, english_word: 'hypothesis', correct_answer: '가설', student_answer: '가셜', expected: true, why: '단순 오타, 다른 단어 아님' },
  // ── -ing / -ed 구분 (규칙 명시) ──
  { number: 34, english_word: 'interesting', correct_answer: '흥미로운', student_answer: '흥미를 느끼는', expected: false, why: 'interested 뜻' },
  { number: 35, english_word: 'interested', correct_answer: '흥미를 느끼는', student_answer: '흥미로운', expected: false, why: 'interesting 뜻' },
  { number: 36, english_word: 'boring', correct_answer: '지루한', student_answer: '지루한', expected: true, why: '정답' },
  { number: 37, english_word: 'bored', correct_answer: '지루해하는', student_answer: '지루한', expected: false, why: 'boring 뜻' },
  // ── 영어 베껴쓰기 / 빈칸 ──
  { number: 38, english_word: 'genuine', correct_answer: '진짜의', student_answer: 'genuine', expected: false, why: '영어 그대로' },
  { number: 39, english_word: 'legitimate', correct_answer: '합법적인', student_answer: '', expected: false, why: '미기재' },
  // ── 뜻 여러 개 중 하나만 맞음 ──
  { number: 40, english_word: 'implement', correct_answer: '시행하다 / 도구', student_answer: '도구', expected: true, why: '여러 뜻 중 하나' },
  { number: 41, english_word: 'implement', correct_answer: '시행하다 / 도구', student_answer: '시행하다, 무기', expected: true, why: '하나 맞고 하나 틀림 — 규칙: 하나만 맞으면 정답' },
  { number: 42, english_word: 'objective', correct_answer: '목표', student_answer: '객관적인', expected: true, why: '다의어 (명사/형용사 둘 다 objective)' },
]
