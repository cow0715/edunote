import {useId} from 'react'

/** Decorative notebook or report. The surrounding heading carries the status. */
export function LearningSymbol({family=false,done=false}:{family?:boolean;done?:boolean}){
  const id=useId()
  return <svg viewBox="0 0 100 100" className="w-[82px] shrink-0 min-[390px]:w-[96px]" aria-hidden="true">
    <defs>
      <linearGradient id={id+'cover'} x2=".85" y2="1">
        <stop stopColor="#72bbff"/><stop offset="1" stopColor="#1760ed"/>
      </linearGradient>
      <linearGradient id={id+'badge'} x2=".6" y2="1">
        <stop stopColor={done?'#52dfba':'#ffda75'}/><stop offset="1" stopColor={done?'#00b28c':'#ff9828'}/>
      </linearGradient>
    </defs>
    <ellipse cx="51" cy="88" rx="33" ry="5" fill="#4285dc" opacity=".11"/>
    <g transform="rotate(-12 49 47)">
      <rect x="20" y="16" width="58" height="66" rx="10" fill="#185fd6"/>
      <rect x="24" y="11" width="56" height="66" rx="9" fill="#cce3ff"/>
      <rect x="26" y="9" width="56" height="65" rx="9" fill="#edf7ff"/>
      <rect x="16" y="13" width="58" height="66" rx="10" fill={'url(#'+id+'cover)'}/>
      {family?<g stroke="#fff" strokeWidth="7" strokeLinecap="round"><path d="M31 59V49M44 59V38M57 59V27"/></g>
        :<><path d="M26 15v61" stroke="#fff" opacity=".28" strokeWidth="3"/>
          <path d="M37 30h24M37 40h15" stroke="#fff" strokeWidth="5" strokeLinecap="round"/></>}
    </g>
    <circle cx="73" cy="69" r="19" fill="#123fa4" opacity=".18"/>
    <circle cx="74" cy="66" r="19" fill={'url(#'+id+'badge)'}/>
    <path d={done?'m65 66 6 6 12-13':'M74 56v11l7 4'} fill="none" stroke="#fff" strokeWidth="4.5" strokeLinecap="round" strokeLinejoin="round"/>
  </svg>
}
