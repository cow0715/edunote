import {it,expect} from 'vitest'
import {allowed,readPolicy} from '../../src/lib/week-policy'
it('keeps historical visibility and separates start from close',()=>{
 expect(allowed(null,'parent',false)).toBe(false)
 expect(allowed(null,'mock')).toBe(true)
 const p={mock:'closed',vocab:'ended',parent:'after'}
 expect(allowed(p,'parent')).toBe(false)
 expect(allowed({...p,mock:'ended'},'parent')).toBe(false)
})
it('opens on the Korean lesson clock and rejects invalid modes',()=>{
 const f=new FormData()
 f.set('mock','time');f.set('mockTime','18:00');f.set('parent','closed');f.set('vocab','open')
 const p=readPolicy(f,'2027-01-20')
 const t=Date.parse('2027-01-20T09:00:00Z')
 expect(allowed(p,'mock',true,t-1)).toBe(false)
 expect(allowed(p,'mock',true,t)).toBe(true)
 f.set('mock','after')
 expect(()=>readPolicy(f,'2027-01-20')).toThrow()
})
