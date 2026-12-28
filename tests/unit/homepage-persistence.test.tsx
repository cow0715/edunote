// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import type { SupabaseClient } from '@supabase/supabase-js'
import { newItem, ready, type Item } from '@/components/homepage/studio/catalog'
import { restored } from '@/components/homepage/studio/changes'
import { block, flatten, persist, readDraft, starter, type Document } from '@/components/homepage/studio/model'
import { useSaveNotice } from '@/components/homepage/studio/save-notice'
import { Workspace } from '@/components/homepage/studio/workspace'

const open = HTMLDialogElement.prototype.showModal
const close = HTMLDialogElement.prototype.close
beforeEach(() => {
  HTMLDialogElement.prototype.showModal = function () { this.open = true }
  HTMLDialogElement.prototype.close = function () { this.open = false }
})
afterEach(() => {
  cleanup()
  HTMLDialogElement.prototype.showModal = open
  HTMLDialogElement.prototype.close = close
  vi.restoreAllMocks()
})

const site: Document = {brand:'수업', phones:'', channel:'', blocks:[block('cover','정규반')]}
type Save = {post_id: string | null; expected: string; draft: Document; published: Document | null; publish: boolean}
type Auth = (event: string, session: {user:{id:string}} | null) => void

// Exercise Workspace -> Editor -> persist without demo.save or a network connection.
function backend(doc = site) {
  const listeners = new Set<Auth>()
  const upload = vi.fn().mockResolvedValue({error:null})
  const storage = vi.fn(() => ({upload}))
  const owner = vi.fn().mockResolvedValue({data:{auth_id:'owner'}})
  const read = vi.fn().mockResolvedValue({data:[{kind:'draft',body:flatten(doc),revision:'v1'}]})
  let n = 1
  const rpc = vi.fn<(fn: string, payload: Save) => Promise<{data?:string; error?:{message:string}}>>(
    async () => ({data:'v'+(++n)}),
  )
  const from = vi.fn((table: string) => {
    if (table === 'homepage_editor') return {select: () => ({maybeSingle:owner})}
    if (table === 'homepage_document') return {select:read}
    if (table === 'teacher') return {select: () => ({eq(){return this}, single: async () => ({data:{id:'t'}})})}
    if (table === 'class') return {select: () => ({eq(){return this}, is(){return this}, order:async () => ({data:[{id:'a',name:'월요반'}]})})}
    if (table === 'homepage_question') return {select: () => ({is: async () => ({count:0})})}
    throw new Error('Unexpected table '+table)
  })
  const auth = {
    getUser: async () => ({data:{user:{id:'owner'}}}),
    onAuthStateChange(fn: Auth) {
      listeners.add(fn)
      return {data:{subscription:{unsubscribe:()=>listeners.delete(fn)}}}
    },
  }
  const db = {from,auth,rpc:(fn:string,payload:Save) =>
    fn === 'read_homepage_posts' ? Promise.resolve({data:[]}) : rpc(fn, payload),storage:{from:storage}} as unknown as SupabaseClient
  const account = (id: string | null) => act(() => {
    for (const listener of listeners) listener(id ? 'SIGNED_IN' : 'SIGNED_OUT', id ? {user:{id}} : null)
  })
  return {db,account,owner,read,rpc,storage,upload}
}
const warned = () => !window.dispatchEvent(new Event('beforeunload', {cancelable:true}))
const button = (name: string) => screen.getByRole('button',{name})
function choose(action: string) {
  fireEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', {name: action}))
}
async function manager(doc = site) {
  const service = backend(doc)
  render(<Workspace db={service.db} defaults={{}} />)
  await screen.findByRole('button',{name:'공지 작성'})
  fireEvent.click(button('수강생 전용'))
  return service
}

it('creates, edits, publishes and deletes a restricted attachment through the real save contract', async () => {
  const {rpc,storage,upload} = await manager()
  fireEvent.click(button('공지 작성'))
  const form = within(screen.getByRole('dialog'))
  fireEvent.change(form.getByLabelText('제목'), {target:{value:'수업 장소'}})
  fireEvent.click(form.getByLabelText('특정 반'))
  fireEvent.click(form.getByLabelText('월요반'))
  fireEvent.change(form.getByLabelText(/첨부파일 · PDF/), {target:{files:[new File(['PDF'],'안내.pdf',{type:'application/pdf'})]}})
  expect(warned()).toBe(true)
  rpc.mockResolvedValueOnce({error:{message:'homepage_conflict'}})
  fireEvent.click(form.getByText('임시저장'))
  await form.findByText(/다른 창에서 저장/)
  expect(form.getByDisplayValue('수업 장소')).toBeTruthy()
  expect(form.getByRole('button',{name:'안내.pdf 제거'})).toBeTruthy()
  expect(warned()).toBe(true)
  fireEvent.click(form.getByText('임시저장'))
  await screen.findByText('임시저장했습니다.')
  // The success message can render just before React detaches the beforeunload listener.
  await waitFor(() => expect(warned()).toBe(false))
  expect(storage).toHaveBeenCalledWith('homepage-files')
  expect(upload).toHaveBeenCalledTimes(1)
  expect(upload).toHaveBeenCalledWith(expect.stringMatching(/\.pdf$/),expect.any(File),{cacheControl:'0',upsert:false})
  expect(rpc).toHaveBeenLastCalledWith('save_homepage_scoped',expect.objectContaining({expected:'v1',publish:false,published:null,post_id:null}))
  const saved = rpc.mock.calls[1][1].draft.blocks[1] as Item
  expect(saved.fields?.file).toMatch(/\.pdf$/)
  expect(saved.fields?.listing).toBe('locked')
  expect(saved.audience).toEqual({web:false,course:'classes',classIds:['a'],parents:true})
  expect(saved).toMatchObject({pending:true,visible:false})
  fireEvent.click(button('이어서 작성'))
  fireEvent.change(screen.getByLabelText('제목'), {target:{value:'보강 장소'}})
  fireEvent.click(button('등록'))
  await screen.findByText('글을 등록했습니다.')
  const published = rpc.mock.calls[2][1]
  expect(published).toMatchObject({expected:'v2',publish:true,published:null,post_id:saved.id})
  expect(published.draft.blocks[1]).toMatchObject({id:saved.id,title:'보강 장소',visible:true,fields:saved.fields})
  expect(published.draft.blocks[1]).not.toHaveProperty('pending')
  expect(screen.queryByRole('button',{name:'변경사항 반영'})).toBeNull()
  fireEvent.click(button('수정'))
  fireEvent.change(screen.getByLabelText('제목'), {target:{value:'교실 변경'}})
  fireEvent.click(button('임시저장'))
  await screen.findByText(/수정본을 임시저장/)
  expect(rpc.mock.calls[3][1]).toMatchObject({expected:'v3',publish:false,post_id:null})
  expect(rpc.mock.calls[3][1].draft.blocks[1]).toMatchObject({pending:true,visible:true})
  fireEvent.click(button('수정'))
  fireEvent.click(button('수정 완료'))
  await screen.findByText('게시글을 수정했습니다.')
  expect(rpc.mock.calls[4][1]).toMatchObject({expected:'v4',publish:true,published:null,post_id:saved.id})
  fireEvent.click(button('교실 변경 삭제'))
  choose('삭제')
  await screen.findByText('글을 삭제했습니다.')
  expect(rpc.mock.calls[5][1]).toEqual({expected:'v5',publish:true,draft:site,published:null,post_id:saved.id})
})

it('posts an FAQ without a website publish, and leaves the original live while editing', async () => {
  const {rpc} = await manager()
  fireEvent.click(button('기존 자료 보관함'))
  fireEvent.click(button('자주 묻는 질문'))
  expect(screen.queryByRole('button',{name:'변경사항 반영'})).toBeNull()
  fireEvent.click(button('질문 작성'))
  expect(screen.queryByLabelText('홈페이지에 표시')).toBeNull()
  expect(screen.queryByLabelText('관련 링크')).toBeNull()
  fireEvent.change(screen.getByLabelText('질문'), {target:{value:'언제 시작하나요?'}})
  // jsdom only honors noValidate on the form, not formNoValidate on the submitter.
  const submitter = button('임시저장') as HTMLButtonElement
  expect(submitter.formNoValidate).toBe(true)
  fireEvent(submitter.form!, new SubmitEvent('submit', {bubbles:true, cancelable:true, submitter}))
  await screen.findByText('임시저장했습니다.')
  const saved = rpc.mock.calls[0][1].draft.blocks[1]
  expect(saved).toMatchObject({section:'faq', pending:true, visible:false})
  expect(rpc.mock.calls[0][1]).toMatchObject({publish:false,post_id:null})
  fireEvent.click(button('이어서 작성'))
  fireEvent.change(screen.getByLabelText('답변'), {target:{value:'1월입니다.'}})
  fireEvent.click(button('링크·이미지 추가'))
  fireEvent.change(screen.getByLabelText('관련 링크'), {target:{value:'https://example.org/'}})
  fireEvent.click(button('등록'))
  await screen.findByText('글을 등록했습니다.')
  expect(rpc.mock.calls[1][1]).toMatchObject({publish:true,published:null,post_id:saved.id})
  const published = rpc.mock.calls[1][1].draft.blocks[1]
  expect(published).toMatchObject({visible:true,text:'1월입니다.'})
  expect(published).not.toHaveProperty('pending')
  expect(published).not.toHaveProperty('audience')
  fireEvent.click(button('수정'))
  expect(screen.getByDisplayValue('https://example.org/')).toBeTruthy()
  fireEvent.change(screen.getByLabelText('답변'), {target:{value:'2월입니다.'}})
  fireEvent.click(button('임시저장'))
  await screen.findByText(/수정본을 임시저장/)
  expect(rpc.mock.calls[2][1]).toMatchObject({publish:false,post_id:null})
  expect(rpc.mock.calls[2][1].draft.blocks[1]).toMatchObject({visible:true,pending:true})
  fireEvent.click(button('수정'))
  fireEvent.click(button('수정 완료'))
  await screen.findByText('게시글을 수정했습니다.')
  expect(rpc.mock.calls[3][1]).toMatchObject({publish:true,post_id:saved.id})
})

it('only approves the selected review on explicit approval, never on temporary save', async () => {
  const {rpc} = await manager()
  fireEvent.click(button('기존 자료 보관함'))
  fireEvent.click(button('수강후기'))
  fireEvent.click(button('후기 작성'))
  expect(screen.queryByText('공개 승인')).toBeNull()
  expect(screen.queryByLabelText('홈페이지에 표시')).toBeNull()
  fireEvent.change(screen.getByLabelText('내용'), {target:{value:'수업 후기'}})
  fireEvent.click(button('임시저장'))
  await screen.findByText('임시저장했습니다.')
  const saved = rpc.mock.calls[0][1].draft.blocks[1]
  expect(saved).toMatchObject({section:'review', pending:true, visible:false, fields:{approved:'no'}})
  fireEvent.click(button('승인 검토'))
  fireEvent.click(button('승인 후 게시'))
  await screen.findByText('후기를 게시했습니다.')
  const payload = rpc.mock.calls[1][1]
  expect(payload).toMatchObject({publish:true,published:null,post_id:saved.id})
  expect(payload.draft.blocks[1]).toMatchObject({visible:true,fields:{approved:'yes'}})
  expect(payload.draft.blocks[1]).not.toHaveProperty('audience')
  fireEvent.click(button('수정'))
  fireEvent.change(screen.getByLabelText('내용'), {target:{value:'새로운 수정본'}})
  fireEvent.click(button('임시저장'))
  await screen.findByText(/수정본을 임시저장/)
  expect(rpc.mock.calls[2][1].draft.blocks[1]).toMatchObject({visible:true, pending:true, fields:{approved:'no'}})
  expect(screen.getByText(/원본 게시 중/)).toBeTruthy()
  expect(screen.getByRole('button',{name:'승인 검토'})).toBeTruthy()
})

it('dismisses the save status after the latest action, even if its text is unchanged', () => {
  function Notices() {
    const {notify,toast} = useSaveNotice()
    return <>{toast}<button onClick={() => notify('초안 저장 완료')}>저장</button></>
  }
  vi.useFakeTimers()
  try {
    render(<Notices />)
    fireEvent.click(button('저장'))
    act(() => vi.advanceTimersByTime(2000))
    fireEvent.click(button('저장'))
    act(() => vi.advanceTimersByTime(1800))
    expect(screen.getByRole('status').textContent).toBe('초안 저장 완료')
    act(() => vi.advanceTimersByTime(801))
    expect(screen.getByRole('status').textContent).toBe('')
  } finally { vi.useRealTimers() }
})

it('does not write a broken reference if an attachment fails to upload', async () => {
  const {rpc,upload} = await manager()
  upload.mockResolvedValueOnce({error:{message:'quota'}})
  fireEvent.click(button('자료실'))
  fireEvent.click(button('자료 등록'))
  const form = within(screen.getByRole('dialog'))
  fireEvent.change(form.getByLabelText('제목'), {target:{value:'듣기'}})
  fireEvent.change(form.getByLabelText(/첨부파일 · PDF/), {target:{files:[new File(['music'],'sound.mp3',{type:'audio/mpeg'})]}})
  fireEvent.click(form.getByText('임시저장'))
  await form.findByText(/첨부파일을 저장하지 못했습니다/)
  expect(form.getByRole('button',{name:'sound.mp3 첨부 취소'})).toBeTruthy()
  expect(rpc).not.toHaveBeenCalled()
  fireEvent.click(form.getByText('임시저장'))
  await screen.findByText('임시저장했습니다.')
  expect(rpc.mock.calls[0][1].draft.blocks[1]).toMatchObject({fields:{filename:'sound.mp3'}})
})

it('asks before enabling a hidden public post through the list shortcut', async () => {
  const row: Item = {...newItem('notice'), title:'설명회', visible:false, audience:{web:true, course:'off', parents:false, classIds:[]}}
  const {rpc} = await manager({...site,blocks:[...site.blocks,row]})
  fireEvent.click(button('설명회 숨김'))
  expect(screen.getByRole('alertdialog').textContent).toContain('첨부파일')
  choose('취소')
  expect(rpc).not.toHaveBeenCalled()
  fireEvent.click(button('설명회 숨김'))
  choose('공개')
  await screen.findByText('글을 게시했습니다.')
  expect(rpc.mock.calls[0][1].draft.blocks[1].visible).toBe(true)
  expect(rpc.mock.calls[0][1]).toMatchObject({publish:true,post_id:row.id,published:null})
})

it('flags built-in examples on the non-demo publish path', async () => {
  const {rpc} = await manager(starter())
  fireEvent.click(button('기존 자료 보관함'))
  fireEvent.click(button('보관본 반영'))
  expect(screen.getByRole('alertdialog').textContent).toContain('예시 학원')
  choose('취소')
  expect(rpc).not.toHaveBeenCalled()
})

it('leaves the editor and pending upload intact on Escape, discards only on explicit confirmation', async () => {
  const {rpc,upload} = await manager()
  fireEvent.click(button('공지 작성'))
  fireEvent.change(screen.getByLabelText('제목'), {target:{value:'오리엔테이션'}})
  fireEvent.change(screen.getByLabelText(/첨부파일 · PDF/), {target:{files:[new File(['PDF'],'오리엔테이션.pdf',{type:'application/pdf'})]}})
  fireEvent.click(button('닫기'))
  const prompt = screen.getByRole('alertdialog', { name: '저장하지 않고 닫을까요?' })
  fireEvent(prompt, new Event('cancel', {cancelable:true}))
  expect(screen.queryByRole('alertdialog')).toBeNull()
  expect(screen.getByDisplayValue('오리엔테이션')).toBeTruthy()
  expect(button('오리엔테이션.pdf 첨부 취소')).toBeTruthy()
  fireEvent.click(button('닫기'))
  choose('저장 안 함')
  expect(screen.queryByRole('dialog')).toBeNull()
  expect(upload).not.toHaveBeenCalled()
  expect(rpc).not.toHaveBeenCalled()
})

it.each([null, 'other'])('discards private drafts on sign-out or account switch to %s', async id => {
  const {account,rpc} = await manager()
  fireEvent.click(button('공지 작성'))
  fireEvent.change(screen.getByLabelText('제목'), {target:{value:'비공개 메모'}})
  account('owner')
  expect(screen.getByDisplayValue('비공개 메모')).toBeTruthy()
  account(id)
  expect(screen.queryByDisplayValue('비공개 메모')).toBeNull()
  expect(screen.getByText(/로그인 정보가 변경/)).toBeTruthy()
  expect(warned()).toBe(false)
  expect(rpc).not.toHaveBeenCalled()
})

it('never falls back to starter data for another account or a public site with a missing draft', async () => {
  const {db,owner,read} = backend()
  owner.mockResolvedValueOnce({data:{auth_id:'other'}})
  await expect(readDraft(db,'owner')).rejects.toThrow('편집 권한')
  expect(read).not.toHaveBeenCalled()
  read.mockResolvedValueOnce({data:[{kind:'public',body:site,revision:'v0'}]})
  await expect(readDraft(db,'owner')).rejects.toThrow('기존 초안')
})

it('treats an empty save acknowledgement as an error instead of resetting the revision', async () => {
  const {db,rpc} = backend()
  rpc.mockResolvedValueOnce({})
  await expect(persist(db,{doc:site,revision:'v1'},{},false,new Set())).rejects.toThrow('저장 결과')
})

it('keeps review changes, revoked approvals and deleted reviews private when restoring an old publication', () => {
  const approved = {...newItem('review'),fields:{approved:'yes'},visible:true,title:'수정 전'}
  const declined = {...approved,visible:false,fields:{approved:'no'}}
  const updated = {...approved,id:'updated',title:'수정 후'}
  const past = {...site,blocks:[approved,{...approved,id:'deleted'},{...approved,id:'updated'}]}
  const result = restored({...site,blocks:[declined,updated]},past)
  expect(result.blocks).toContainEqual(declined)
  expect(result.blocks.some(b => b.id === 'deleted')).toBe(false)
  expect(ready(result).blocks).toEqual([updated])
})

it('saves multiple video links and retries only unfinished files from one selection', async () => {
  const {rpc,upload} = await manager()
  upload.mockResolvedValueOnce({error:null}).mockResolvedValueOnce({error:{message:'quota'}})
  fireEvent.click(button('자료실'))
  fireEvent.click(button('자료 등록'))
  const form = within(screen.getByRole('dialog'))
  fireEvent.change(form.getByLabelText('제목'), {target:{value:'복습'}})
  fireEvent.click(form.getByLabelText('복습 영상으로 분류'))
  fireEvent.change(form.getByLabelText('영상 링크'), {target:{value:'https://example.org/1'}})
  fireEvent.click(form.getByText('영상 링크 추가'))
  fireEvent.change(form.getByLabelText('영상 링크 2'), {target:{value:'https://example.org/2'}})
  const picker = form.getByLabelText(/첨부파일 · PDF/)
  expect(picker.hasAttribute('multiple')).toBe(true)
  fireEvent.change(picker, {target:{files:[
    new File(['pdf'],'문제.pdf',{type:'application/pdf'}),
    new File(['mp3'],'듣기.mp3',{type:'audio/mpeg'}),
  ]}})
  fireEvent.click(form.getByText('임시저장'))
  await form.findByText(/첨부파일을 저장하지 못했습니다/)
  expect(form.getByLabelText('문제.pdf 제거')).toBeTruthy()
  expect(form.getByLabelText('듣기.mp3 첨부 취소')).toBeTruthy()
  fireEvent.click(form.getByText('임시저장'))
  await screen.findByText('임시저장했습니다.')
  expect(upload).toHaveBeenCalledTimes(3)
  expect(rpc.mock.calls[0][1].draft.blocks[1]).toMatchObject({
    fields:{filename:'문제.pdf'}, extraFiles:[{filename:'듣기.mp3'}],
    link:'https://example.org/1', extraLinks:['https://example.org/2'],
  })
  fireEvent.click(button('복습 영상'))
  fireEvent.click(button('이어서 작성'))
  expect(screen.getByDisplayValue('https://example.org/2')).toBeTruthy()
  fireEvent.click(button('문제.pdf 제거'))
  fireEvent.click(button('링크 2 삭제'))
  fireEvent.click(button('임시저장'))
  await waitFor(() => expect(rpc).toHaveBeenCalledTimes(2))
  expect(rpc.mock.calls[1][1].draft.blocks[1]).toMatchObject({
    fields:{filename:'듣기.mp3'}, extraFiles:[], link:'https://example.org/1', extraLinks:[],
  })
  expect(upload).toHaveBeenCalledTimes(3)
})
