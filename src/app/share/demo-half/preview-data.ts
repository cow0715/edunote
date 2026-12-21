import type { ShareData } from '../[token]/share-types'

const period = {id:'winter', class_id:'demo', label:'겨울 수능반', start_date:'2026-11-20', end_date:null, is_current:true}
const dates = ['2026-11-20','2026-11-27','2026-12-04','2026-12-11']
const comments = [
  '빈칸 앞뒤에서 근거가 되는 표현을 찾았어요.',
  '문장을 연결하는 접속어를 표시하는 습관이 생겼어요.',
  '오답을 설명할 때 지문의 근거를 함께 제시했어요.',
  '이번 주에는 순서 문제의 연결 표현을 잘 찾았어요. 틀린 단어는 예문 속에서 뜻을 다시 확인해 보세요.',
]
export const words = [
  {id:'purchase',word:'purchase',meaning:'구매하다, 구입하다'},
  {id:'arrive',word:'arrive',meaning:'도착하다'},
  {id:'evidence',word:'evidence',meaning:'근거'},
]
export const previewData: ShareData = {
  student:{id:'demo',name:'김서윤',school:null,grade:'고3'}, classes:[{id:'demo',name:'수능반'}],
  currentPeriod:period, periodOptions:[{...period,class_name:'수능반',is_active_class:true,week_count:4}],
  weeks:dates.map((date,i)=>({id:'w'+i,class_id:'demo',class_period_id:period.id,period_label:period.label,week_number:i+1,start_date:date,vocab_total:i===3?3:20,reading_total:0,homework_total:4})),
  weekScores:dates.map((_,i)=>({id:'score'+i,week_id:'w'+i,reading_correct:0,vocab_correct:[14,16,18,1][i],vocab_retake_correct:null,homework_done:[3,4,3,4][i],memo:comments[i]})),
  studentAnswers:[],vocabAnswers:[],
  vocabWords:words.map((w,i)=>({id:w.id,week_id:'w3',number:i+1,passage_label:null,english_word:w.word,part_of_speech:i===2?'명사':'동사',correct_answer:w.meaning,synonyms:null,antonyms:null,derivatives:null,example_sentence:['I plan to purchase a ticket.','We arrive at noon.','Find evidence in the passage.'][i],example_translation:['표를 구매할 계획이다.','우리는 정오에 도착한다.','지문에서 근거를 찾아라.'][i]})),
  attendance:dates.map((date,i)=>({id:'a'+i,class_id:'demo',date,status:i===1?'late':'present'})),
  clinicAttendance:[{id:'clinic',clinic_slot_id:'c',date:'2026-12-05',status:'present'}],
  classAverages:Object.fromEntries(dates.map((_,i)=>['w'+i,{readingRate:null,vocabRate:[70,75,80,67][i]}])),
}
