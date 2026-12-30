import {expect,it} from 'vitest'
import {awaitingApplication,deliveryVersion,liveVersion} from '@/lib/talk-application'
import {messageCopy,studentOrigin} from '@/lib/operational-talk'
import {reconcile,type Version} from '@/lib/talk-review'

it.each(['invite','guardian','homework','vocab'] as const)('retains only an active legacy %s sender and never auto-applies a new approval',key=>{
  const signup=key==='invite'||key==='guardian'
  const origin=key==='guardian'?'https://parent.chujihye.com':studentOrigin
  const copy={...messageCopy('attendance'),button:'확인',content:'이전 문구',url:signup?origin+'/login':'#{이동경로}'}
  const old:Version={channel:'CH',origin,category:'003001',image:'',n:2,id:'old',status:'APPROVED',copy}
  const latest:Version={...old,id:'new',n:3,status:'INSPECTING',copy:{...copy,content:'새 문구'}}
  expect(deliveryVersion(key,{latest:old,approved:old},'CH')).toBe(old)
  expect(liveVersion(key,{latest,approved:old})).toBeUndefined()
  const active={latest,approved:old,live:old}
  expect(deliveryVersion(key,active,'CH')).toBe(old)
  const result={templateId:'new',channelId:'CH',content:'새 문구',status:'APPROVED' as const}
  const approved=reconcile(active,result,'CH')
  expect(awaitingApplication(key,approved)).toBe(true)
  expect(deliveryVersion(key,approved,'CH')).toBe(old)
  expect(deliveryVersion(key,approved,'other')).toBeUndefined()
  expect(deliveryVersion(key,{...approved,live:null},'CH')).toBeUndefined()
  expect(deliveryVersion(key,reconcile(active,{...result,status:'REJECTED'},'CH'),'CH')).toBe(old)
  expect(deliveryVersion(key,{...approved,live:approved.latest},'CH')?.id).toBe('new')
  expect(awaitingApplication(key,{...approved,live:approved.latest})).toBe(false)
})
