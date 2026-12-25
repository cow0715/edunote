'use client'
import {useEffect} from 'react'

const key='edunote:board-destination'
const pattern=/^#board=([a-zA-Z0-9_-]{1,160})$/

// Keep only a public post identifier across the Kakao login round trip.
export function BoardDestination(){
  useEffect(()=>{
    function capture(){
      const id=pattern.exec(location.hash)?.[1]
      if(!id)return
      try{sessionStorage.setItem(key,Date.now()+':'+id)}catch{}
    }
    capture()
    window.addEventListener('hashchange',capture)
    return ()=>window.removeEventListener('hashchange',capture)
  },[])
  return null
}

export function takeDestination(){
  const current=pattern.exec(location.hash)?.[1]
  if(current) history.replaceState(history.state,'',location.pathname+location.search)
  try{
    const saved=sessionStorage.getItem(key)
    sessionStorage.removeItem(key)
    if(!current&&saved){
      const [stamp,id]=saved.split(':')
      if(Date.now()-Number(stamp)<15*60000&&id&&pattern.test('#board='+id))return id
    }
  }catch{}
  return current
}
