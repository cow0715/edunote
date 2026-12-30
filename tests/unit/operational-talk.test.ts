import {it,expect} from 'vitest'
import {appliedTemplate,messageCopy,messageIssues,remoteMessage,studentOrigin} from '@/lib/operational-talk'
import {reconcile,registration,type Version} from '@/lib/talk-review'

const version:Version={copy:messageCopy('online'),channel:'CH',origin:studentOrigin,status:'APPROVED',category:'003001',image:'',n:1,id:'T1'}
it.each(['online','attendance','correction'] as const)('checks the %s sender fields and button destination',key=>{
  const copy=messageCopy(key)
  expect(messageIssues(key,copy,version.category)).toEqual([])
  expect(messageIssues(key,{...copy,content:'#{알수없음}'},version.category)).toHaveLength(2)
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
  expect(appliedTemplate('online',approved,'CH','legacy')).toBe('T1')
  expect(appliedTemplate('online',approved,'other','legacy')).toBeUndefined()
  expect(appliedTemplate('online',{latest:version},'CH','legacy')).toBe('legacy')
  expect(appliedTemplate('attendance',approved,'CH')).toBeUndefined()
})
