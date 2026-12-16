'use client'

import { useState } from 'react'
import { ConceptTagManager } from '@/components/concept-tags/concept-tag-manager'
import { ConceptTagManager as SchoolManager } from '@/components/concept-tags/school-manager'
import { Button } from '@/components/ui/button'

export default function ConceptTagsPage() {
  const [csat,setCsat]=useState(true)
  return <div className="max-w-4xl space-y-5 break-keep">
    <header className="flex flex-wrap items-center justify-between gap-3">
      <h1 className="text-2xl font-bold">문제 유형</h1>
      <div className="flex gap-2">{[false,true].map(mode=><Button key={String(mode)}
        variant={csat===mode?'default':'outline'} aria-pressed={csat===mode}
        onClick={()=>setCsat(mode)}>{mode?'수능반':'내신반'}</Button>)}</div>
    </header>
    {csat ? <ConceptTagManager/> : <SchoolManager/>}
  </div>
}
