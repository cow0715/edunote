// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import ConceptTagsPage from '@/app/(admin)/concept-tags/page'
import { useConceptTags } from '@/hooks/use-concept-tags'

const clients: QueryClient[] = []
afterEach(() => {
  cleanup()
  clients.splice(0).forEach(client => client.clear())
  vi.unstubAllGlobals()
})

function SchoolEditor() {
  const {data} = useConceptTags()
  return <span>내신 문항 편집기 {data?.length}개</span>
}

function setup() {
  const areas = [
    {id:'old',name:'독해 유형',sort_order:0},
    {id:'flow',name:'글의 흐름',exam_scope:'csat',sort_order:0},
    {id:'long',name:'장문 독해',exam_scope:'csat',sort_order:2},
  ]
  const tags = [
    {id:'old-tag',name:'내신 삽입',exam_scope:'legacy',concept_category_id:'old',sort_order:0},
    {id:'insert',name:'문장 삽입',exam_scope:'csat',concept_category_id:'flow',sort_order:1},
    {id:'order',name:'글의 순서',exam_scope:'csat',concept_category_id:'flow',sort_order:2},
    {id:'title',name:'제목',exam_scope:'csat',concept_category_id:'long',sort_order:4},
  ]
  const writes: {path:string; method:string; body:unknown}[] = []
  const request = vi.fn(async (path:string, init?:RequestInit) => {
    if (path === '/api/concept-categories?scope=all') return Response.json(areas)
    if (path === '/api/concept-tags?scope=all') return Response.json(tags)
    if (path === '/api/concept-tags') {
      if (!init?.method) return Response.json([tags[0]])
    }
    const body = JSON.parse(String(init?.body))
    writes.push({path,method:init?.method ?? '',body})
    if (body.name === '실패') return Response.json({error:'저장하지 못했어요.'},{status:409})
    if (path === '/api/concept-tags/insert') {
      Object.assign(tags[1],body)
      return Response.json(tags[1])
    }
    if (path === '/api/concept-tags' && init?.method === 'POST') {
      const tag = {...body,id:'custom'}
      tags.push(tag)
      return Response.json(tag)
    }
    if (path === '/api/concept-categories' && init?.method === 'POST') {
      const area = {...body,id:'new'}
      areas.push(area)
      return Response.json(area)
    }
    throw Error(path)
  })
  vi.stubGlobal('fetch', request)
  const client = new QueryClient({defaultOptions:{queries:{retry:false}}})
  clients.push(client)
  render(<QueryClientProvider client={client}><ConceptTagsPage/><SchoolEditor/></QueryClientProvider>)
  return {writes, request}
}

const button = (name:string) => screen.getByRole('button',{name})
const change = (label:string, value:string) => fireEvent.change(screen.getByLabelText(label),{target:{value}})

it('수능 유형은 검색하고 내신 분류는 편집 없이 조회한다',async()=>{
  const {writes} = setup()
  await screen.findByText('내신 문항 편집기 1개')
  expect(await screen.findByText('수능 영역 2개')).toBeTruthy()
  expect(screen.getByText('· 유형 3개')).toBeTruthy()
  const archive = screen.getByText('기존 내신 유형 1개').closest('details')!
  fireEvent.click(screen.getByText('기존 내신 유형 1개'))
  expect(within(archive).getByText('내신 삽입')).toBeTruthy()
  expect(within(archive).queryByRole('button')).toBeNull()
  expect(screen.queryByRole('button',{name:/초기화|삭제/})).toBeNull()
  change('영역 또는 유형 검색','문장삽입')
  expect(screen.queryByRole('button',{name:/장문 독해/})).toBeNull()
  fireEvent.click(button('글의 흐름 유형 2개'))
  expect(button('문장 삽입 수정')).toBeTruthy()
  expect(writes).toEqual([])
})

it('기존 태그 ID를 유지해 소속 영역을 바꾸고 대상 영역을 펼친다',async()=>{
  const {writes} = setup()
  fireEvent.click(await screen.findByRole('button',{name:'글의 흐름 유형 2개'}))
  fireEvent.click(button('문장 삽입 수정'))
  expect(screen.queryByRole('option',{name:'독해 유형'})).toBeNull()
  change('소속 영역','long')
  change('유형 이름','제목')
  expect(button('저장').hasAttribute('disabled')).toBe(true)
  expect(screen.getByRole('alert').textContent).toContain('같은 이름')
  change('유형 이름','장문 삽입')
  fireEvent.click(button('저장'))
  await screen.findByRole('button',{name:'장문 삽입 수정'})
  expect(button('장문 독해 유형 2개').getAttribute('aria-expanded')).toBe('true')
  expect(writes).toEqual([{path:'/api/concept-tags/insert',method:'PUT',body:{
    name:'장문 삽입',concept_category_id:'long',sort_order:5,
  }}])
})

it('새 영역과 유형은 수능으로만 저장하고 실패하면 입력값이 유지된다',async()=>{
  const {writes} = setup()
  fireEvent.click(await screen.findByRole('button',{name:'영역 추가'}))
  change('영역 이름',' 듣기 ')
  fireEvent.click(button('저장'))
  fireEvent.click(await screen.findByRole('button',{name:'유형 추가'}))
  change('유형 이름','실패')
  fireEvent.click(button('저장'))
  expect((await screen.findByRole('alert')).textContent).toContain('저장하지 못했어요.')
  expect(screen.getByDisplayValue('실패')).toBeTruthy()
  change('유형 이름','대화의 목적')
  fireEvent.click(button('저장'))
  await waitFor(()=>expect(button('대화의 목적 수정')).toBeTruthy())
  expect(writes[0]).toEqual({path:'/api/concept-categories',method:'POST',body:{
    name:'듣기',exam_scope:'csat',sort_order:3,
  }})
  expect(writes[2]).toEqual({path:'/api/concept-tags',method:'POST',body:{
    name:'대화의 목적',exam_scope:'csat',sort_order:0,concept_category_id:'new',
  }})
})
