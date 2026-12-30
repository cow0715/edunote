import { chromium } from 'playwright-core'
import { build } from 'esbuild'
import tailwind from '@tailwindcss/postcss'
import postcss from 'postcss'
import { mkdir, readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import assert from 'node:assert/strict'

const results='tests/browser/results'
await mkdir(results,{recursive:true})
const style=resolve('src/app/globals.css')
const css=await postcss([tailwind()]).process(await readFile(style,'utf8'),{from:style})
const js=await build({
  entryPoints:['tests/browser/surfaces.jsx'], bundle:true, write:false, jsx:'automatic',
  define:{'process.env':'{ "NODE_ENV": "production" }'},alias:{'@':resolve('src')},
})
const browser=await chromium.launch({channel:process.env.DESIGN_BROWSER||'chrome'})
try {
  for(const width of [320,375,430,1280]) for(const dark of [false,true]){
    const name=width+'-'+(dark?'dark':'light')
    const page=await browser.newPage({viewport:{width,height:812},reducedMotion:'reduce',hasTouch:width<768})
    const errors=[]
    page.on('pageerror',e=>{errors.push(e.message); console.error(e.message)})
    page.setDefaultTimeout(10000)
    await page.route('**/*',route=>route.abort())
    const button=name=>page.getByRole('button',{name})
    const capture=state=>page.screenshot({path:results+'/'+name+'-'+state+'.png',fullPage:state!=='sheet'&&state!=='feedback',animations:'disabled'})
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
    try{
      await page.setContent('<!doctype html><html class="'+(dark?'dark':'')+'"><body><div id="root"></div></body></html>')
      await page.addStyleTag({content:css.css})
      await page.addScriptTag({content:js.outputFiles[0].text})
      const trigger=button('필터·정렬')
      await trigger.waitFor()
      await capture('base')
      await geometry()
      const explanation=button('해설 보기')
      await explanation.click()
      await button('해설 접기').click()
      await trigger.focus()
      await trigger.press('Enter')
      const dialog=page.getByRole('dialog')
      await dialog.waitFor()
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
      await capture('study')
      assert.deepEqual(errors,[])
      console.log(name,'passed')
    } catch(error){
      await capture('failed')
      throw error
    } finally { await page.close() }
  }
} finally {await browser.close()}
