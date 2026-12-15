'use client'

import '../../../public/homepage-view/site.css'
import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { onSiteReturn } from '@/components/homepage/studio/public-refresh'
import { createClient } from '@supabase/supabase-js'
import { Site, type AskStatus, type Answer } from '@/components/homepage/studio/site'
import { loadImages, type Document, type Images } from '@/components/homepage/studio/model'
import syntax from '@/components/homepage/syntax.webp'
import collection from '@/components/homepage/collection.webp'

function reader() {
  return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!,process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,{
    auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false},
    // Re-check anonymous access when an image or attachment is requested again.
    global:{fetch:(input,init)=>fetch(input,{...init,credentials:'omit',cache:'no-store'})},
  })
}

export function TeacherSite({doc, answers, askStatus, qaError=false}: {
  doc:Document; answers:Answer[]; askStatus:AskStatus; qaError?:boolean
}) {
  const router = useRouter()
  // This Next.js view receives its published posts and answers as server props.
  useEffect(() => onSiteReturn(() => router.refresh()), [router])
  const [images,setImages]=useState<Images|null>({})
  useEffect(()=>{
    let active=true
    loadImages(reader(),doc).then(data=>{if(active)setImages(data)}).catch(()=>{if(active)setImages(null)})
    return ()=>{active=false}
  },[doc])

  async function download(file:string,title:string) {
    if(!/^[a-f0-9-]{36}[.](pdf|mp3)$/.test(file)) throw new Error()
    const {data,error}=await reader().storage.from('homepage-files').download(file)
    if(error) throw error
    const a=document.createElement('a')
    a.href=URL.createObjectURL(data)
    a.download=title||file
    a.click()
    setTimeout(()=>URL.revokeObjectURL(a.href),30000)
  }

  return <Site doc={doc} answers={answers} qaError={qaError} askBase="" askStatus={askStatus}
      failed={images===null} download={download}
      images={{syntax:syntax.src,collection:collection.src,...images}} />
}
