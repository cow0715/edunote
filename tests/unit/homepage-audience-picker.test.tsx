// @vitest-environment jsdom
import { chooseHomepageOption } from './homepage-select-helper'
import { useState } from 'react'
import { afterEach, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import type { Audience } from '@/components/homepage/studio/audience'
import { AudiencePicker } from '@/components/homepage/studio/audience-picker'
import { Dashboard, Records } from '@/components/homepage/studio/dashboard'
import { block } from '@/components/homepage/studio/model'
import type { Item } from '@/components/homepage/studio/catalog'

afterEach(cleanup)

const classes = [{ id: 'a', name: '대치 월요반' }, { id: 'b', name: '목동 토요반' }]
const initial: Audience = { web: false, course: 'all', classIds: [], parents: false }
const specific: Audience = { ...initial, course: 'classes', classIds: ['a'], parents: true }

function setup(value = initial, error?: string) {
  const change = vi.fn()
  function Form() {
    const [audience, setAudience] = useState(value)
    const [listed,setListed]=useState(false)
    return <AudiencePicker value={audience} listed={listed} onChange={(next,flag) => { change(next); setAudience(next); if(flag!==undefined)setListed(flag) }}
      classes={classes} error={error} />
  }
  render(<Form />)
  return change
}
const check = (name: string) => fireEvent.click(screen.getByRole('checkbox', { name }))

it('allows several classes and parents plus a separately selected public homepage', () => {
  const change = setup()
  expect(screen.getByRole('group', { name: '홈페이지 공개 설정' })).toBeTruthy()
  const audience = within(screen.getByRole('group', { name: '내 수업 열람 대상' }))
  expect(audience.getByRole('checkbox', { name: '학부모도 열람 가능', checked: false })).toBeTruthy()
  expect(screen.getByRole('radio', { name: '홈페이지 비노출', checked: true })).toBeTruthy()
  expect(screen.getByRole('radio', { name: '전체 재원생', checked: true })).toBeTruthy()
  expect(screen.queryByText(/누구나 글과 첨부파일/)).toBeNull()
  fireEvent.click(screen.getByRole('radio', { name: '특정 반' }))
  expect(screen.getByText(/반을 선택/)).toBeTruthy()
  check('대치 월요반')
  check('목동 토요반')
  check('학부모도 열람 가능')
  expect(change).toHaveBeenLastCalledWith({ ...specific, classIds: ['a', 'b'] })
  fireEvent.click(screen.getByLabelText('전체 공개'))
  expect(screen.getByText(/누구나 글과 첨부파일/)).toBeTruthy()
  expect(change).toHaveBeenLastCalledWith({ ...specific, web: true, classIds: ['a', 'b'] })
  check('목동 토요반')
  fireEvent.click(screen.getByLabelText('수강생 전용'))
  expect(change).toHaveBeenLastCalledWith(specific)
  expect(screen.queryByText(/누구나 글과 첨부파일/)).toBeNull()
})

it('preserves classes for title-only access and restores family access from a web-only post', () => {
  const change = setup(specific)
  fireEvent.click(screen.getByRole('radio', { name: '전체 재원생' }))
  expect(change).toHaveBeenLastCalledWith({ ...initial, parents: true })
  fireEvent.click(screen.getByLabelText('전체 공개'))
  check('내 수업에도 게시')
  expect(screen.queryByText('학부모도 열람 가능')).toBeNull()
  expect(change).toHaveBeenLastCalledWith({ ...initial, course: 'off', web: true })
  fireEvent.click(screen.getByLabelText('수강생 전용'))
  expect(change).toHaveBeenLastCalledWith({...initial, parents:true})
  expect(screen.getByRole('radio',{name:'수강생 전용',checked:true})).toBeTruthy()
})

it('requires a deliberate choice to remove inaccessible classes without showing private IDs', () => {
  const change = setup({ ...specific, classIds: ['a', 'other-teacher-class-id'] })
  expect(screen.getByRole('alert').textContent).toContain('확인할 수 없는 반 1개')
  expect(screen.queryByText(/other-teacher-class-id/)).toBeNull()
  expect(change).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole('button', { name: '해당 반 제외' }))
  expect(change).toHaveBeenCalledWith(specific)
})

it('does not replace selected classes or offer stale choices on a lookup error', () => {
  const change = setup(specific, '반 목록을 불러오지 못했습니다.')
  expect(screen.getByRole('alert').textContent).toContain('반 목록')
  expect(screen.queryByText('대치 월요반')).toBeNull()
  expect(change).not.toHaveBeenCalled()
})

function entries(section: 'notice' | 'resource'): Item[] {
  return [
    { ...block('legacy', '기존 공개 글'), section },
    { ...block('private', '재원생 전용 글'), section, audience: specific },
    { ...block('both', '양쪽 게시 글'), section, audience: { ...initial, web: true } },
    { ...block('off', '숨겨진 글'), section, visible: false, audience: specific },
  ]
}

const actions = { add: vi.fn(), go: vi.fn(), edit: vi.fn(), remove: vi.fn(), toggle: vi.fn() }

it.each(['notice', 'resource'] as const)('filters %s drafts by destination without mixing hidden and active items', async page => {
  const doc = { brand: '', phones: '', channel: '', blocks: entries(page) }
  render(<Records {...actions} doc={doc} images={{}} classes={classes} page={page} initialFilter="all" />)
  const select = screen.getByRole('combobox', { name: '공개 대상 및 상태' })
  expect(screen.getByRole('button', { name: page === 'notice' ? '공지 작성' : '자료 등록' })).toBeTruthy()
  await chooseHomepageOption(select, '전체 공개')
  expect(screen.getByText('기존 공개 글')).toBeTruthy()
  expect(screen.getByText('양쪽 게시 글')).toBeTruthy()
  expect(screen.queryByText('재원생 전용 글')).toBeNull()
  expect(screen.getByText('2건 / 전체 4건')).toBeTruthy()
  await chooseHomepageOption(select, '내 수업')
  expect(screen.queryByText('기존 공개 글')).toBeNull()
  expect(screen.getByText('재원생 전용 글')).toBeTruthy()
  expect(screen.getByText('양쪽 게시 글')).toBeTruthy()
  expect(screen.queryByText('숨겨진 글')).toBeNull()
  fireEvent.change(screen.getByRole('searchbox'), { target: { value: '대치' } })
  expect(screen.getByText('1건 / 전체 4건')).toBeTruthy()
  expect(screen.getByText(/대치 월요반/)).toBeTruthy()
  await chooseHomepageOption(select, '숨김')
  expect(screen.getByText('숨겨진 글')).toBeTruthy()
  expect(screen.queryByText('재원생 전용 글')).toBeNull()
})

it.each(['notice', 'resource'] as const)('separates temporary %s drafts, live edits and hidden posts', async page => {
  const newDraft: Item = { ...block('new', '작성 중인 글'), section: page, audience: specific, visible: false, pending: true }
  const editDraft: Item = { ...block('editing', '수정한 글'), section: page, audience: { ...initial, web: true }, pending: true }
  const doc = { brand: '', phones: '', channel: '', blocks: [...entries(page), newDraft, editDraft] }
  const edit = vi.fn()
  const toggle = vi.fn()
  render(<Records {...actions} edit={edit} toggle={toggle} doc={doc} images={{}} classes={classes} page={page} initialFilter="all" />)
  const select = screen.getByRole('combobox', { name: '공개 대상 및 상태' })
  await chooseHomepageOption(select, '임시저장')
  expect(screen.getByText('2건 / 전체 6건')).toBeTruthy()
  expect(screen.getByText(/임시저장 · 내 수업 · 대치/)).toBeTruthy()
  expect(screen.getByText('원본 게시 중 · 수정본 있음')).toBeTruthy()
  expect(screen.queryByText(/홈페이지/)).toBeNull()
  expect(screen.queryByRole('button', {name: '작성 중인 글 숨김'})).toBeNull()
  fireEvent.click(screen.getByRole('button', {name: '이어서 작성'}))
  expect(edit).toHaveBeenCalledWith(newDraft)
  expect(toggle).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole('button', {name: '수정한 글 게시 중'}))
  expect(toggle).toHaveBeenCalledWith(editDraft)
  await chooseHomepageOption(select, '게시 중')
  expect(screen.queryByText('작성 중인 글')).toBeNull()
  expect(screen.getByText('수정한 글')).toBeTruthy()
  await chooseHomepageOption(select, '숨김')
  expect(screen.getByText('1건 / 전체 6건')).toBeTruthy()
  expect(screen.getByRole('button', {name: '숨겨진 글 숨김'})).toBeTruthy()
  for (const label of ['전체 공개', '내 수업']) {
    await chooseHomepageOption(select, label)
    expect(screen.queryByText('수정한 글')).toBeNull()
    expect(screen.queryByText('작성 중인 글')).toBeNull()
  }
})

it('distinguishes a new draft from unpublished changes on the recent notices list', () => {
  const doc = { brand: '', phones: '', channel: '', blocks: entries('notice').slice(0, 2).map(
    (item, index) => ({ ...item, pending: true, visible: index === 1 })) }
  render(<Dashboard {...actions} doc={doc} classes={classes} />)
  const recent = within(screen.getByRole('region', { name: '최근 등록 게시글' }))
  expect(recent.getByText('임시저장 · 홈페이지')).toBeTruthy()
  expect(recent.getByText('원본 게시 중 · 수정본 있음')).toBeTruthy()
  expect(recent.queryByText(/숨김/)).toBeNull()
})

it.each(['faq', 'review'] as const)('manages %s posts without showing course destinations', async page => {
  const fields = page === 'review' ? {approved: 'yes'} : undefined
  const pending = page === 'review' ? {approved: 'no'} : undefined
  const blocks: Item[] = [
    { ...block('live', '원래 글'), section: page, fields },
    { ...block('off', '내린 글'), section: page, visible: false, fields },
    { ...block('new', '새 초안'), section: page, pending: true, visible: false, fields: pending },
    { ...block('edit', '수정한 글'), section: page, pending: true, fields: pending },
  ]
  const doc = {brand: '', phones: '', channel: '', blocks}
  const edit = vi.fn()
  const add = vi.fn()
  const toggle = vi.fn()
  render(<Records {...actions} add={add} edit={edit} toggle={toggle} doc={doc} images={{}} page={page} initialFilter="all" />)
  fireEvent.click(screen.getByRole('button', {name: page === 'review' ? '후기 작성' : '질문 작성'}))
  expect(add).toHaveBeenCalledWith(page)
  expect(screen.getByText('수정한 글').compareDocumentPosition(screen.getByText('원래 글')) &
    Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  const select = screen.getByRole('combobox', {name:'게시 상태'})
  fireEvent.keyDown(select, {key:'Enter'})
  const list = within(await screen.findByRole('listbox'))
  expect(list.queryByRole('option', {name:'내 수업'})).toBeNull()
  expect(list.queryByRole('option', {name:'홈페이지'})).toBeNull()
  fireEvent.keyDown(list.getByRole('option', {name:'임시저장'}), {key:'Enter'})
  expect(screen.getByText('2건 / 전체 4건')).toBeTruthy()
  expect(screen.queryByRole('button', {name:'새 초안 숨김'})).toBeNull()
  expect(screen.getByText('원본 게시 중 · 수정본 있음')).toBeTruthy()
  if (page === 'review') {
    await chooseHomepageOption(select, '승인 대기')
    expect(screen.getByText('2건 / 전체 4건')).toBeTruthy()
    const buttons = screen.getAllByRole('button', {name:'승인 검토'})
    expect(buttons).toHaveLength(2)
    fireEvent.click(buttons[0])
    expect(screen.queryByRole('button', {name:'수정'})).toBeNull()
  } else {
    fireEvent.click(screen.getByRole('button', {name:'이어서 작성'}))
  }
  expect(edit).toHaveBeenCalledWith(page === 'review' ? blocks[3] : blocks[2])
  expect(toggle).not.toHaveBeenCalled()
  await chooseHomepageOption(select, '게시 중')
  expect(screen.getByText('2건 / 전체 4건')).toBeTruthy()
  fireEvent.click(screen.getByRole('button', {name:'수정한 글 게시 중'}))
  expect(toggle).toHaveBeenLastCalledWith(blocks[3])
  await chooseHomepageOption(select, '숨김')
  expect(screen.getByText('1건 / 전체 4건')).toBeTruthy()
  fireEvent.click(screen.getByRole('button', {name:'내린 글 숨김'}))
  expect(toggle).toHaveBeenLastCalledWith(blocks[1])
})

it.each(['notice', 'resource'] as const)('sorts %s by pin first, then most recent display date', page => {
  const blocks = entries(page).slice(0, 3).map((row, i) => ({
    ...row, fields: { date: '2027-01-0' + (i + 1), pin: i === 0 ? 'yes' : 'no' },
  }))
  const doc = { brand: '', phones: '', channel: '', blocks }
  render(<Records {...actions} doc={doc} images={{}} classes={classes} page={page} initialFilter="all" />)
  const titles = screen.getAllByText(/글$/).map(el => el.textContent)
  expect(titles).toEqual(['기존 공개 글', '양쪽 게시 글', '재원생 전용 글'])
  expect(screen.queryByText('게시 예정')).toBeNull()
})

it('counts live public posts and identifies course announcements on the dashboard', () => {
  const doc = { brand: '', phones: '', channel: '', blocks: [...entries('notice'), ...entries('resource').map(
    row => ({ ...row, id: 'file-' + row.id }))] }
  render(<Dashboard {...actions} doc={doc} classes={classes} />)
  const recent = within(screen.getByRole('region', { name: '최근 등록 게시글' }))
  expect(recent.getAllByText(/대치 월요반 · 학생 및 학부모/)).toHaveLength(2)
  expect(recent.queryByText(/게시 예정/)).toBeNull()
  expect(recent.getAllByText(/숨김.*대치 월요반/)).toHaveLength(2)
  fireEvent.click(screen.getByRole('button', { name: /전체 공개.*4/ }))
  expect(actions.go).toHaveBeenCalledWith('posts', 'public')
})
