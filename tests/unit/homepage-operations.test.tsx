// @vitest-environment jsdom
import {afterEach,expect,it,vi} from 'vitest'
import {cleanup,fireEvent,render,screen,within} from '@testing-library/react'
import {sample,sampleClasses} from '../fixtures/homepage-data'
import {Editor} from '@/components/homepage/studio/editor'
import {PostCheck} from '@/components/homepage/studio/post-check'
import {newItem} from '@/components/homepage/studio/catalog'

afterEach(cleanup)
const click=(name:string)=>fireEvent.click(screen.getByRole('button',{name}))
const demo=()=>({questions:[],history:[],changeQuestions:vi.fn(),upload:vi.fn(),download:vi.fn(),save:vi.fn().mockResolvedValue('version')})
it('separates live operations from old site content and keeps video storage compatible', async()=>{
  HTMLDialogElement.prototype.showModal=function(){this.open=true}
  HTMLDialogElement.prototype.close=function(){this.open=false}
  const local=demo()
  render(<Editor boardOnly classes={sampleClasses} initial={{doc:sample,revision:null}} db={null} assets={{}} demo={local}/>)
  expect(screen.queryByRole('link',{name:'시안 보기'})).toBeNull()
  expect(screen.queryByRole('button',{name:'초기화'})).toBeNull()
  expect(screen.queryByText('기존 자료 보관함')).toBeNull()
  expect(screen.queryByText('보관본 반영')).toBeNull()
  expect(screen.queryByText(/Q&A|미답변/)).toBeNull()
  expect(screen.getByRole('button',{name:/^전체 게시글/})).toBeTruthy()
  click('운영 홈페이지')
  expect(screen.queryByText(/Q&A|질문/)).toBeNull()
  expect(screen.getByText(/다시 배포/)).toBeTruthy()
  click('수강생 전용')
  click('복습 영상')
  click('영상 등록')
  const dialog=within(screen.getByRole('dialog'))
  fireEvent.change(dialog.getByLabelText('제목'),{target:{value:'시제 복습 영상'}})
  fireEvent.change(dialog.getByLabelText('영상 링크'),{target:{value:'https://example.com/lesson'}})
  fireEvent.click(dialog.getByRole('button',{name:'등록'}))
  await screen.findByText('글을 등록했습니다.')
  expect(local.save.mock.calls[0][0].doc.blocks.at(-1)).toMatchObject({
    section:'resource',fields:{video:'yes',listing:'locked'},audience:{parents:true,course:'all',web:false},
  })
  expect(screen.getByText('시제 복습 영상')).toBeTruthy()
  click('자료실')
  expect(screen.queryByText('시제 복습 영상')).toBeNull()
})
it('previews a pending draft without changing its visibility or disclosing the body to visitors and excluded parents',()=>{
  const item={...newItem('resource'),pending:true,visible:false,title:'수업 자료',text:'비공개 문장',
    fields:{listing:'locked'},audience:{course:'classes' as const,classIds:[sampleClasses[1].id],web:false,parents:false}}
  const view=render(<PostCheck item={item} classes={sampleClasses}/>)
  fireEvent.click(screen.getByText('게시 후 미리보기'))
  expect(screen.getByText('수업 자료')).toBeTruthy()
  expect(screen.queryByText('비공개 문장')).toBeNull()
  click('학생')
  expect(screen.getByText('비공개 문장')).toBeTruthy()
  click('학부모')
  expect(screen.queryByText('비공개 문장')).toBeNull()
  view.rerender(<PostCheck item={{...item,audience:{...item.audience,parents:true}}} classes={sampleClasses}/>)
  expect(screen.getByText('비공개 문장')).toBeTruthy()
  expect(item.visible).toBe(false)
  expect(item.pending).toBe(true)
})
