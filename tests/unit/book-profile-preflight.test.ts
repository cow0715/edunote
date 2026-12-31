import { beforeEach, describe, expect, it, vi } from 'vitest'
const readReview=vi.hoisted(()=>vi.fn())
vi.mock('@/lib/book-pdf/bundle-queries',()=>({readPilotReview:readReview}))
const m=vi.hoisted(()=>({slice:vi.fn(),read:vi.fn(),pdfium:vi.fn(),map:vi.fn()}))
vi.mock('@/lib/book-pdf/pdf',()=>({bookPageSlice:m.slice}))
vi.mock('@/lib/book-pdf/layout-source',()=>({readLayoutSource:m.read}))
vi.mock('@/lib/book-pdf/pdfium-source',()=>({readPdfiumSource:m.pdfium}))
vi.mock('@/lib/book-pdf/profiles',async original=>({...await original<typeof import('@/lib/book-pdf/profiles')>(),mapBookProfile:m.map}))
import { bookPilotKeys, prepareBookProfiles, saveBookProfilePlan } from '@/lib/book-pdf/profile-preflight'
import { withPdfWorkerContext, type PdfWorkerContext } from '@/lib/pdf-import/context'
import { PdfBundleDeferred } from '@/lib/pdf-import/batch-policy'
import { nativeFixture } from '../fixtures/book-native'
import type { BookManifest } from '@/lib/book-pdf/types'
import type { SupabaseClient } from '@supabase/supabase-js'
import * as knownSource from '@/lib/book-pdf/known-source-policy'
import { bookSourceFingerprint } from '@/lib/book-pdf/proof'
import { BOOK_PDFIUM_SOURCE } from '@/lib/book-pdf/source-mode'
import { newPdfRoute } from '@/lib/pdf-import/routing'
import { BOOK_PROFILE_VERSION } from '@/lib/book-pdf/profiles'
beforeEach(()=>{vi.clearAllMocks();m.slice.mockResolvedValue('JVBERi0=');m.read.mockResolvedValue(nativeFixture().pages);m.map.mockReturnValue({mapping:nativeFixture().mapping,reasons:[]})})
function fixture(){
 const unit=nativeFixture().unit
 unit.questions[0].source_kind='chapter'
 const units=Array.from({length:10},(_,n)=>({...structuredClone(unit),key:`unit-${n+1}`,order:n+1,pages:[n+2]}))
 const manifest:BookManifest={version:1,page_count:11,ignored_pages:[1],printed_years:[],filename_year:null,question_count:10,units,errors:[],warnings:[]}
 const saved=new Map<string,unknown>()
 const context:PdfWorkerContext={signal:new AbortController().signal,concurrency:2,execute:fn=>fn(),stage:async()=>{},
  read:async<T>(key:string)=>(saved.get(key)??null) as T|null,write:async(key,v)=>{saved.set(key,v)}}
 return {manifest,saved,context}
}
describe('free whole-file preflight and pinned source snapshots',()=>{
 it('includes known cache regressions in the bounded pilot before requesting full-processing consent',()=>{
   const f=fixture(),target=f.manifest.units[7],hash=bookSourceFingerprint(target)
   const spy=vi.spyOn(knownSource,'knownSourcePolicy').mockImplementation((_pdf,source)=>source===hash?knownSource.KNOWN_SOURCE_POLICIES[0]:undefined)
   try {
     const keys=bookPilotKeys(f.manifest.units,new Map(),'a'.repeat(64))
     expect(keys[0]).toBe(target.key);expect(keys).toHaveLength(6)
   } finally {spy.mockRestore()}
 })
 it('includes an ambiguous window before filling the six representative slots',()=>{
   const f=fixture(),units=f.manifest.units
   units[2].questions.push({...units[2].questions[0],key:'shared-second'})
   units[3].pages=[5,6]
   units[4].questions[0].source_kind='mini_test'
   units[5].questions[0].source_kind='type'
   const sources=new Map(units.map(u=>[u.key,{pages:[],mapping:u.key==='unit-8'?null:nativeFixture().mapping,reasons:[]}]))
   const keys=bookPilotKeys(units,sources)
   expect(keys).toHaveLength(6);expect(keys).toContain('unit-8');expect(keys).toContain('unit-3')
 })
 it('reuses immutable native snapshots and a stable plan on restart',async()=>{
   const f=fixture(),run=()=>withPdfWorkerContext(f.context,()=>prepareBookProfiles(new Uint8Array(),f.manifest,'a'.repeat(64)))
   const first=await run();expect(first.plan?.pilot_keys).toHaveLength(6);expect(m.slice).toHaveBeenCalledTimes(10)
   for(const [key,value] of f.saved)f.saved.set(key,JSON.parse(JSON.stringify(value)))
   m.slice.mockClear();m.read.mockClear();const second=await run()
   expect(second.plan).toEqual(first.plan);expect(m.slice).not.toHaveBeenCalled();expect(m.read).not.toHaveBeenCalled()
 })
 it('holds an unknown layout rather than switching a whole file to paid mapping',async()=>{
   const f=fixture();m.map.mockReturnValue({mapping:null,reasons:['unknown boundary']})
   await expect(withPdfWorkerContext(f.context,()=>prepareBookProfiles(new Uint8Array(),f.manifest,'a'.repeat(64)))).rejects.toThrow('범용 AI 전체 전환 없이')
 })
 it.each(['anthropic', 'openai'] as const)('uses a bounded diverse pilot for a new %s bundle with many uncertain layouts', async provider => {
   const f = fixture(), units = f.manifest.units
   units.forEach((u, i) => { u.questions[0].key = 'reading:chapter:1:' + (i + 1); u.questions[0].number = i + 1 })
   const job = { kind: 'bank_book' as const, payload: { llmRoute: newPdfRoute('bank_book', provider), bookProfile: BOOK_PROFILE_VERSION,
     bundleId: '11111111-1111-4111-8111-111111111111' } }
   m.map.mockImplementation((_, u) => [3, 4, 7, 8].includes(u.order)
     ? { mapping: null, reasons: [u.order === 7 ? 'missing_heading' : 'unknown_stem'] }
     : { mapping: nativeFixture().mapping, reasons: [] })
   const run = () => withPdfWorkerContext(f.context, () => prepareBookProfiles(new Uint8Array(), f.manifest, 'a'.repeat(64), undefined, job))
   const { plan } = await run()
   expect(plan?.mapping_review).toBe(true)
   expect(plan?.pilot_keys).toHaveLength(6)
   expect(plan?.pilot_keys.slice(0, 2)).toEqual(['unit-3', 'unit-7'])
   expect((await run()).plan).toEqual(plan)
   expect(m.map).toHaveBeenCalledTimes(10)
   f.manifest.units[0].questions[0].printed_answer = null
   await expect(run()).rejects.toThrow('정답 목록')
 })
 it('never turns an unfamiliar short book into a full-file pilot and rejects an unpinned job', async () => {
   const f = fixture()
   f.manifest.units = f.manifest.units.slice(0, 4)
   f.manifest.question_count = 4
   f.manifest.units.forEach((u, i) => { u.questions[0].key += ':' + i; u.questions[0].number = i + 1 })
   m.map.mockReturnValue({ mapping: null, reasons: ['unclear headings'] })
   const job = { kind: 'bank_book' as const, payload: { bookProfile: BOOK_PROFILE_VERSION, bundleId: '11111111-1111-4111-8111-111111111111' } }
   const run = (payload: Record<string, unknown>) => withPdfWorkerContext(f.context, () =>
     prepareBookProfiles(new Uint8Array(), f.manifest, 'a'.repeat(64), undefined, { ...job, payload }))
   await expect(run(job.payload)).rejects.toThrow('범용 AI 전체 전환 없이')
   await expect(run({ ...job.payload, llmRoute: {} })).rejects.toThrow('모델 설정')
   const { plan } = await run({ ...job.payload, llmRoute: newPdfRoute('bank_book', 'openai') })
   expect(plan?.pilot_keys).toHaveLength(3)
   expect(plan?.ambiguous_units).toHaveLength(4)
 })
 it('requires an exact representative set and current approval for bulk processing of uncertain layouts', async () => {
   const plan = { version: 'jugis-two-column-v1', unit_count: 7, snapshot_hash: 'a'.repeat(64), mapping_review: true, pilot_keys: ['unit-3', 'unit-7'] }
   const rpc = vi.fn()
   const db = { rpc } as unknown as SupabaseClient
   const job = { id: 'job', lease_token: 'token', target_id: 'document', teacher_id: 'teacher' } as Parameters<typeof saveBookProfilePlan>[1]
   const run = () => saveBookProfilePlan(db, job, plan)
   rpc.mockResolvedValueOnce({ data: { phase: 'pilot', pilot_keys: ['unit-1'] } })
   await expect(run()).rejects.toThrow('대표 구간 범위')
   rpc.mockResolvedValueOnce({ data: { phase: 'pilot', pilot_keys: plan.pilot_keys } })
   expect((await run()).phase).toBe('pilot')
   rpc.mockResolvedValueOnce({ data: { phase: 'pilot_review' } })
   await expect(run()).rejects.toThrow('대표 구간 확인 대기')
   const bulk = { data: { phase: 'bulk', pilot_keys: plan.pilot_keys } }
   const approved = { phase: 'bulk', approved: true, review: { snapshot: 'checked' }, snapshot_current: 'checked' }
   for (const info of [null, { ...approved, approved: false }, { ...approved, snapshot_current: 'changed' }]) {
     rpc.mockResolvedValueOnce(bulk)
     readReview.mockResolvedValueOnce({ data: info })
     await expect(run()).rejects.toThrow('승인 기록')
   }
   rpc.mockResolvedValueOnce(bulk)
   readReview.mockResolvedValueOnce({ data: approved })
   expect((await run()).phase).toBe('bulk')
   expect(readReview).toHaveBeenLastCalledWith(db, 'document', 'teacher')
 })
 it('feeds PDFium pages into the same profile mapper and keeps PDF.js checkpoints separate', async () => {
   const f = fixture()
   const pdfiumPages = structuredClone(nativeFixture().pages)
   m.pdfium.mockResolvedValue(pdfiumPages)
   const run = (mode?: typeof BOOK_PDFIUM_SOURCE) => withPdfWorkerContext(f.context,
     () => prepareBookProfiles(new Uint8Array(), f.manifest, 'a'.repeat(64), mode))
   await run()
   m.map.mockClear()
   await run(BOOK_PDFIUM_SOURCE)
   expect(m.pdfium).toHaveBeenCalledTimes(10)
   expect(m.read).toHaveBeenCalledTimes(10)
   expect(m.map.mock.calls[0][0]).toBe(pdfiumPages)
   await run(BOOK_PDFIUM_SOURCE)
   expect(m.pdfium).toHaveBeenCalledTimes(10)
 })
 it('rejects unsupported families before extracting additional source windows',async()=>{
   const f=fixture();delete f.manifest.units[0].questions[0].source_kind
   await expect(prepareBookProfiles(new Uint8Array(),f.manifest,'a'.repeat(64))).rejects.toThrow('AI 요청 전에')
   expect(m.slice).not.toHaveBeenCalled()
 })
 it('distinguishes a durable scheduling barrier from a quality hold',async()=>{
   const rpc=vi.fn().mockResolvedValueOnce({data:{waiting:true}}).mockResolvedValueOnce({data:{phase:'held',reason:'parser changed'}})
   const db={rpc} as unknown as SupabaseClient,job={id:'job',lease_token:'token'} as Parameters<typeof saveBookProfilePlan>[1]
   const plan={ version:'jugis-two-column-v1',snapshot_hash:'b'.repeat(64),pilot_keys:['unit-1'],unit_count:1 }
   await expect(saveBookProfilePlan(db,job,plan)).rejects.toBeInstanceOf(PdfBundleDeferred)
   await expect(saveBookProfilePlan(db,job,plan)).rejects.toThrow('parser changed')
 })
})
