import { chromium } from 'playwright-core'
import { build } from 'esbuild'
import tailwind from '@tailwindcss/postcss'
import postcss from 'postcss'
import { mkdir, readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import assert from 'node:assert/strict'

import { checkInvites } from './invite-check.mjs'
import { compare } from './compare.mjs'

const differences=[]
const font=await readFile('public/homepage-view/PretendardVariable.woff2','base64')
const results='tests/browser/results'
await mkdir(results,{recursive:true})
const style=resolve('src/app/globals.css')
const css=await postcss([tailwind()]).process(await readFile(style,'utf8'),{from:style})
const js=await build({
  entryPoints:['tests/browser/surfaces.jsx'], bundle:true, write:false, jsx:'automatic',
  define:{'process.env':'{ "NODE_ENV": "production" }'},alias:{'@':resolve('src')},
})
const notification=await build({
  entryPoints:['tests/browser/notification.jsx'],bundle:true,write:false,jsx:'automatic',
  define:{'process.env':'{ "NODE_ENV": "production" }'},alias:{'@':resolve('src')},
  plugins:[{name:'notification-fixtures',setup(api){
    api.onResolve({filter:/^(?:next\/navigation|\.\/notice-contact|\.\/notice-actions)$/},a=>({namespace:'fixture',path:a.path}))
    api.onLoad({filter:/.*/,namespace:'fixture'},()=>({contents:`export const useRouter=()=>({refresh:()=>{}}),NoticeContact=()=>null,
      planningRoster=async()=>[{linked:true,classIds:['a'],guardians:[{linked:false}]}],
      saveAutoRule=async(k,value)=>{
        window.calls=(window.calls||0)+1
        if(window.failSave){await new Promise(resolve=>setTimeout(resolve,3000));throw Error('Fixture error')}
        window.recordRule(k,value)
      }`}))
  }}]
})
const browser=await chromium.launch({args:['--font-render-hinting=none','--hide-scrollbars'],channel:process.env.DESIGN_BROWSER||'chrome'})
try {
  await checkInvites(browser,css.css)
  for(const width of [320,375,430,1280]) for(const dark of [false,true]){
    const name=width+'-'+(dark?'dark':'light')
    const page=await browser.newPage({deviceScaleFactor:1,locale:'ko-KR',timezoneId:'Asia/Seoul',viewport:{width,height:812},reducedMotion:'reduce',hasTouch:width<768})
    const errors=[]
    page.on('pageerror',e=>{errors.push(e.message); console.error(e.message)})
    page.setDefaultTimeout(10000)
    await page.route('**/*',route=>route.abort())
    const button=name=>page.getByRole('button',{name})
    async function capture(state){
      const key=name+'-'+state
      const image=await page.screenshot({path:results+'/'+key+'.png',fullPage:state!=='notification-panel'&&state!=='sheet'&&state!=='feedback',animations:'disabled',caret:'hide'})
      if(state==='failed'||state==='feedback')return
      const difference=await compare(page,key,image,results)
      if(difference)differences.push(difference)
    }
    async function geometry(){
      const failures=await page.evaluate(()=>{
        const problems=[]
        const targets=[]
        if(document.documentElement.scrollWidth>innerWidth) problems.push('page overflow')
        for(const el of document.querySelectorAll('button,select,a[href]')){
          if(!el.offsetWidth||el.closest('[inert],[aria-hidden="true"]')) continue
          const r=(el.closest('label')||el).getBoundingClientRect()
          const label=el.getAttribute('aria-label')||el.textContent.trim()
          for(const other of targets){
            const dx=Math.min(r.right,other.r.right)-Math.max(r.left,other.r.left)
            const dy=Math.min(r.bottom,other.r.bottom)-Math.max(r.top,other.r.top)
            if(dx>1&&dy>1)problems.push(label+' overlaps '+other.label)
          }
          targets.push({r,label})
          if(r.left<-.5||r.right>innerWidth+.5||el.scrollWidth>el.clientWidth+1)problems.push(label+' overflow')
          if(innerWidth<768&&(r.height<44||r.width<44))problems.push(label+' '+r.width+'x'+r.height)
        }
        for(const row of document.querySelectorAll('[data-bank-choice]')){
          const box=row.getBoundingClientRect()
          const [choice,rate]=row.children
          if(choice.scrollWidth>choice.clientWidth+1||choice.getBoundingClientRect().right>rate.getBoundingClientRect().left||
            rate.getBoundingClientRect().right>Math.min(box.right,innerWidth)+1)problems.push('choice clipped '+rate.textContent)
        }
        return problems
      })
      assert.deepEqual(failures,[],name+' '+JSON.stringify(failures))
    }
    async function solid(control){
      const metrics=await control.evaluate(el=>{
        const style=getComputedStyle(el)
        const luminance=value=>{
          const [r,g,b]=value.match(/[\d.]+/g).map(Number).map(v=>v/255).map(c=>c<=.04045?c/12.92:((c+.055)/1.055)**2.4)
          return .2126*r+.7152*g+.0722*b
        }
        const pair=[luminance(style.backgroundColor),luminance(style.color)].sort((a,b)=>a-b)
        return {contrast:(pair[1]+.05)/(pair[0]+.05),height:el.offsetHeight}
      })
      assert.ok(metrics.height>=52&&metrics.contrast>=4.5,name+' '+JSON.stringify(metrics))
    }
      async function fonts(){
        await page.addStyleTag({content:'@font-face{font-family:Fixture;src:url(data:font/woff2;base64,'+font+') format("woff2");font-weight:100 900} *{font-family:Fixture,sans-serif!important;transition:none!important;animation:none!important}'})
        await page.evaluate(async()=>{await document.fonts.load('16px Fixture');await document.fonts.ready})
      }
    try{
      if(!process.argv.includes('--notification-only')){
      await page.setContent('<!doctype html><html class="'+(dark?'dark':'')+'"><body><div id="root"></div></body></html>')
      await page.addStyleTag({content:css.css})
      await page.addScriptTag({content:js.outputFiles[0].text})
      const trigger=button('필터·정렬')
      await trigger.waitFor()

      await fonts()
      assert.equal(await page.locator('[data-choice-rate]').count(),5)
      assert.equal(await page.getByText('오늘 수업 · 3주차',{exact:true}).count(),2)
      assert.equal(await page.getByText('등원 13:40',{exact:true}).count(),2)
      assert.ok(await page.locator('[data-lesson-date]').evaluateAll(dates=>dates.length===2&&dates.every(d=>{
        const range=document.createRange()
        range.selectNodeContents(d)
        return range.getClientRects().length===1
      })),name+' date wrapping')
      await capture('base')
      await geometry()
      const explanation=button('해설 보기')
      await explanation.click()
      await button('해설 접기').click()
      await trigger.focus()
      await trigger.press('Enter')
      const dialog=page.getByRole('dialog')
      await dialog.waitFor()
      await solid(button('목록 보기'))
      await capture('sheet')
      await geometry()
      await page.keyboard.press('Escape')
      await dialog.waitFor({state:'detached'})
      await page.waitForFunction(()=>document.activeElement?.textContent==='필터·정렬')
      await button('확인창 테스트').click()
      const confirmation=page.getByRole('alertdialog')
      await confirmation.waitFor()
      assert.ok(await button('취소').evaluate(el=>document.activeElement===el))
      await confirmation.getByRole('button',{name:'확인',exact:true}).click()
      const feedback=page.getByText('확인했어요',{exact:true})
      await feedback.waitFor()
      await capture('feedback')
      assert.ok(await feedback.evaluate(el=>{
        const r=el.getBoundingClientRect()
        return r.left>=0&&r.right<=innerWidth&&r.top>=0&&r.bottom<=innerHeight
      }))
      await page.getByText('아직 등록된 수업 기록이 없어요').waitFor()
      const check=page.getByRole('checkbox',{name:'선택'})
      await check.click()
      assert.equal(await button('학생').getAttribute('aria-pressed'),'true')
      await button(/2주차/).click()
      assert.equal(await button(/2주차/).getAttribute('aria-pressed'),'true')
      assert.equal(await button(/조회 주차 선택/).count(),0)
      await page.getByText('아직 출결 기록이 없어요').waitFor()
      await solid(button(/단어 학습 시작/))
      await button(/단어 학습 시작/).click()
      await solid(button('뜻 확인'))
      await geometry()
      await feedback.waitFor({state:'hidden'})
      await capture('study')
      }
      await page.goto('about:blank#notification')
      await page.setContent('<!doctype html><html class="'+(dark?'dark':'')+'"><body><div id="root"></div></body></html>')
      await page.addStyleTag({content:css.css})
      await page.addScriptTag({content:notification.outputFiles[0].text})
      await page.getByLabel('학생 계정 연결').waitFor()
      await fonts()
      await geometry()
      await capture('notification-overview')
      await button(/발송 결과 확인/).click()
      assert.equal(await page.getByLabel('발송 이력 검색').count(),1)
      assert.equal(await button('실패·확인').getAttribute('aria-pressed'),'true')
      await button('필터 초기화').click()
      await geometry()
      await capture('notification-history')
      await page.getByLabel('발송 이력 검색').fill('이름이')
      assert.equal(await button(/가상 학생 이름이/).count(),1)
      await button('자동 발송').click()
      assert.equal(await page.getByLabel('발송 설정 범위').count(),0)
      assert.equal(await page.getByText('문구 관리',{exact:true}).count(),0)
      await geometry()
      await capture('notification')
      const weekly=button('주간 리포트 조건')
      await weekly.click()
      const panel=page.getByRole('dialog')
      await panel.waitFor()
      assert.equal(await panel.getAttribute('data-side'),width<768?'bottom':'right')
      await button('어머니').click()
      await page.getByRole('button',{name:'수요일',exact:true}).click()
      assert.equal(await page.getByLabel('주간 리포트 발송 시각').inputValue(),'16')
      await geometry()
      await capture('notification-panel')
      await page.keyboard.press('Escape')
      await page.getByRole('alertdialog').waitFor()
      await page.keyboard.press('Escape')
      await page.getByText(/변경 예정 · 어머니/).waitFor()
      await button('변경 취소').click()
      await page.keyboard.press('Escape')
      await panel.waitFor({state:'hidden'})
      await page.waitForFunction(()=>document.activeElement?.getAttribute('aria-label')==='주간 리포트 조건')
      await button('준비 중 1').click()
      assert.equal(await button('등원 안내 조건').count(),0)
      assert.equal(await weekly.count(),1)
      await page.getByRole('button',{name:'전체',exact:true}).click()
      const toggle=page.getByRole('switch',{name:'등원 안내 자동 발송'})
      await toggle.click()
      await page.getByRole('alertdialog').getByText('취소').click()
      assert.equal(await toggle.getAttribute('aria-checked'),'false')
      await toggle.click()
      await page.getByRole('alertdialog').getByText('재개',{exact:true}).click()
      await page.waitForFunction(()=>document.querySelector('[aria-label="등원 안내 자동 발송"]')?.getAttribute('aria-checked')==='true')
      if(!dark&&(width===320||width===1280)){
        await page.evaluate(()=>{window.failSave=true})
        await button('등원 안내 조건').click()
        await button('아버지').click()
        await button('조건 저장').click()
        assert.equal(await button('저장 중…').last().isDisabled(),true)
        await panel.getByRole('alert').waitFor()
        assert.equal(await button('아버지').getAttribute('aria-pressed'),'true')
        assert.equal(await page.evaluate(()=>window.calls),2)
        await page.evaluate(()=>{window.failSave=false})
        await button('조건 저장').click()
        await panel.waitFor({state:'hidden'})
      }
      await button('발송 내역').click()
      assert.equal(await page.getByLabel('발송 이력 검색').inputValue(),'이름이')
      if(process.argv.includes('--notification-only')){assert.deepEqual(errors,[]);console.log(name,'passed');continue}
      await page.goto('about:blank#checklist')
      await page.setContent('<!doctype html><html class="'+(dark?'dark':'')+'"><body><div id="root"></div></body></html>')
      await page.addStyleTag({content:css.css})
      await page.addScriptTag({content:js.outputFiles[0].text})
      await page.getByText('학부모 주간기록').waitFor()
      await fonts()
      const student=page.getByRole('region',{name:'학생 과제'})
      const family=page.getByRole('region',{name:'보호자 과제'})
      for(const name of [/^숙제$/,/숙제 체크하기/]){
        assert.equal(await student.getByRole('link',{name}).getAttribute('href'),'/course/task/homework/3')
      }
      assert.equal(await family.locator('a,form').count(),0)
      assert.equal(await page.getByText('2개 · 제출 전',{exact:true}).count(),2)
      await family.getByText('첫 시험 0 / 5 정답').waitFor()
      await family.getByText('온라인 확인시험 통과 · 5 / 5').waitFor()
      await solid(student.getByRole('link',{name:/숙제 체크하기/}))
      await geometry()
      await capture('checklist')
      await page.goto('about:blank#roles')
      await page.setContent('<!doctype html><html class="'+(dark?'dark':'')+'"><body><div id="root"></div></body></html>')
      await page.addStyleTag({content:css.css})
      await page.addScriptTag({content:js.outputFiles[0].text})
      await button('다음 상태').waitFor()
      await fonts()
      for(const [label,editable] of [['2개 · 제출 전',true],['선생님 확인 중',false],['1개 남음',true],['2개 완료',false]]){
        for(const role of ['강사','학생','보호자']){
          const region=page.getByRole('region',{name:role+' 숙제'})
          await region.getByText(label,{exact:true}).waitFor()
          assert.equal(await region.locator('a,form').count(),Number(role==='학생'&&editable))
        }
        await page.getByText('단어시험 · 결과 입력 전').waitFor()
        await geometry()
        if(label==='1개 남음')await capture('roles')
        await button('다음 상태').click()
      }
      await page.goto('about:blank#journey')
      await page.setContent('<!doctype html><html class="'+(dark?'dark':'')+'"><body><div id="root"></div></body></html>')
      await page.addStyleTag({content:css.css})
      await page.addScriptTag({content:js.outputFiles[0].text})
      const task=page.getByRole('link',{name:/숙제 체크하기/})
      await task.waitFor()
      await fonts()
      assert.equal(await task.locator('a,button').count(),0)
      await task.getByText('숙제',{exact:true}).click()
      await page.locator('output').filter({hasText:'/course/task/homework/3'}).waitFor({state:'attached'})
      await geometry()
      await capture('journey')
      for(const old of [2,1]){
        await page.locator('summary').filter({hasText:'지난 수업'}).click()
        await button(/2주차 .*기록 보기/).click()
        for(const role of ['parent','student']){
          for(const state of ['모의고사 · 미응시','단어시험 · 결과 입력 전'])await page.getByText(state,{exact:true}).waitFor()
          if(role==='parent')await button('역할 변경').click()
        }
        await button(new RegExp('^'+old+'주차')).click()
        await button('홈으로').click()
        const card=page.getByRole('region',{name:'자녀 학습 현황'})
        assert.equal(await card.locator('a,form').count(),0)
        await card.click({position:{x:55,y:48}})
        await page.getByRole('button',{name:/3주차/,pressed:true}).waitFor()
        await button(/수업 출결 출석/).waitFor()
        await page.getByRole('region',{name:'주차별 탐색'}).getByText(/2개 · 제출 전/).waitFor()
        await button('홈으로').click()
      }
      const reads=[]
      await page.route('https://school.test/**',route=>{
        const path=new URL(route.request().url()).pathname
        if(path==='/')return route.fulfill({contentType:'text/html',body:'<!doctype html><html class="'+(dark?'dark':'')+'"><body><div id="root"></div></body></html>'})
        reads.push(path)
        if(path.endsWith('/file-1'))return route.fulfill({contentType:'audio/mpeg',body:'fixture'})
        const post={section:'resource',text:'',date:'2026-12-01',category:'',images:[],link:'',file:null}
        return route.fulfill({json:{posts:[{...post,id:'first',title:'안내',text:'수업 안내'},
          {...post,id:'second',title:'1주차 복습',file:{name:'수업.pdf',type:'pdf'},extraFiles:[{name:'듣기.mp3',type:'mp3'}],
            link:'https://example.org/one',extraLinks:['https://example.org/two']}]}})
      })
      await page.goto('https://school.test/#policy')
      await page.addStyleTag({content:css.css})
      await page.addScriptTag({content:js.outputFiles[0].text})
      await page.getByText('남은 시험 0건',{exact:true}).waitFor()
      await page.getByText('오답 복습 · 8문제',{exact:true}).waitFor()
      assert.equal(await page.getByRole('link',{name:/남은 오답 8문제/}).getAttribute('href'),'/course/task/omr/mock')
      for(const base of ['/api/share/board','/api/share/child/board']){
        await button('1주차 복습').waitFor()
        if(base.includes('child')){
          await page.getByLabel('자료 종류').selectOption({label:'링크'})
          assert.equal(await button(/^안내$/).count(),0)
        }
        await button('1주차 복습').click()
        const detail=width>=768?page.getByRole('article'):page.getByRole('listitem').filter({hasText:'1주차 복습'})
        await detail.getByRole('button',{name:'수업.pdf 내려받기'}).waitFor()
        assert.equal(await detail.getByRole('link',{name:'링크 열기 2'}).getAttribute('href'),'https://example.org/two')
        await fonts()
        await geometry()
        if(base==='/api/share/board')await capture('policy')
        const downloaded=page.waitForEvent('download')
        await detail.getByRole('button',{name:'듣기.mp3 내려받기'}).click()
        assert.equal((await downloaded).suggestedFilename(),'듣기.mp3')
        assert.deepEqual(reads.splice(0),[base,base+'/second/file-1'])
        await button('역할 전환').click()
      }
      await button('미리보기 자료').click()
      await page.getByText('수업.pdf · 미리보기 전용').waitFor()
      await page.getByText(/링크 2개/).waitFor()
      assert.equal(await page.locator('main a,main button[aria-label*="내려받기"]').count(),0)
      assert.deepEqual(reads,[])
      assert.deepEqual(errors,[])
      console.log(name,'passed')
    } catch(error){
      await capture('failed')
      throw error
    } finally { await page.close() }
  }
} finally {await browser.close()}

assert.deepEqual(differences,[],differences.join("\n"))
