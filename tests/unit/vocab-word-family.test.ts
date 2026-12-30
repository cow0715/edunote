import {expect,it} from 'vitest'
import {family} from '@/lib/vocab-word-family'

it('groups related words in paper generation and preserves short roots',()=>{
  expect(family(' WALKING ')).toBe(family('walk'))
  expect(family('is')).toBe('is')
})
