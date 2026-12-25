// @vitest-environment jsdom
import {afterEach,expect,it,vi} from 'vitest'
import {cleanup,fireEvent,render,screen,within} from '@testing-library/react'
import {PackageReview} from '@/components/course/package-review'
import {PaperSelection} from '@/components/course/paper-choice'
import type {ReadingBlock} from '@/lib/course-reading-order'
import type {PackageQuestion} from '@/lib/course-package'

afterEach(()=>{cleanup();vi.restoreAllMocks()})
const scroll=vi.fn()
Object.defineProperty(HTMLElement.prototype,'scrollIntoView',{value:scroll,configurable:true})

const block=(id:string,type:ReadingBlock['type'],extra:Partial<ReadingBlock>={})=>
  ({id,type,page:1,questions:[1],...extra} satisfies ReadingBlock)
const question=(changes:Partial<PackageQuestion>={}):PackageQuestion=>({
  seat:1,question_type:'topic',answer:2,points:2,layout:[
    {t:'stem',html:'원래 발문'}, {t:'paras',paras:[{html:'본문 원본'}]},
    {t:'choices',layout:'grid',cols:1,items:[1,2,3,4,5].map((i)=>({no:'①②③④⑤'[i-1],html:'선지 '+i}))},
  ],
  explanation:{unit:'1',answer:['②'],reading_order:[
    block('stem','stem',{role:'stem',text:'원래 발문'}),
    block('passage','paragraph',{role:'passage',text:'❶ First source sentence. ❷ Second source sentence.'}),
    block('original-options','choices',{items:[{no:'②',text:'원래 선지'}]}),
    block('translation','section',{title:'해석',children:[block('translated','paragraph',{role:'translation',text:'❶ 첫 문장 해석'})]}),
    block('vocab','section',{title:'어휘',children:[block('words','table',{role:'vocabulary',rows:[[{text:'source'},{text:'원문'}]]})]}),
    block('answer','answer',{title:'정답',text:'②'}),
    block('context','section',{title:'새로운 세계, 맥락 잡기',children:[block('context-text','paragraph',{text:'교사의 맥락 원고'})]}),
    block('intent','section',{title:'문장의 의도',children:[block('intent-text','paragraph',{text:'본문 ❷를 보자.'})]}),
    block('fx','section',{title:'f(x) = ax + b',children:[block('fx-text','paragraph',{text:'교사의 함수 원고'})]}),
    block('judge-section','section',{title:'선지판단',children:[block('judge','judge',{rows:[
      {no:'②',correct:true,en:{text:'A correct option.'},why:{text:'❶에서 읽는다.'}},
      {no:'③',correct:false,en:{text:'UnusuallyLongUnbrokenWordForSmallScreens'},why:{text:'❷와 다르다. 명시되지 않은 ❸은 연결하지 않는다.'}},
    ]})]}),
  ]},
  ...changes,
})

it('keeps both summary columns in each selectable row and preserves the answer index',()=>{
  const choose=vi.fn()
  const fixture=question({layout:[{t:'choices',layout:'summary',head:['(A)','(B)'],
    items:Array.from('①②③④⑤',(no,i)=>({no,a:'long phrase '+i,b:'unbroken'.repeat(8)}))}]})
  const {container}=render(<PaperSelection.Provider value={{selected:null,correct:2,revealed:false,choose}}>
    <PackageReview part="paper" choiceMode="grid" question={fixture} tokens={{}} assets={{}}/>
  </PaperSelection.Provider>)
  const header=container.querySelector('[data-layout="summary"] > div')!
  const buttons=screen.getAllByRole('button')
  expect(buttons).toHaveLength(5)
  expect(header.children).toHaveLength(3)
  for(const button of buttons){
    expect(button.firstElementChild?.className).toBe(header.className)
    expect(button.firstElementChild?.children).toHaveLength(3)
  }
  fireEvent.click(buttons[2])
  expect(choose).toHaveBeenCalledWith(3)
})

it('keeps one original passage, authored sequence, exact available rates and chosen distractor',()=>{
  const {container}=render(<PackageReview question={question({correct_rate:52,choice_rates:[4,52,0,null,19]})}
    tokens={{}} assets={{}} mine={3} showOwnAnswer={false}/>)
  expect(screen.getAllByText(/First source sentence/)).toHaveLength(1)
  expect(screen.queryByText('본문 원본')).toBeNull()
  const order=Array.from(container.querySelectorAll('[data-block]'),node=>node.getAttribute('data-block'))
  expect(order.indexOf('answer')).toBeLessThan(order.indexOf('context'))
  expect(order.indexOf('intent')).toBeLessThan(order.indexOf('fx'))
  expect(order.indexOf('fx')).toBeLessThan(order.indexOf('judge'))
  expect(screen.getByText('52%',{exact:true})).toBeTruthy()
  expect(screen.getByText(/③ 0%/)).toBeTruthy()
  expect(screen.queryByText(/④ .*%/)).toBeNull()
  expect(within(container.querySelector<HTMLElement>('[data-picked]')!).getByText('시험에서 고른 오답')).toBeTruthy()
})

it('jumps only to sourced sentence numbers and restores focus to the same reason control',()=>{
  const {container}=render(<PackageReview question={question()} tokens={{}} assets={{}} mine={3}/>)
  expect(screen.queryByRole('button',{name:'❸ 원문 근거로 이동'})).toBeNull()
  const wrong=container.querySelector<HTMLElement>('[data-picked]')!
  const original=within(wrong).getByRole('button',{name:'❷ 원문 근거로 이동'})
  fireEvent.click(original)
  expect(document.activeElement?.getAttribute('data-commentary-target')).toBe('sentence-❷')
  fireEvent.click(screen.getByRole('button',{name:'보던 해설로 돌아가기'}))
  expect(document.activeElement).toBe(original)
  expect(screen.queryByLabelText('제공된 문항 통계')).toBeNull()
})

it('keeps a shared passage once and links to the selected question’s authored solution',()=>{
  const fixture=question()
  fixture.explanation.unit='41-42'
  fixture.seat=42
  const blocks=fixture.explanation.reading_order!
  blocks[0].questions=[41,42]
  blocks[2].questions=[41,42]
  blocks[1].questions=[41,42]
  blocks.push(block('part-41','solution',{questions:[41],head:{text:'41번 풀이'}}))
  blocks.push(block('part-42','solution',{questions:[42],head:{text:'42번 풀이'}}))
  const {container}=render(<PackageReview question={fixture} tokens={{}} assets={{}} mine={3}/>)
  fireEvent.click(screen.getByRole('button',{name:'42번 풀이'}))
  expect(container.querySelector('[data-block="part-42"]')).toBe(document.activeElement)
  expect(screen.getAllByText(/First source sentence/)).toHaveLength(1)
  expect(screen.getByRole('heading',{name:'41번 풀이'})).toBeTruthy()
})

it('omits the general analysis scaffold for a factual type and keeps the teacher’s evidence',()=>{
  const {container}=render(<PackageReview question={question({question_type:'notice'})} tokens={{}} assets={{}}/>)
  expect(container.querySelector('[data-block="context"],[data-block="intent"],[data-block="fx"]')).toBeNull()
  expect(screen.getByText(/A correct option/)).toBeTruthy()
  expect(screen.getByRole('button',{name:'해석'})).toBeTruthy()
})

it('keeps older notes intact and never infers a statistic from the legacy answer',()=>{
  const fixture=question({explanation:{unit:'1',answer:['②'],text:'강사가 쓴 종전 해설'}})
  render(<PackageReview question={fixture} tokens={{}} assets={{}}/>)
  expect(screen.getByText('강사가 쓴 종전 해설')).toBeTruthy()
  expect(screen.queryByLabelText('제공된 문항 통계')).toBeNull()
  expect(screen.getByRole('article',{name:'문제지'})).toBeTruthy()
})


it('keeps an authored correct rate and supplements only the missing available choice rates',()=>{
  const fixture=question({correct_rate:52,choice_rates:[10,52,17,13,8]})
  fixture.explanation.reading_order!.splice(6,0,block('rates','paragraph',{text:'정답률 52%'}))
  render(<PackageReview question={fixture} tokens={{}} assets={{}}/>)
  expect(screen.getAllByText(/정답률 52%/)).toHaveLength(1)
  expect(screen.getByText(/선택률 ① 10%/)).toBeTruthy()
})

it('links sentence 21 and later in archived long passages',()=>{
  const fixture=question({explanation:{unit:'1',answer:['②'],
    text:'㉑ A sentence in a long passage.\n해석',translation:{passage:'㉑ 장문의 스물한 번째 문장'}}})
  render(<PackageReview question={fixture} tokens={{}} assets={{}}/>)
  fireEvent.click(screen.getByRole('button',{name:'㉑ 원문 근거로 이동'}))
  expect(document.activeElement?.getAttribute('data-commentary-target')).toBe('sentence-㉑')
})
