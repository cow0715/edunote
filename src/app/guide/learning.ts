import type { ShareData } from '@/app/share/[token]/share-types'
import { gradeCourseAttempt } from '@/lib/course-exam'
import { vocabMistakes, type QuizRound } from '@/lib/course-vocab-quiz'
import type { MockRound } from '@/lib/mock-retries'

// No identifiers, keys, papers or marks from a student account.
export const questions = [
  {
    number: 38, type: '문장 삽입', prompt: '주어진 문장이 들어갈 곳을 고르세요.',
    lead: 'But the streets were still too hot for walkers.',
    text: 'Our town planted trees in a park. ① The park soon became much cooler. ② So we planted trees along the roads too. ③ Their branches now shade the sidewalks. ④ More people walk to work. ⑤',
    answer: 2, hint: '공원은 시원해졌지만 거리는 여전히 더웠죠. 이 대조가 도로에도 나무를 심은 이유로 이어져요.',
  },
  {
    number: 36, type: '글의 순서', prompt: '첫 문장 다음에 이어질 순서를 고르세요.',
    lead: 'I found a tiny seed in my pocket.',
    text: '(A) A week later, a green shoot appeared.\n(B) I planted it in a pot that evening.\n(C) That little shoot grew into a sunflower.\n\n① A–B–C　② A–C–B　③ B–A–C\n④ B–C–A　⑤ C–A–B',
    answer: 3, hint: 'it은 씨앗, That little shoot은 앞에서 나온 새싹을 가리켜요. 씨앗을 심고 새싹이 난 뒤 꽃이 피는 순서예요.',
  },
  {
    number: 39, type: '문장 삽입', prompt: '주어진 문장이 들어갈 곳을 고르세요.',
    lead: 'This second version was much easier to read.',
    text: 'We made a map for visitors. ① It showed every path in the forest. ② Many visitors got lost. ③ We drew another map with only the main trails. ④ Fewer people asked for directions. ⑤',
    answer: 4, hint: 'This second version은 주요 산책로만 표시한 두 번째 지도예요. 새 지도를 그린 문장 바로 뒤가 자연스러워요.',
  },
]

const wordList = [
  ['shade', '그늘을 드리우다', 'Trees shade the sidewalk.'],
  ['shoot', '새싹', 'A green shoot appeared.'],
  ['trail', '산책로', 'Stay on the marked trail.'],
  ['direction', '방향', 'Can you point me in the right direction?'],

  ['clue','단서','Use the clues in the text.'], ['attempt','시도','Every attempt counts.'],
  ['evidence','근거','Find evidence in the text.'], ['contrast','대조','Notice the contrast.'],
  ['connect','연결하다','Connect the two ideas.'], ['branch','나뭇가지','A bird landed on the branch.'],
  ['seed','씨앗','The seed grew into a flower.'], ['plant','심다','We plant trees.'],
  ['appear','나타나다','Stars appear at night.'], ['main','주요한','Identify the main idea.'],
  ['version','판본','I read the first version.'], ['reduce','줄이다','Trees reduce heat.'],
  ['visitor','방문객','The visitor asked a question.'], ['environment','환경','Protect the environment.'],
  ['provide','제공하다','Leaves provide shade.'], ['increase','증가하다','Costs may increase.'],
  ['follow','따르다','Follow the signs.'], ['result','결과','Check the result.'],
  ['meaning','의미','Explain the meaning.'], ['reason','이유','What is the reason?'],
  ['growth','성장','Plants need light for growth.'], ['focus','집중하다','Focus on the question.'],
  ['context','맥락','Consider the context.'], ['support','뒷받침하다','Facts support the claim.'],
  ['sequence','순서','Put the events in sequence.'], ['describe','묘사하다','Describe the scene.'],
]

export const history = [
  {date:'2027-01-06', mock:38, vocab:24, homework:4, topic:'지시어와 연결어', misses:[20,23,29,31,34,36,39]},
  {date:'2027-01-13', mock:40, vocab:27, homework:5, topic:'글의 순서', misses:[21,31,36,37,39]},
  {date:'2027-01-20', mock:42, vocab:29, homework:5, topic:'문장 삽입', misses:[36,38,39]},
]
export const current = history.length-1
const readingTypes = [
  '글의 목적','심경 변화','주장','함축 의미','요지','주제','제목','도표','내용 일치','안내문','안내문',
  '어법','어휘','빈칸 추론','빈칸 추론','빈칸 추론','빈칸 추론','무관한 문장','글의 순서','글의 순서',
  '문장 삽입','문장 삽입','요약문','장문 제목','장문 어휘','장문 순서','지칭 추론','내용 일치',
]
const threePoints = new Set([9,13,21,29,31,33,34,36,38,39])
const items = Array.from({length:45}, (_, i) => ({
  answer: questions.find(q=>q.number===i+1)?.answer ?? i%5+1,
  type: i<17 ? '듣기' : readingTypes[i-17],
  points: threePoints.has(i+1) ? 3 : 2,
}))
export const exams = history.map((row,i) => {
  const answers=items.map((item,j)=>row.misses.includes(j+1) ? item.answer%5+1 : item.answer)
  const result=gradeCourseAttempt(items,answers)
  const week=i+1
  const exam={id:String(week),week_id:String(week),title:'수능 영어 모의고사 '+week+'회',package_name:i===current?'독해':null}
  const rounds: MockRound[] = i===current ? [] : [{
    answers:result.wrong.map(q=>q.answer),remaining:[],submittedAt:row.date+'T11:00:00Z',
  }]
  return {week,exam,items,result,answers,rounds,date:row.date}
})
export const latest=exams[current]
export const attendance: ShareData['attendance'] = history.map(({date},i)=>({
  id:String(i+1),class_id:'guide',date,status:'present',
}))
const period = {id:'winter',class_id:'guide',label:'겨울특강',start_date:history[0].date,end_date:null,is_current:true}
const comments = ['접속사 앞뒤의 관계를 잘 찾았어요.', '문단을 잇는 표현에 밑줄을 그어 보세요.',
  '지우는 지난주보다 두 문제를 더 맞혔어요. 이번 주에는 지시어가 가리키는 단어에 밑줄을 그으며 문장 삽입 문제를 복습해 봅시다.']
const words = wordList.map(([word,meaning], i)=>({id:'word-'+i, word, meaning}))
export const report: ShareData = {
  student:{id:'guide',name:'한지우',school:null,grade:'고3'},
  classes:[{id:'guide',name:'수능 영어'}],
  currentPeriod:period, periodOptions:[{...period,class_name:'수능 영어',is_active_class:true,week_count:history.length}],
  weeks:history.map(({date},i)=>({id:String(i+1),class_id:'guide',start_date:date,week_number:i+1,
    class_period_id:period.id,period_label:period.label,reading_total:0,vocab_total:0,homework_total:0})),
  weekScores:history.map((_,i)=>({id:'score-'+i,week_id:String(i+1),memo:comments[i],reading_correct:null,
    vocab_correct:null,vocab_retake_correct:null,homework_done:null})),
  attendance, studentAnswers:[],vocabAnswers:[],clinicAttendance:[],classAverages:{},
  vocabWords:words.map(({id,word,meaning},i)=>({id,week_id:'3',number:i+1,passage_label:null,english_word:word,
    part_of_speech:null,correct_answer:meaning,synonyms:null,antonyms:null,derivatives:null,
    example_sentence:wordList[i][2],example_translation:null})),
}
export const vocabHistory = history.map(({vocab},i)=>{
  const marks=words.map(({id},j)=>({id,missed:j<words.length-vocab}))
  const rounds: QuizRound[]=[words.slice(0,words.length-vocab+Math.ceil(vocab/5))
    .map(word=>({...word,answer:word.meaning,verdict:'correct'}))]
  return {weekId:String(i+1),id:String(i+1),title:(i+1)+'주차 필수 어휘',week:i+1,
    marks,rounds,showWords:true,mistakes:vocabMistakes(marks,rounds,words)}
}).reverse()
export const metrics=history.map((row,i)=>({
  weekId:String(i+1),
  mock:{recordId:String(i+1),correct:exams[i].result.correct,total:items.length,classRate:null},
  vocab:{recordId:String(i+1),correct:row.vocab,total:words.length,classRate:null},
  homework:{correct:row.homework,total:5,classRate:null},
}))
export const weeks=history.map(({date},i)=>({
  value:String(i+1),label:(i+1)+'주차 · '+date,status:attendance[i].status,resources:true,
})).reverse()
