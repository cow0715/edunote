// Fictional exercises for the instructor's feedback preview. Never read course records.
const lessons = [
  ['독해','글의 요지를 한 문장으로','작은 습관이 쌓이는 과정','A single walk changes little. A short walk every day, however, can change the way we feel.','주제는 걷기 자체보다 작아도 꾸준한 행동의 효과입니다.'],
  ['구문','주어와 동사 찾기','수식어를 괄호로 묶어 보세요.','The pictures on the classroom wall remind us of spring.','The pictures가 주어, remind가 동사입니다. on the classroom wall은 pictures를 꾸밉니다.'],
  ['어휘','문맥 속 어휘','두 문장의 light는 각각 어떤 뜻인가요?','Turn on the light. / This backpack is light.','첫 문장에서는 전등, 두 번째 문장에서는 가볍다는 뜻입니다.'],
  ['모의고사','미니 모의고사 · 연결어','빈칸에 However와 Therefore 중 알맞은 말을 고르세요.','The path looked short. (   ), it took us two hours to finish.','예상과 결과가 대조되므로 However입니다.'],
  ['과제','주간 복습 · 오답 기록','이번 주에 틀린 한 문제를 골라 기록하세요.','문항 번호 / 내가 고른 답 / 정답 / 본문 근거 / 처음 놓친 표현','다음 날 같은 문제를 다시 풀고 답의 근거를 말해 보세요.'],
  ['독해','문장 사이의 논리','두 문장이 어떤 관계인지 설명해 보세요.','A deadline can sharpen our attention. For instance, writers often finish more in the final hour.','첫 문장은 주장, 다음 문장은 구체적인 사례입니다.'],
  ['구문','분사구문과 의미상 주어','첫 구절을 부사절로 바꿔 보세요.','Walking along the river, Mina found a small notebook.','While Mina was walking along the river로 풀 수 있습니다. 걷는 사람은 Mina입니다.'],
  ['어휘','다의어 정리 · address','두 문장에서 address의 품사와 의미를 비교해 보세요.','Write down your address. / We must address the problem.','명사 주소와 동사 다루다의 차이입니다.'],
  ['모의고사','미니 모의고사 · 어법','괄호 안에서 알맞은 동사를 고르세요.','Each of the plans (has / have) its benefits.','주어의 핵심은 Each입니다. 단수 동사 has가 맞습니다.'],
  ['과제','한 문장 요약 연습','주장과 예시를 구별해 요약하세요.','Mistakes reveal gaps in knowledge. A missed question, for example, shows us what to study next.','예시를 걷어 내고 실수가 배울 점을 알려 준다는 내용을 남겨 보세요.'],
  ['독해','추세전환 · f(x) 독해','소재와 글쓴이의 판단을 나누어 정리하세요.','A map is useful precisely because it leaves things out. By removing detail, it reveals the relationships we need.','소재는 지도, 핵심은 세부 정보의 생략이 필요한 관계를 드러낸다는 점입니다.'],
  ['구문','추세전환 · 삽입절','주절의 주어와 동사를 찾고 삽입된 부분을 구분하세요.','The idea, which many dismissed at first, proved remarkably useful.','The idea가 주어, proved가 동사입니다. 두 쉼표 사이가 부연 설명입니다.'],
  ['어휘','출제자의 어휘 · Day 01','밑줄 대신 대문자로 표시한 단어의 의미를 추론하세요.','The results were CONSISTENT with our prediction. / The study CHALLENGED a common belief.','consistent with는 ~와 일치하는, challenge는 이 문맥에서 이의를 제기하다입니다.'],
  ['모의고사','미니 모의고사 · 빈칸 추론','빈칸에 precision과 relevance 중 적절한 말을 고르세요.','Even a perfectly accurate figure can be useless if it answers the wrong question. What matters here is (   ).','정확해도 질문과 무관하면 쓸모가 없으므로 relevance가 맞습니다.'],
  ['과제','낭중지추 · 주간 학습표','매일 다섯 문제씩 풀이한 뒤 근거 문장을 표시하세요.','월 1–5 / 화 6–10 / 수 11–15 / 목 16–20 / 금 21–25','주말에는 오답의 원인을 해석, 논리, 선지 판단으로 구분하세요.'],
]
export const sampleLessons=lessons.map(([category,title,task,exercise,key],index)=>({
  id:'lesson-'+(index+1),grade:String(Math.floor(index/5)+1),category,title,
  body:[task,exercise,'풀이 및 확인\n'+key].join('\n\n'),answer:'',image:'',alt:'',file:'',filename:'',
  date:'고'+(Math.floor(index/5)+1)+' · 예시',
})).reverse()

export const sampleAnswers=[
  ['수업','f(x)에서 소재와 주제는 어떻게 구분하나요?','관광 산업 지문에서 관광 산업만 적었는데 방향도 꼭 적어야 하나요?','관광 산업은 무엇에 관한 글인지 알려 주는 소재예요. 개별 사업에서 통합된 활동으로 변했다는 방향까지 붙이면 주제가 됩니다.'],
  ['교재','독해편과 구문편 중 무엇부터 복습할까요?','두 교재에서 같은 지문을 만났을 때 복습 순서가 궁금해요.','독해편에서 글의 흐름을 먼저 정리하고 막힌 문장을 구문편에서 확인해 보세요. 그 뒤 다시 지문 전체를 읽어 보세요.'],
  ['학습','순서 문제에서 첫 문장이 안 보여요','세 문단이 다 자연스럽게 시작하는 것 같을 때 어디부터 보나요?','첫 문단을 바로 고르기보다 앞에 설명이 필요한 표현부터 찾아보세요. this change라면 무엇이 바뀌었는지 설명한 문단이 먼저 와야 합니다.'],
  ['기타','오답노트에 맞힌 문제도 적나요?','두 선지 중에 고민하다 맞힌 문제도 복습해야 할까요?','두 선지를 구분하는 근거를 찾지 못했다면 기록해 두세요. 다음 날 그 근거를 다시 찾을 수 있으면 충분합니다.'],
  ['수업','삽입 문제에서 지시어가 두 곳에 다 맞아요','앞 문장만 보면 두 자리가 모두 가능한 것 같아요.','주어진 문장 뒤까지 이어 읽어 보세요. 다음 문장이 이어받는 핵심어가 무엇인지 확인하면 한 자리를 제외할 수 있어요.'],
  ['교재','낭중지추 과제를 어떻게 나눠서 풀까요?','주말에 한꺼번에 풀어도 괜찮을까요?','하루 다섯 문제씩 나눠 푸는 걸 권해요. 다음 날에는 전날 틀린 문제의 근거부터 확인하고 시작해 보세요.'],
  ['학습','단어 뜻을 아는데 해석이 어색해요','address를 주소로 해석하면 문장이 이상해져요.','뒤에 the problem이 붙고 동사 자리에 있다면 문제를 다루다는 뜻이에요. 단어장에는 address the problem처럼 묶어서 적어 두세요.'],
  ['기타','질문할 때 어떤 내용을 적으면 좋을까요?','해설을 봐도 선택지 두 개가 헷갈려요.','교재 이름과 쪽수, 문항 번호를 알려 주세요. 고민한 선택지와 그렇게 생각한 이유를 함께 적으면 더 구체적으로 설명할 수 있어요.'],
].map(([category,title,body,answer],i)=>({id:'example-'+i,category,title,body,answer}))
