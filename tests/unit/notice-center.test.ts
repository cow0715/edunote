import {it,expect} from 'vitest'
import {signupMessage,inviteContacts,activeClassIds,guardianContacts,defaults,plannedTime,validConfig,studentStatus,maskPhone} from '@/lib/notice-center'

it('separates unlinked students from missing consent and mismatches',()=>{
  const p='010-1234-5678'
  expect(studentStatus(p,false,null,false)).toBe('미가입')
  expect(studentStatus(null,false,null,false)).toBe('번호 없음')
  expect(studentStatus(p,false,null,true)).toBe('번호 중복')
  expect(studentStatus(p,true,null,false)).toBe('동의 필요')
  expect(studentStatus(p,true,'01099999999',false)).toBe('번호 불일치')
  expect(studentStatus(p,true,'+82 10-1234-5678',false)).toBe('연결 완료')
  expect(maskPhone(p)).toBe('010-****-5678')
})
it('validates schedules and applies KST quiet hours across midnight',()=>{
  const config=defaults()
  expect(validConfig(config)).toBe(true)
  const time=new Date('2026-12-13T14:30:00Z')
  expect(plannedTime(config,'invite',time)).toBe('2026-12-14 08:00')
  expect(plannedTime(config,'weekly',time)).toBe('2026-12-20 18:00')
  config.rules.weekly.time='25:00'
  expect(validConfig(config)).toBe(false)
})

it('counts distinct registered contacts and excludes linked guardians from invitations',()=>{
  const row={mother_phone:'010-1234-5678',father_phone:'01099995678'}
  const links=[{relation:'mother',roster_phone:'01012345678',kakao_phone:'01011112222'}]
  expect(guardianContacts(row,links).filter(g=>!g.linked).map(g=>g.role)).toEqual(['father'])
  expect(guardianContacts({...row,father_phone:'01012345678'},links)).toHaveLength(1)
  expect(guardianContacts({mother_phone:null,father_phone:null},links)).toEqual([])
})

it('groups multiple classes once per student, excluding other students and inactive classes',()=>{
  const rows=['b','a','a','old'].map(class_id=>({student_id:'s',class_id}))
  rows.push({student_id:'other',class_id:'c'})
  const classes=['a','b','c'].map(id=>({id}))
  expect(activeClassIds(classes,rows,'s')).toEqual(['a','b'])
  expect(activeClassIds(classes,rows,'none')).toEqual([])
})

it('previews the same invitation message and skips already linked contacts',()=>{
  expect(signupMessage(false,'LINK')).toContain('내 수업 가입 (24시간 이내)\nLINK')
  expect(signupMessage(true,'LINK')).toContain('학부모 리포트 인증\nLINK')
  const guardians=guardianContacts({mother_phone:'01012345678',father_phone:'01011112222'},[{relation:'mother',roster_phone:'01012345678',kakao_phone:null}])
  const student={id:'s',name:'A',status:'미가입',phone:'010',classIds:['one','two'],guardians,parents:[],linked:false,confirmed:false,verified:'',invited:false}
  expect(inviteContacts([student],'parent').map(g=>g.role)).toEqual(['father'])
  expect(inviteContacts([student],'student')).toHaveLength(1)
  expect(inviteContacts([{...student,classIds:[]}],'student')).toEqual([])
})

it('separates invitation text by audience and validates optional link drafts',()=>{
  const config=defaults()
  config.sms={student:'#{학생명} 학생',parent:'#{학생명} 보호자님'}
  expect(signupMessage(true,'LINK',config.sms,'학생A')).toContain('학생A 보호자님\nLINK')
  config.rules.mock.buttonUrl=undefined
  config.rules.mock.buttonLabel='내 수업'
  expect(validConfig(config)).toBe(false)
  config.rules.mock.buttonUrl='https://example.com'
  expect(validConfig(config)).toBe(true)
  config.rules.mock.buttonUrl='javascript:bad'
  expect(validConfig(config)).toBe(false)
})

it('provides a complete preview for each notice and both invitation audiences',async()=>{
  const {presets,talkSample}=await import('@/lib/talk-presets')
  expect(Object.keys(presets).sort()).toEqual([...Object.keys(defaults().rules),'guardian'].sort())
  for(const preset of Object.values(presets)){
    expect(preset.button).toBeTruthy()
    if(preset.body.includes('#{학생명}'))expect(talkSample(preset.body)).toContain('김민수')
    expect(talkSample(preset.body).trim().length).toBeGreaterThan(10)
    expect(talkSample(JSON.stringify(preset))).not.toContain('#{')
    if(preset.format==='list')expect(preset.items?.length).toBeGreaterThan(1)
  }
})
