import {expect,it,vi} from 'vitest'
import {groupHistory,koreaDate,deliveryFilters,needsReview,deliveryLabel} from '@/lib/notice-dashboard'
import {noticeRecipients} from '@/lib/notice-recipients'
const db=vi.hoisted(()=>({match:vi.fn().mockReturnThis(),from:vi.fn().mockReturnThis(),select:vi.fn().mockReturnThis(),maybeSingle:vi.fn(),resolve:vi.fn()}))
vi.mock('@/lib/supabase/service',()=>({createServiceClient:()=>db}))
it('keeps separate signup runs, classes and namesakes distinct',()=>{
  const a={id:'a',studentId:'1',classId:'1',name:'학생',date:'2026-01-01T15:00:00Z',kind:'invite' as const,detail:'어머니',account:'미가입' as const,status:'accepted'}
  const b={...a,id:'b',detail:'아버지'}
  expect(koreaDate(Date.parse(a.date))).toBe('2026-01-02')
  expect(groupHistory([a,b])).toHaveLength(1)
  for(const change of [{studentId:'2'},{classId:'2'},{date:'2026-01-01T15:03:00Z'},{date:'2026-01-01T14:59:59Z'}])expect(groupHistory([a,{...b,...change}])).toHaveLength(2)
  const records=['sent','delivered','accepted','sending','failed','blocked'].map(status=>({...a,status}))
  expect(Object.fromEntries(Object.entries(deliveryFilters).map(([key,test])=>[key,records.filter(test).map(r=>r.status)]))).toEqual({
    '수신 완료':['delivered'],'문자 발송':['sent'],'결과 대기':['accepted','sending'],'실패·확인':['failed'],'미발송':['blocked'],
  })
  expect(deliveryLabel(a)).toContain('결과 대기')
  expect(needsReview({...a,status:'failed'})).toBe(true)
})
it('blocks dispatch on pause or lookup error and separates correction from arrival',async()=>{
  vi.stubEnv('COURSE_REVIEW_TEACHER_ID','t')
  try{
    db.maybeSingle.mockResolvedValueOnce({data:{config:{paused:true}}}).mockResolvedValueOnce({error:true})
    expect(await noticeRecipients('attendance','a',['s'],true,1)).toMatchObject([{mobile:null,reason:'paused'}])
    expect(db.match).toHaveBeenCalledWith({teacher_id:'t',scope:'dispatch:correction'})
    await expect(noticeRecipients('attendance','a',['s'],true)).rejects.toThrow()
    expect(db.match).toHaveBeenCalledWith({teacher_id:'t',scope:'dispatch:attendance'})
    expect(db.resolve).not.toHaveBeenCalled()
  }finally{vi.unstubAllEnvs()}
})

it.each(['homework','vocab'] as const)('checks the shared %s pause before any recipient lookup',async kind=>{
  vi.clearAllMocks()
  vi.stubEnv('COURSE_REVIEW_TEACHER_ID','t')
  try{
    db.maybeSingle.mockResolvedValueOnce({data:{config:{paused:true}}}).mockResolvedValueOnce({data:null})
    expect(await noticeRecipients(kind,'e',['s'],false)).toMatchObject([{mobile:null,reason:'paused'}])
    expect(db.match).toHaveBeenCalledWith({teacher_id:'t',scope:'dispatch:'+kind})
    expect(db.resolve).not.toHaveBeenCalled()
    db.resolve.mockResolvedValueOnce({data:[]})
    await noticeRecipients(kind,'e',['s'],false)
    expect(db.resolve).toHaveBeenCalledWith(expect.any(String),kind,expect.any(String),expect.any(Array),false,0)
  }finally{vi.unstubAllEnvs()}
})
vi.mock('@/lib/services/learning-notices',()=>({resolveRecipients:async(...args:unknown[])=>{
  const result=await db.resolve(...args)
  if(result.error)throw result.error
  return result.data
}}))
