import {createRoot} from 'react-dom/client'
import {useState,useEffect} from 'react'
import {NoticeControls} from '@/components/course/notice-controls'
import {NoticeNav} from '@/components/course/notice-nav'
import {NoticeFeed} from '@/components/course/notice-feed'
import {channelKeys} from '@/lib/notice-dashboard'
import {policy} from '@/lib/notification-policy'

const dispatch=Object.fromEntries(channelKeys.map(k=>[k,{paused:k==='attendance',unavailable:k==='weekly'?'검수 필요':undefined}]))
const history=[
  ['가상 학생 이름이 아주 긴 경우','invite','delivered','어머니 · 가입 안내','미가입'],
  ['가상 학생','sms','sent','클리닉 · 학생'],
  ['가상 학생','answer','failed','질문 답변'],
  ['가상 학생','vocab','accepted','단어 재시험'],
].map(([name,kind,status,detail,account],i)=>({id:String(i),name,kind,status,detail,account,classId:'a',date:'2026-12-24T03:00:00Z'}))
const classes=[{id:'a',name:'겨울방학 심화 학습 과정'}]
Date.now=()=>Date.parse('2026-12-25T00:00:00Z')
function Demo(){
  const [tab,setTab]=useState(2)
  const [rules,setRules]=useState({weekly:policy('weekly',{paused:true,hour:16,audience:'both'})})
  useEffect(()=>{
    window.recordRule=(key,value)=>setRules(prev=>({...prev,[key]:value}))
    return ()=>{delete window.recordRule}
  },[])
  return <main className="mx-auto grid min-w-0 max-w-6xl gap-4 bg-background p-3 text-foreground">
    <NoticeNav tab={tab} navigate={setTab}/>
    <div hidden={tab===3}><NoticeFeed full={tab===4} setFull={v=>setTab(v?4:2)} history={history} classes={classes} classId="all"/></div>
    {tab===3&&<NoticeControls dispatch={dispatch} connected fallback={false} rules={rules} navigate={setTab}/>}
  </main>
}
createRoot(document.getElementById('root')).render(<Demo/>)
