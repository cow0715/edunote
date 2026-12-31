import {it,expect} from 'vitest'
import {defaults} from '@/lib/notice-center'
import {copyFor,registration} from '@/lib/talk-review'
import {inspectionComment,inspectionIssues,templateOrigin} from '@/lib/talk-inspection'
import {preflight} from '@/lib/notice-planning'

const env={student:'https://student.example.org',parent:'https://parent.example.org'}
const expected={
  invite:['학생명'],guardian:['학생명'],homework:['확인단계','미완료항목'],
  mock:['시험명','오답수','재시험차수'],vocab:['시험명','오답수'],
}
it.each(Object.keys(expected) as (keyof typeof expected)[])('matches delivery variables and routes for %s',key=>{
  const origin=templateOrigin(key,env)
  expect(origin).toBe(key==='guardian'?env.parent:env.student)
  const copy=copyFor(defaults(),key)
  const version={copy,n:1,category:'123456',image:'',status:'creating' as const,origin,channel:'test'}
  expect(preflight(key,copy,version.category,false,true)).toEqual([])
  expect(inspectionIssues(key,copy)).toEqual([])
  const payload=registration(key,version,'test',origin)
  const variables=[...new Set(JSON.stringify(payload).match(/#\{[^}]+\}/g))]
  expect(variables.sort()).toEqual([...expected[key],'이동경로'].map(x=>'#{'+x+'}').sort())
  expect(payload.buttons).toEqual([{buttonType:'WL',buttonName:copy.button,linkMo:origin+'/#{이동경로}',linkPc:origin+'/#{이동경로}'}])
  const comment=inspectionComment(key,copy)!
  for(const variable of variables)expect(comment).toContain(variable+' = ')
  expect(comment).not.toContain('= #{')
  expect(()=>registration(key,version,'test','https://other.example.org')).toThrow()
  expect(()=>registration(key,version,'different',origin)).toThrow()
})
it('does not use the admin or wrong audience host, or require host changes for a shared deployment',()=>{
  expect(templateOrigin('invite',{common:'https://shared.example.org'})).toBe('https://shared.example.org')
  expect(templateOrigin('guardian',{common:env.student})).toBe('')
  expect(templateOrigin('mock',{student:env.parent})).toBe('')
  expect(templateOrigin('homework',{common:'https://admin.example.org'})).toBe('')
  expect(templateOrigin('invite',{})).toBe('')
})
it('keeps historic deadline lists editable but blocks review with missing values',()=>{
  const copy=copyFor(defaults(),'vocab')
  expect(preflight('vocab',{...copy,listLabels:['응시 기한','남은 오답']},'123456',false,true)).toContain('이 알림에서 지원하지 않는 변수 · 마감')
  expect(inspectionIssues('vocab',{...copy,url:'https://other.example.org'})).not.toEqual([])
  expect(inspectionIssues('again',copy)).not.toEqual([])
})

it('only accepts a static role login button and variable-free direct signup copy',()=>{
  const origin=env.student
  const login={...copyFor(defaults(),'invite'),content:'수강 등록이 완료되었습니다.',url:origin+'/login'}
  expect(inspectionIssues('invite',login,origin)).toEqual([])
  expect(inspectionIssues('invite',{...login,content:'#{학생명} 학생'},origin)).not.toEqual([])
  expect(inspectionIssues('invite',{...login,url:origin+'/course'},origin)).not.toEqual([])
})
