'use client'

import {useEffect} from 'react'

export function StudentTouch(){
  useEffect(()=>{
    if(!location.hostname.startsWith('student.')&&!/^edunote-[a-z0-9-]+-student\.vercel\.app$/.test(location.hostname))return
    document.body.dataset.studentTouch=''
    return ()=>{delete document.body.dataset.studentTouch}
  },[])
  return null
}
