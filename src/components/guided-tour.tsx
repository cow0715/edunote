'use client'

import {lazy, Suspense} from 'react'
import type {Step} from 'react-joyride'

const Joyride = lazy(async () => ({default:(await import('react-joyride')).Joyride}))
export function GuidedTour({steps,onEnd,fixed=false}:{steps:Step[];onEnd:(status:string)=>void;fixed?:boolean}){
  return <Suspense fallback={null}>
      <Joyride continuous run steps={steps}
        locale={{back:'이전',skip:'건너뛰기',next:'다음',nextWithProgress:'다음 {current}/{total}',last:'완료',close:'닫기'}}
        options={{skipBeacon:true,skipScroll:fixed,blockTargetInteraction:true,showProgress:true,
          buttons:['skip','back','primary'],closeButtonAction:'skip',overlayClickAction:false,
          backgroundColor:'var(--share-card)',arrowColor:'var(--share-card)',textColor:'var(--share-ink)',
          primaryColor:'var(--share-blue-solid)',width:'min(340px, 92vw)',spotlightRadius:14,zIndex:1200}}
        styles={{tooltip:{borderRadius:20,padding:16},buttonPrimary:{minHeight:44,borderRadius:12,color:'var(--share-on-solid)'},
          buttonSkip:{minHeight:44,color:'var(--share-muted)'},buttonBack:{minHeight:44}}}
        onEvent={({type,status})=>{
          if(type==='tour:end')onEnd(status)
        }}/>
    </Suspense>
}
