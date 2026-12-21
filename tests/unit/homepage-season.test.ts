import { expect, it } from 'vitest'
import { seasonDocument, seasonFeed } from '@/app/teacher/season-feed'
import { block } from '@/components/homepage/studio/model'
import type { Item } from '@/components/homepage/studio/catalog'
import { newAudience } from '@/components/homepage/studio/audience'

it('shows only published website posts, sorted by date with the last publication winning ties', () => {
  const post: Item={...block('a','A'),section:'notice',fields:{date:'2026-12-17'}}
  const rows:Item[]=[post,{...post,id:'b'},{...post,id:'c',fields:{date:'2026-12-16'}},
    {...post,id:'d',audience:newAudience()},{...post,id:'e',pending:true},{...post,id:'f',visible:false},
    {...post,id:'g',section:'review',fields:{approved:'no'}}]
  const feed=seasonFeed({...seasonDocument,blocks:rows})
  expect(feed.notices.map(n=>n.id)).toEqual(['b','a','c'])
  expect(feed.reviews).toEqual([])
})

it('opens the instructor draft with a single notice and the four supplied reviews', () => {
  const feed=seasonFeed(seasonDocument)
  expect(feed.notices).toHaveLength(1)
  expect(feed.reviews).toHaveLength(4)
  expect(feed.profile?.fields?.career).toContain('고려대학교')
})
