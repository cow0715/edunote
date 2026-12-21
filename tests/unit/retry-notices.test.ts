import {expect,it} from 'vitest'
import {defaults,validConfig} from '@/lib/notice-center'
import {retryDeadline,retryValues} from '@/lib/retry-settings'
import {listItems,talkSample} from '@/lib/talk-presets'
import {copyFor,registration} from '@/lib/talk-review'

it('orders only enabled items for preview and registration',()=>{
  const config=defaults()
  const rule=config.rules.vocab
  rule.format='list'
  rule.listLabels=['응시 기한','남은 오답']
  expect(validConfig(config)).toBe(true)
  const copy=copyFor(config,'vocab')
  const payload=registration('vocab',{n:1,copy,category:'123456',status:'PENDING',image:''},'channel','https://example.com')
  if(!("item" in payload))throw Error("Missing list")
  expect(payload.item.list.map(item=>item.title)).toEqual(rule.listLabels)
  expect(listItems('vocab',rule.listLabels).map(([label])=>label)).toEqual(rule.listLabels)
  for(const labels of [[],['없는 값'],['남은 오답','남은 오답']]){
    rule.listLabels=labels
    expect(validConfig(config)).toBe(false)
  }
})
it('calculates a Korean wall time across years and renders actual values',()=>{
  expect(retryDeadline('2026-12-30',{})).toBe('2027-01-02T21:00')
  const due=retryDeadline('2026-12-30',{retryTime:'08:25',retryDays:0})
  const values=retryValues('학생A',2,'시험',7,due,'Day 4')
  expect(talkSample('#{주차}주차 · #{단어범위} · #{오답수}개',values)).toBe('7주차 · Day 4 · 2개')
  expect(values.마감).toContain('8:25')
  const config=defaults()
  config.rules.mock.retryDays=-1
  expect(validConfig(config)).toBe(false)
  config.rules.mock.retryDays=3
  config.rules.mock.retryTime='24:00'
  expect(validConfig(config)).toBe(false)
})
