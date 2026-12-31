import {build} from 'esbuild'
import {resolve} from 'node:path'
import assert from 'node:assert/strict'

export async function checkInvites(browser,css){
  const bundle=await build({
    entryPoints:['tests/browser/invite.jsx'],bundle:true,write:false,jsx:'automatic',
    define:{'process.env.NODE_ENV':'"production"','process.env':'{ "NODE_ENV": "production" }'},alias:{'@':resolve('src')},
    plugins:[{name:'fake-delivery',setup(api){
      api.onResolve({filter:/^\.\/(signup-alimtalk-actions|notice-actions)$/},a=>({namespace:'fixture',path:a.path}))
      api.onLoad({filter:/.*/,namespace:'fixture'},()=>({contents:`
        const sent=[]
        export const videoExamples=async()=>[],testSignupText=()=>false,studentAccounts=()=>({})
        export const signupHistory=async()=>Object.fromEntries(sent.map(id=>[id+':student',{blocked:true,label:'결과 대기',requestedAt:'2026-12-30'}]))
        export const courseSignupReadiness=async(_,id)=>({ready:true,proof:'test'+id,recipient:id,masked:id,invitation:{student:'테스트 안내'}})
        export async function confirmedSignup(_,id,roles,proof){
          if(sent.includes(id)||roles[0]!=='student'||proof!=='test'+id)throw Error('unexpected recipient')
          sent.push(id)
          return {note:'모의 접수 '+id}
        }
      `}))
    }}]
  })
  for(const width of [320,1280]){
    const page=await browser.newPage({viewport:{width,height:812},locale:'ko-KR'})
    try{
      await page.route('**/*',route=>route.abort())
      await page.setContent('<!doctype html><div id="root"></div>')
      await page.addStyleTag({content:css})
      await page.addScriptTag({content:bundle.outputFiles[0].text})
      const button=name=>page.getByRole('button',{name,exact:true})
      await button('3건 알림톡 보내기').click({timeout:8000})
      await button('다시 선택').click({timeout:4000})
      assert.equal(await page.getByText(/모의 접수/).count(),0)
      await button('3건 알림톡 보내기').click()
      await button('확인 후 발송').click()
      await page.getByText(/모의 접수 0001.*모의 접수 0002.*모의 접수 0003/).waitFor({timeout:4000})
      await button('확인 후 발송').waitFor({state:'hidden'})
      assert.equal(await page.getByRole('button',{name:/건 알림톡 보내기/}).count(),0)
      assert.equal(await page.getByRole('dialog').evaluate(el=>el.scrollWidth>el.clientWidth+1),false)
      console.log('가입 안내',width,'passed')
    }catch(e){console.error(await page.locator('body').innerText());throw e}finally{await page.close()}
  }
}
