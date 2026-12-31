import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { parseCoursePackage } from '@/lib/course-package'
import { PackageReview } from '@/components/course/package-review'
import { gradeCourseAttempt } from '@/lib/course-exam'

function fixture(size = 12) {
  return {format:'chu-typeset-export',version:1,material:{kind:size===12?'half_mock':'full_mock',name:'sample',title:'연습'},
    items:Array.from({length:size},(_,i)=>({seat:i+1,question_type:'topic',answer:'2',points:i<10?3:2,
      layout:[{t:'stem',html:'<u>example</u>'}],explanation:{unit:String(i+1),answer:['②'],text:'해설'}}))}
}
describe('주차 모의고사 패키지',()=>{
  it('선지판단의 번호 없는 풀이 단계와 번호가 있는 정답을 순서대로 표시한다',()=>{
    const sample=fixture()
    const rows=[
      {no:null,role:'step',ko:{text:'주어진 글 → (C)'},why:{text:'대조 관계'}},
      {role:'step',ko:{text:'(C) → (B) → (A)'},why:{text:'연결 근거'}},
      {no:'②',correct:true,ko:{text:'(C) － (B) － (A)'}},
    ]
    Object.assign(sample.items[8].explanation,{reading_order:[
      {id:'section',type:'section',page:19,questions:[9],title:'선지판단',children:[
        {id:'judge',type:'judge',page:19,questions:[9],rows},
      ]},
    ]})
    const pkg=parseCoursePackage(sample)
    const html=renderToStaticMarkup(createElement(PackageReview,{question:pkg.items[8],tokens:pkg.tokens,assets:{},mine:1}))
    expect(html).toContain('<h4>주어진 글 → (C)</h4><p>대조 관계</p>')
    expect(html).toContain('<h4>(C) → (B) → (A)</h4><p>연결 근거</p>')
    expect(html).toContain('data-correct="true"><b>②</b>')
    expect(html).not.toMatch(/data-picked|null|<b>①/)
    Object.assign(rows[0],{no:1})
    expect(()=>parseCoursePackage(sample)).toThrow('rows.0')
  })
  it.each([12,45])('%i문항의 OMR 자리 순서로 채점한다',size=>{
    const sample = fixture(size)
    sample.items.reverse()
    const pkg = parseCoursePackage(sample)
    const result = gradeCourseAttempt(pkg.keys,[0,...Array(size-1).fill(2)])
    expect(result.wrong).toEqual([{number:1,type:'주제',selected:0,answer:2}])
    expect(pkg.items[0].seat).toBe(1)
  })
  it('묶음 해설에서 해당 자리의 정답을 확인한다',()=>{
    const sample = fixture()
    Object.assign(sample.items[11].explanation,{unit:'10-12',answer:['⑤','①','②']})
    expect(parseCoursePackage(sample).keys[11].answer).toBe(2)
    sample.items[11].answer='1'
    expect(()=>parseCoursePackage(sample)).toThrow('12번')
  })
  it('중복 번호, 빈 해설, 조판 정답 경고는 등록하지 않는다',()=>{
    const sample = fixture()
    expect(()=>parseCoursePackage({...sample,warnings:['정답 불일치']})).toThrow('경고')
    sample.items[1].seat=1
    expect(()=>parseCoursePackage(sample)).toThrow('2번')
    sample.items[1].seat=2
    sample.items[1].explanation.text=' '
    expect(()=>parseCoursePackage(sample)).toThrow('해설')
  })
  it('조판의 밑줄과 빈칸을 살리고 알 수 없는 마크업은 텍스트로 표시한다',()=>{
    const sample = fixture()
    sample.items[0].layout[0].html='<u>test</u> <blank/> <custom>text</custom>'
    const pkg = parseCoursePackage(sample)
    const html=renderToStaticMarkup(createElement(PackageReview,{question:pkg.items[0],tokens:pkg.tokens,assets:{}}))
    expect(html).toContain('<u>test</u>')
    expect(html).toContain('&lt;custom&gt;')
    expect(html).toContain('해설 1번')
  })
  it.runIf(process.env.EDUNOTE_PACKAGE_FIXTURE)('강사 하프 A형 1회 실물의 12문항 및 묶음 해설을 표시한다',()=>{
    const pkg=parseCoursePackage(JSON.parse(readFileSync(process.env.EDUNOTE_PACKAGE_FIXTURE!,'utf8')))
    const result=gradeCourseAttempt(pkg.keys,Array(12).fill(0))
    expect(result.total).toBe(28)
    expect(result.wrong).toHaveLength(12)
    for(const item of pkg.items){
      const html=renderToStaticMarkup(createElement(PackageReview,{question:item,tokens:pkg.tokens,assets:{},textStyles:pkg.textStyles}))
      expect(html).toContain('해설 '+item.explanation.unit+'번')
      expect(html).toContain('해석')
      if(item.seat===9) expect(html).toContain('<table>')
      if(item.explanation.reading_order?.length){
        const order=item.explanation.reading_order.map(block=>html.indexOf('data-block="'+block.id+'"'))
        expect(order.every((at,i)=>at>=0 && (!i || at>order[i-1]))).toBe(true)
        expect(html).toContain('text-decoration-color:')
        if(item.seat>=10) for(const n of [10,11,12]) expect(html).toContain('data-questions="'+n+'"')
        continue
      }
      expect(html).toContain('주석 영문 지문')
      if(item.seat>=10) {
        expect(html).toContain('<h3>'+item.seat+'번 풀이</h3>')
        expect(html.indexOf(item.seat+'번 풀이')).toBeLessThan(html.indexOf('묶음의 다른 문항 풀이'))
      }
      if(item.seat===3) expect(html).toMatch(/data-correct="true"><b>②<\/b>/)
    }
  })
})

