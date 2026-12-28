'use client'

import { ConceptTagManager } from '@/components/concept-tags/concept-tag-manager'

export default function ConceptTagsPage() {
  return <div className="max-w-4xl space-y-5 break-keep">
    <header className="flex flex-wrap items-center justify-between gap-3">
      <h1 className="text-page font-bold">문제 유형</h1>
    </header>
    <ConceptTagManager/>
  </div>
}
