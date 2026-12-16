/** Only stable source codes live here. Teachers own the visible names and groupings. */
export type CourseTag = {
  id: string
  name: string
  categoryId: string
  categoryName: string
  code: string | null
}
export type CourseClassification = {
  type: string
  tagId?: string
  categoryId?: string
  categoryName?: string
  typeCode?: string
}

const normalized = (s: string) => s.normalize('NFKC').trim().toLowerCase().replace(/[\s·_\-]/gu, '')

// Full-length papers can use one unspecific label for all 17 listening items.
// Never infer a listening type from the seat on a half paper.
const listening = [
  'listen_purpose','listen_opinion','listen_gist','listen_picture','listen_task',
  'listen_price','listen_reason','listen_mention','listen_match','listen_table',
  'listen_short','listen_short','listen_response','listen_response',
  'listen_situation','listen_topic','listen_long_mention',
]

const aliases: Record<string, string[]> = {
  listen_purpose:['듣기 목적','말의 목적'], listen_opinion:['듣기 의견','의견 파악'],
  listen_gist:['듣기 요지','담화의 요지'], listen_picture:['그림 일치','그림 불일치'],
  listen_task:['할 일','부탁한 일'], listen_price:['금액 계산','지불할 금액'],
  listen_reason:['이유 파악'], listen_mention:['언급 유무','미언급'],
  listen_match:['듣기 내용 일치','듣기 내용 불일치'], listen_table:['표 정보','표 선택'],
  listen_short:['짧은 응답','짧은 대화 응답'], listen_response:['긴 대화 응답','긴 응답'],
  listen_situation:['상황에 맞는 말','상황 응답'], listen_topic:['담화 주제','듣기 주제'],
  listen_long_mention:['담화 언급 유무','담화 미언급'],
  purpose:['글의 목적','글의 목적 파악','목적'], mood:['심경','심경/분위기','심경 변화'],
  claim:['주장','필자의 주장'], implication:['함축 의미','함축 의미 추론','함의 추론','밑줄 의미'],
  gist:['요지','글의 요지','main_idea'], topic:['주제','글의 주제'], title:['제목','글의 제목'],
  chart:['도표','도표 이해'], content_match:['내용 일치','내용 불일치','내용일치/불일치','내용 일치·불일치'],
  notice:['실용문','안내문','안내문/실용문'], grammar:['어법'], vocabulary:['어휘'],
  blank:['빈칸','빈칸 추론'], blank_vocabulary:['빈칸(어휘)'], blank_phrase:['빈칸(구/절)'],
  blank_connective:['빈칸(연결어)'], blank_grammar:['빈칸(문법)'],
  irrelevant:['무관한 문장','무관문장','흐름과 무관한 문장'], order:['순서','글의 순서','글의 순서 배열'],
  insert:['삽입','문장 삽입'], summary:['요약','요약문','요약문 완성'],
  long_title:['장문 제목','장문 제목/주제','장문 주제'], long_vocabulary:['장문 어휘'],
  long_order:['장문 순서','장문 글의 순서'], reference:['지칭','장문 지칭','장문 지칭 추론','long_reference'],
  long_content_match:['장문 내용 일치','장문 내용 불일치','장문 내용 일치/불일치'],
  long_blank:['장문 빈칸','장문 빈칸 추론'], long_insert:['장문 삽입','장문 문장 삽입'],
}

const sourceCodes = new Map<string, string>()
for (const [code, names] of Object.entries(aliases)) {
  for (const name of [code, ...names]) sourceCodes.set(normalized(name), code)
}

function unique(tags: CourseTag[]) {
  return tags.length === 1 ? tags[0] : undefined
}

function matchType(item: { type: string; tagId?: string }, tags: readonly CourseTag[], position?: number) {
  // A stale ID must never silently switch to another teacher's identically named tag.
  if (item.tagId) return tags.find(t => t.id === item.tagId)
  const key = normalized(item.type)
  if (!key) return
  const code = ['듣기','영어듣기','listening'].includes(key) && position
    ? listening[position - 1] : sourceCodes.get(key)
  if (code) {
    const matched = tags.filter(t => t.code === code)
    if (matched.length) return unique(matched)
  }
  return unique(tags.filter(t => normalized(t.name) === key))
}

export function classifyCourseItem<T extends {type:string;tagId?:string}>(
  item:T, tags:readonly CourseTag[], position?:number,
): T & CourseClassification {
  if (!tags.length) return item
  const tag = matchType(item,tags,position)
  if (!tag) {
    const unresolved: T & CourseClassification = {...item, categoryName:'미분류'}
    delete unresolved.tagId
    delete unresolved.typeCode
    delete unresolved.categoryId
    return unresolved
  }
  return {...item, tagId:tag.id, type:tag.name, categoryId:tag.categoryId, categoryName:tag.categoryName,
    ...(tag.code ? {typeCode:tag.code} : {})}
}

export function classifyCourseItems<T extends {type:string;tagId?:string}>(items:readonly T[], tags:readonly CourseTag[]) {
  return items.map((item,i)=>classifyCourseItem(item, tags, items.length===45 ? i+1 : undefined))
}
