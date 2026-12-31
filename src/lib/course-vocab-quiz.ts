export type SourceItem = {
  id: string
  vocab_word: { english_word: string; correct_answer: string | null } | null
  vocab_word_variant: { word: string; meaning: string | null } | null
}

export type QuizWord = { id: string; word: string; meaning: string }
export type QuizItem = QuizWord & { paper?: true; answer?: string; verdict?: 'correct' | 'wrong' | 'review' }
export type QuizRound = QuizItem[]
export type SelfMark = { id: string; missed: boolean }

function shuffle<T>(values: T[]) {
  const copy = [...values]
  for (let i = copy.length - 1; i > 0; i--) {
    const other = Math.floor(Math.random() * (i + 1))
    ;[copy[i], copy[other]] = [copy[other], copy[i]]
  }
  return copy
}

export function paperResult(words: QuizWord[], marks: SelfMark[]): QuizRound {
  const missed=new Map(marks.map(mark=>[mark.id,mark.missed]))
  if (!words.length || words.length!==marks.length || missed.size!==marks.length ||
      words.some(w=>!missed.has(w.id) || !w.word.trim() || (missed.get(w.id) && !w.meaning.trim()))) {
    throw new Error('문항 목록과 오답 단어의 등록된 뜻을 확인해 주세요.')
  }
  return words.map(w=>({...w,paper:true,verdict:missed.get(w.id)?'wrong':'correct'}))
}

// Store the sampled set once so refreshing or resuming cannot change the questions.
export function confirmationRound(words: QuizWord[], marks: SelfMark[]): QuizRound {
  const paper = paperResult(words, marks)
  const wrong = paper.filter(item => item.verdict === 'wrong')
  const correct = paper.filter(item => item.verdict === 'correct' && item.meaning.trim())
  const sample = shuffle(correct).slice(0, Math.ceil(correct.length / 5))
  if (!wrong.length && !sample.length) throw new Error('온라인시험에 필요한 단어 뜻을 확인해 주세요.')
  return shuffle([...wrong, ...sample]).map(({id,word,meaning}) => ({id,word,meaning}))
}

export function sourceWords(rows: SourceItem[]): QuizWord[] {
  return rows.map(({id,vocab_word,vocab_word_variant})=>({
    id,word:(vocab_word_variant?vocab_word_variant.word:vocab_word?.english_word)??'',
    meaning:(vocab_word_variant?vocab_word_variant.meaning:vocab_word?.correct_answer)??'',
  }))
}

function normalize(value: string) {
  return value.normalize('NFC').trim().replace(/[.。]+$/u, '').trim().replace(/\s+/gu, ' ')
}

// Both the student screen and the server use the saved first-round vocabulary.
// Stable ordering keeps the same choice number valid after a page refresh.
export function retryChoices(item: QuizWord, pool: QuizWord[], roundIndex: number): string[] {
  const meaning = item.meaning.trim()
  if (!meaning) throw new Error(item.word+'의 등록된 뜻이 비어 있어 재시험을 출제할 수 없습니다.')
  const parts = (value:string) => value.split(/[,;/\n·]/u).map(normalize).filter(Boolean)
  const used = new Set(pool.filter(w=>w.word.trim().toLowerCase()===item.word.trim().toLowerCase())
    .flatMap(w=>parts(w.meaning)))
  parts(meaning).forEach(part=>used.add(part))
  function order(label:string) {
    let hash=2166136261
    for (const c of roundIndex+'|'+item.id+'|'+label) hash=Math.imul(hash ^ c.charCodeAt(0),16777619)
    return hash >>> 0
  }
  const rank=(a:string,b:string)=>order(a)-order(b)
  const candidates=pool.map(w=>w.meaning.trim()).sort(rank)
  const options=[meaning]
  for (const candidate of [...candidates,'관찰하다','지연시키다','축적하다','분리하다','증명하다','계산하다']) {
    const terms=parts(candidate)
    if (!terms.length || terms.some(term=>used.has(term))) continue
    options.push(candidate)
    terms.forEach(term=>used.add(term))
    if (options.length===4) break
  }
  return options.sort(rank)
}

export function gradeQuizAnswer(item: QuizItem, pool: QuizWord[], index: number, form: FormData): QuizItem {
  if (index<0 || item.paper) throw new Error('첫 시험에서 틀린 번호만 선택해 주세요.')
  const choices=retryChoices(item,pool,index)
  const value=form.get('choice-'+item.id)
  if (typeof value!=='string' || (value!=='' && !choices.some((_,i)=>String(i+1)===value))) {
    throw new Error('재시험 보기를 다시 선택해 주세요.')
  }
  const answer=choices[Number(value)-1]??''
  return {...item,answer,verdict:answer===item.meaning.trim()?'correct':'wrong'}
}

export function passedFirstRound(correct:number,total:number){
  return total>0&&correct*10>=total*9
}

export function vocabProgress(rounds:QuizRound[],marks?:SelfMark[]){
  const last=rounds.at(-1)
  if(last)return roundStatus(last,rounds.length-1)
  if(!marks)return 'input'
  return marks.some(item=>item.missed)?'retry':'passed'
}

export function roundStatus(round: QuizRound, index: number) {
  if (!round.length || round.some(item => !item.verdict)) return 'open'
  if (round.some(item => item.verdict === 'review')) return 'review'
  const correct = round.filter(item => item.verdict === 'correct').length
  const passed=index===0&&!round[0]?.paper?passedFirstRound(correct,round.length):correct===round.length
  return passed?'passed':'retry'
}

export function retryRound(round: QuizRound, index: number): QuizRound {
  if (roundStatus(round, index) !== 'retry') throw new Error('재시험 대상이 아닙니다.')
  return shuffle(round.filter(item => item.verdict === 'wrong').map(({id, word, meaning}) => ({id, word, meaning})))
}

export function vocabMistakes(marks: SelfMark[], rounds: QuizRound[], words: QuizWord[]) {
  const source = new Map(words.map(word => [word.id, word]))
  for (const round of rounds) for (const word of round) source.set(word.id, word)
  const mistakes = new Map<string, { word: string; meaning: string; completed: boolean }>()
  function record(id: string, completed: boolean) {
    const item = source.get(id)
    const word = item?.word || '단어 정보 없음'
    const meaning = item?.meaning ?? ''
    const key = item ? JSON.stringify([word.trim().toLowerCase(), meaning.trim()]) : id
    if (!completed || mistakes.has(key)) mistakes.set(key, { word, meaning, completed })
  }
  for (const mark of marks) if (mark.missed) record(mark.id, false)
  for (const round of rounds) {
    for (const item of round) {
      if (item.paper && item.verdict==='correct') continue
      if (item.verdict === 'wrong' || item.verdict === 'correct') record(item.id, item.verdict === 'correct')
    }
  }
  return [...mistakes.values()]
}
