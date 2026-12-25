// @vitest-environment jsdom
import { chooseHomepageOption } from './homepage-select-helper'
import { afterEach, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { sample, sampleClasses } from '@/app/teacher/sample'
import { audienceError, audienceOf, newAudience, previewPosts, validateTargets, websiteBlocks } from '@/components/homepage/studio/audience'
import { newItem, publicItems, ready, type Item } from '@/components/homepage/studio/catalog'
import { restored } from '@/components/homepage/studio/changes'
import { Editor } from '@/components/homepage/studio/editor'
import { BoardPreview } from '@/components/homepage/studio/board-preview'
import { flatten, toPublic } from '@/components/homepage/studio/model'
import type { DemoControls } from '@/components/homepage/studio/demo-types'

afterEach(() => { cleanup(); vi.restoreAllMocks() })
const school = sampleClasses[0]
const onlyClass = { ...newAudience(), course: 'classes' as const, classIds: [school.id] }

it.each(['notice', 'resource'] as const)('keeps new %s posts and their assets out of every public projection', type => {
  const post: Item = { ...newItem(type), title: '전용', text:'반 설명', fields: { file:'private.pdf' },
    image:'private-image', kind:'grid2', photos: [{image:'private-gallery',alt:'private-alt'}] }
  expect(audienceOf(post)).toEqual({web:false,course:'all',classIds:[],parents:false})
  const dual = {...newItem(type), audience: {...onlyClass, web:true}, title:'공통'}
  const doc = {...sample,blocks:[...sample.blocks, post, dual]}
  for (const list of [websiteBlocks(flatten(doc).blocks), publicItems(doc), ready(doc).blocks, toPublic(doc).blocks]) {
    const json = JSON.stringify(list)
    expect(json).not.toMatch(/private-|private.pdf|classIds|audience|반 설명/)
    expect(json).not.toContain(school.id)
    expect(list.some(b => b.id === dual.id)).toBe(true)
    expect(list.some(b => b.id === post.id)).toBe(false)
  }
  expect(dual.audience.classIds).toEqual([school.id])
})

it('preserves legacy public items but refuses malformed and incomplete audience choices', () => {
  const legacy = { ...newItem('notice'), title:'기존 글' }
  delete legacy.audience
  expect(audienceOf(legacy).web).toBe(true)
  const broken = { ...legacy, audience: null } as unknown as Item
  expect(websiteBlocks([broken])).toEqual([])
  expect(audienceError({ ...legacy, audience:{ ...onlyClass, classIds:[] }})).toMatch(/반/)
  expect(audienceError({ ...legacy, audience:onlyClass }, [])).toMatch(/반/)
  expect(audienceError({ ...legacy, audience:{ ...onlyClass, classIds:[], course:'off' }})).toMatch(/게시/)
})

it('prevents a private file from becoming a public attachment via another post', () => {
  const shared = { file:'same.pdf' }
  const web = { ...newItem('resource'), title:'공개', audience:{ ...newAudience(),web:true }, fields:shared }
  const course = { ...newItem('notice'), title:'수업용', fields:shared }
  for(const visible of [true,false]) {
    expect(() => validateTargets({...sample, blocks:[web, {...course, visible}]})).toThrow(/파일/)
  }
})

it('keeps the newer course copy, targets and hidden notices when restoring an old website', () => {
  const privatePost = { ...newItem('notice'), title:'대치 전용', audience:onlyClass }
  const both = { ...newItem('resource'), title:'공통', audience:{...onlyClass, web:true} }
  const hidden = { ...newItem('resource'), title:'보류', visible:false }
  const draft = { ...sample, blocks:[privatePost, both, hidden] }
  const earlier = { ...sample, blocks:draft.blocks.map(b => ({ ...b, title:'예전 공개 글', visible:true, audience:{...newAudience(),web:true} })) }
  const result = restored(draft, earlier)
  expect(result.blocks).toEqual(draft.blocks)
  expect(websiteBlocks(result.blocks).map(b => b.title)).toEqual(['공통'])
})

it('switches between student and parent posts without showing another class', async () => {
  render(<BoardPreview doc={sample} classes={sampleClasses} images={{}} download={vi.fn()}/>)
  expect(screen.getByText('대치 월요반 강의실 변경')).toBeTruthy()
  expect(screen.getByText('구문 1주차 복습 문장')).toBeTruthy()
  await chooseHomepageOption(screen.getByLabelText('미리 볼 대상'), '학부모')
  expect(screen.getByText('대치 월요반 강의실 변경')).toBeTruthy()
  expect(screen.queryByText('구문 1주차 복습 문장')).toBeNull()
  await chooseHomepageOption(screen.getByLabelText('미리 볼 반'), sampleClasses[7].name)
  expect(screen.queryByText('대치 월요반 강의실 변경')).toBeNull()
  expect(screen.queryByText('평촌 일요반 빈칸 오답 정리')).toBeNull()
  await chooseHomepageOption(screen.getByLabelText('미리 볼 대상'), '학생')
  expect(screen.getByText('평촌 일요반 빈칸 오답 정리')).toBeTruthy()
  await chooseHomepageOption(screen.getByLabelText('미리 볼 반'), '공통 글만')
  expect(screen.queryByText('평촌 일요반 빈칸 오답 정리')).toBeNull()
  expect(previewPosts(sample, '', true).every(b => b.audience?.parents && b.audience.course==='all')).toBe(true)
})

it('confirms website exposure before registering a single post and leaves other drafts alone', async () => {
  const previous = HTMLDialogElement.prototype.showModal
  const close = HTMLDialogElement.prototype.close
  HTMLDialogElement.prototype.showModal = function () { this.open=true }
  HTMLDialogElement.prototype.close = function () { this.open=false }
  try {
    const local: DemoControls = {questions:[], history:[], save:vi.fn().mockResolvedValue('next'),
      changeQuestions:vi.fn(), upload:vi.fn(), download:vi.fn(), reset:vi.fn()}
    render(<Editor db={null} initial={{doc:sample,revision:null}} assets={{}} demo={local} classes={sampleClasses}/>)
    fireEvent.click(screen.getByRole('button',{name:'공지 작성'}))
    const form = within(screen.getByRole('dialog'))
    expect(form.getByRole('radio',{name:'수강생 전용',checked:true})).toBeTruthy()
    expect(form.getByRole('checkbox',{name:'학부모도 열람 가능',checked:true})).toBeTruthy()
    fireEvent.change(form.getByLabelText('제목'),{target:{value:'수업 안내'}})
    fireEvent.click(form.getByLabelText('전체 공개'))
    fireEvent.click(form.getByText('등록'))
    const confirmation = within(screen.getByRole('alertdialog'))
    expect(confirmation.getByText(/첨부파일/)).toBeTruthy()
    fireEvent.click(confirmation.getByRole('button', {name:'취소'}))
    expect(local.save).not.toHaveBeenCalled()
    expect(form.getByDisplayValue('수업 안내')).toBeTruthy()
    fireEvent.click(form.getByText('등록'))
    fireEvent.click(within(screen.getByRole('alertdialog')).getByRole('button',{name:'공개'}))
    await screen.findByText('글을 등록했습니다.')
    expect(local.save).toHaveBeenCalledWith(expect.objectContaining({doc:expect.objectContaining({
      blocks:expect.arrayContaining([expect.objectContaining({title:'수업 안내', audience:{ ...newAudience(),web:true,parents:true }})])
    })}),{},true,expect.any(String))
    expect(vi.mocked(local.save).mock.calls[0][3]).toBe(vi.mocked(local.save).mock.calls[0][0].doc.blocks.at(-1)?.id)
  } finally {
    HTMLDialogElement.prototype.showModal=previous
    HTMLDialogElement.prototype.close=close
  }
})
