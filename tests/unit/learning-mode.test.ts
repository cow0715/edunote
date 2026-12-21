import {expect,it} from 'vitest'
import {newClassMode} from '@/lib/learning-mode'

it('creates a common OMR class for both old clients and new registrations',()=>{
  for(const mode of [undefined,'legacy','csat'])expect(newClassMode.parse(mode)).toBe('csat')
  expect(newClassMode.safeParse('unknown').success).toBe(false)
})
