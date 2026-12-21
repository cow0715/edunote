'use client'

import type { ReactNode } from 'react'
import { toast } from 'sonner'
import { ShareReport } from '@/app/share/[token]/share-client'
import { getShareDesignSample } from '@/components/dev/share-design-samples'

export function Preview({audience,children}:{audience:'parent'|'student';children:ReactNode}){
  const data=getShareDesignSample('september')
  const hint=()=>toast('홈 미리보기에서는 이동하지 않아요.')
  const metrics=data.weeks.map((w,i)=>({weekId:w.id,
    mock:{correct:[38,42,40,46][i]??46,total:50,classRate:null},
    vocab:{correct:[42,45,44,47][i]??47,total:50,classRate:null},
    homework:{correct:5,total:5,classRate:null}}))
  return <ShareReport data={data} audience={audience} token="design-sample" selectedPeriodId="september"
    activeTab="home" onTabChange={hint} onSelectPeriod={hint} onResources={hint} onStartRetake={hint}
    courseExam={{weekIds:data.weeks.map(w=>w.id),wrong:0}}
    coursePanels={{home:<div onClick={event=>{if((event.target as HTMLElement).closest('button'))hint()}}>{children}</div>}}
    portalHome={{metrics,readerKey:'',allowAuto:false,secondary:null,footer:null}}/>
}
