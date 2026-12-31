import {it,expect} from 'vitest'
import {appliedTemplate,messageCopy,messageIssues,remoteMessage,studentOrigin} from '@/lib/operational-talk'
import {reconcile,registration,type Version} from '@/lib/talk-review'

const version:Version={copy:messageCopy('attendance'),channel:'CH',origin:studentOrigin,status:'APPROVED',category:'003001',image:'',n:1,id:'T1'}
it.each(['attendance','correction','answer'] as const)('checks the %s sender fields and button destination',key=>{
  const copy=messageCopy(key)
  expect(messageIssues(key,copy,version.category)).toEqual([])
  expect(messageIssues(key,{...copy,content:'#{알수없음}'},version.category)).toHaveLength(key==='answer'?1:2)
  const payload=registration(key,{...version,copy},'CH',studentOrigin)
  const remote={...payload,templateId:'T1',status:'APPROVED' as const}
  expect(remoteMessage(key,remote,'CH')).toEqual(copy)
  expect(remoteMessage(key,remote,'other')).toBeUndefined()
  expect(remoteMessage(key,{...remote,isDeleted:true},'CH')).toBeUndefined()
  expect(remoteMessage(key,{...remote,buttons:[{buttonType:'WL',buttonName:'확인',linkMo:'https://other.example'}]},'CH')).toBeUndefined()
})
it('keeps the applied version across submissions and fails closed when the channel changes',()=>{
  const next={...version,n:2,id:'T2',status:'INSPECTING' as const}
  const approved=reconcile({latest:next,live:version},{templateId:'T2',content:next.copy.content,channelId:'CH',status:'APPROVED'},'CH')
  expect(appliedTemplate('attendance',approved,'CH','legacy')).toBe('T1')
  expect(appliedTemplate('attendance',approved,'other','legacy')).toBeUndefined()
  expect(appliedTemplate('attendance',{latest:version},'CH','legacy')).toBe('legacy')
  expect(appliedTemplate('correction',approved,'CH')).toBeUndefined()
})

it('uses the teacher’s exact arrival copy and includes both corrected attendance values',()=>{
  expect(messageCopy('attendance').content).toBe('[추지혜 영어] 등원 안내\n수능 대박 날 #{학생명} 학생이 #{등원시각}에 등원했습니다.\n수업: #{수업명}')
  expect(messageCopy('correction').content).toContain('정정 전: #{기존출결}\n정정 후: #{변경출결}')
})

it('requires the exact answer link on both mobile and PC without student variables',()=>{
  const copy=messageCopy('answer')
  expect(copy.content).not.toContain('#{')
  expect(copy.button).toBe('답변 확인하기')
  const payload=registration('answer',{...version,copy},'CH',studentOrigin)
  const remote={...payload,templateId:'T1',status:'APPROVED' as const}
  for(const field of ['linkMo','linkPc']){
    const buttons=[{...payload.buttons[0],[field]:'https://example.org/#{이동경로}'}]
    expect(remoteMessage('answer',{...remote,buttons},'CH')).toBeUndefined()
  }
})
