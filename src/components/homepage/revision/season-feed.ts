import { openingTimes, regions, weekdays } from './routes'
import { block, type Document } from '@/components/homepage/studio/model'
import { publicItems, type Item } from '@/components/homepage/studio/catalog'
import { reviews, bio, letter } from './season-content.json'

const blocks: Item[] = [
  { ...block('season-banner','출제자의 시선으로\n오르는 수능 영어','前 전국연합학력평가 출제위원','profile','추지혜 선생님'), section:'banner' },
  { ...block('season-profile','추지혜 선생님',letter.join('\n\n')), section:'profile', fields:{career:bio.join('\n')} },
  { ...block('season-open','2027 수능 정규반 시즌1 「추세전환」 개강',['고3 수능 정규반 · 주 1회 3시간 30분', ...openingTimes.map(([place, day, time, date]) => regions[place]+' · '+weekdays[day]+' '+time+' — '+date+' 개강')].join('\n')), section:'notice', fields:{category:'필독',pin:'yes'} },
  ...reviews.map(([title,text,author],i):Item=>({
    ...block('season-review-'+i,title,text), section:'review', fields:{author,approved:'yes'},
  })),
]
export const seasonDocument: Document = {brand:'추지혜 영어', channel:'', phones:'', blocks}

export function seasonFeed(doc: Document) {
  const rows = publicItems(doc)
  const notices = rows.filter(b=>b.section==='notice').reverse().sort((a,b)=>
    (b.fields?.date || '').localeCompare(a.fields?.date || ''))
  return {
    notices,
    reviews: rows.filter(b=>b.section==='review'),
    banner: rows.filter(b=>b.section==='banner').at(-1),
    profile: rows.find(b=>b.section==='profile'),
  }
}
