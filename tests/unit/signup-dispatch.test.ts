import {expect,it,vi} from 'vitest'
import {validSelection,deliverOnce} from '@/lib/signup-dispatch'

it('requires distinct valid recipients',()=>{
  expect(validSelection(['student','student'])).toBe(false)
  expect(validSelection([])).toBe(false)
  expect(validSelection(['mother','father'])).toBe(true)
})
it('does not send a duplicate or replay an ambiguous response',async()=>{
  const post=vi.fn().mockRejectedValue(new Error('timeout'))
  const finish=vi.fn()
  expect(await deliverOnce(async()=>false,post,()=> 'unknown',finish)).toBe('duplicate')
  expect(post).not.toHaveBeenCalled()
  expect(await deliverOnce(async()=>true,post,()=> 'unknown',finish)).toBe('unknown')
  expect(post).toHaveBeenCalledTimes(1)
  expect(finish).toHaveBeenCalledWith('unknown','')
})
