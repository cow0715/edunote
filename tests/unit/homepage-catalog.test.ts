import { it, expect } from 'vitest'
import { category, newItem, publicItems, ready, removeItem, saveItem } from '@/components/homepage/studio/catalog'
import { block, starter, toPublic } from '@/components/homepage/studio/model'

it('keeps legacy documents intact and detects old questions before ids',()=>{
  expect(category(block('news','Q. 어디서 수강하나요?'))).toBe('faq')
  expect(category(block('calendar','지역별 출강 안내'))).toBe('schedule')
  const doc=starter()
  expect(ready(doc)).toEqual(doc)
})
it('links schedules to schools without disclosing hidden schools or deleting dependencies',()=>{
  const a={...newItem('academy'),title:'학원',fields:{area:'서울'}}
  const s={...newItem('schedule'),title:'정규반',fields:{academy:a.id,time:'18시',day:'월'}}
  const first=saveItem(starter(),a)
  const doc=saveItem(first,s)
  expect(()=>removeItem(doc,a.id)).toThrow('시간표')
  expect(()=>saveItem(first,{...s,fields:{}})).toThrow()
  const hidden=saveItem(doc,{...a,visible:false})
  expect(toPublic(ready(hidden)).blocks).not.toContainEqual(s)
  expect(publicItems(hidden)).not.toContainEqual(s)
  expect(removeItem(removeItem(doc,s.id),a.id)).toEqual(starter())
})
it('requires approval for public reviews and uses inclusive banner dates',()=>{
  const review={...newItem('review'),title:'후기',visible:true}
  expect(()=>saveItem(starter(),review)).toThrow('승인')
  expect(ready({...starter(),blocks:[review]}).blocks).toHaveLength(0)
  const banner={...newItem('banner'),title:'봄',fields:{start:'2027-03-01',end:'2027-03-31'}}
  const doc=saveItem(starter(),banner)
  expect(publicItems(doc,'2027-03-31')).toContainEqual(banner)
  expect(publicItems(doc,'2027-04-01')).not.toContainEqual(banner)
  expect(()=>saveItem(doc,{...banner,link:'javascript:alert(1)'})).toThrow()
})
