// @vitest-environment jsdom
import {readFileSync} from 'node:fs'
import {afterEach,expect,it,vi} from 'vitest'
import {cleanup,fireEvent,render,screen} from '@testing-library/react'
import {FilterChoice} from '@/components/ui/interaction'
import {WeeklyNavigation} from '@/components/course/weekly-navigation'

afterEach(cleanup)

function luminance(hex:string) {
  const channels=[0,2,4].map(i=>parseInt(hex.slice(i,i+2),16)/255)
    .map(x=>x<=0.04045?x/12.92:((x+0.055)/1.055)**2.4)
  return channels[0]*0.2126+channels[1]*0.7152+channels[2]*0.0722
}

it('keeps solid actions readable in both themes',()=>{
  const tokens=readFileSync('src/app/theme-tokens.css','utf8')
  const values=(token:string)=>[...tokens.matchAll(new RegExp('--share-'+token+': *#([a-fA-F0-9]{6});','g'))].map(m=>luminance(m[1]))
  const backgrounds=values('blue-solid')
  const foregrounds=values('on-solid')
  expect(backgrounds).toHaveLength(2)
  backgrounds.forEach((bg,i)=>expect((foregrounds[i]+0.05)/(bg+0.05)).toBeGreaterThanOrEqual(4.5))
  const css=readFileSync('src/app/interaction.css','utf8')
  const primary=css.match(/\[data-action-style=primary\]\s*\{([^}]+)\}/)?.[1]
  expect(primary).toContain('color: var(--share-on-solid)')
  expect(primary).toContain('background: var(--share-blue-solid)')
  expect(tokens).toMatch(/--touch-target:\s*44px/)
  expect(tokens).toMatch(/--primary-height:\s*52px/)
})

it('marks a selected recipient with both a check and an accessible pressed state',()=>{
  const act=vi.fn()
  const {rerender}=render(<FilterChoice selected onClick={act}>학생</FilterChoice>)
  const choice=screen.getByRole('button',{name:'학생',pressed:true})
  expect(choice.querySelector('svg')).toBeTruthy()
  expect(choice.getAttribute('type')).toBe('button')
  fireEvent.click(choice)
  expect(act).toHaveBeenCalledOnce()
  rerender(<FilterChoice selected={false}>학생</FilterChoice>)
  expect(screen.getByRole('button',{pressed:false}).querySelector('svg')).toBeNull()
})

it('shows a short date in the trigger while retaining the full accessible week',()=>{
  const week={value:'a',label:'27주차 · 2026-09-11',resources:false}
  render(<WeeklyNavigation weeks={[week,...[1,2,3,4].map(n=>({value:String(n),label:n+'주차 · 2026-08-0'+n,resources:false}))]} week={week} pick={vi.fn()} attendance={vi.fn()} parent exam={false}/>)
  const picker=screen.getByRole('button',{name:'조회 주차 선택 · 27주차 · 2026-09-11'})
  expect(picker.textContent).toContain('27주차 · 9/11')
})
