'use client'
import { ActionControl } from '@/components/ui/interaction'

import Image from 'next/image'
import { useCallback, useEffect, useState } from 'react'
import { ExamQuestion } from '@/lib/types'

type SourceImagePreviewProps = {
  question: Pick<ExamQuestion, 'source_image_path' | 'needs_source_image' | 'source_page'>
  sourceQuestionId?: string
  compact?: boolean
  signedUrlEndpoint?: string
}

export function SourceImagePreview({
  question,
  sourceQuestionId,
  compact = false,
  signedUrlEndpoint = '/api/answer-sheet-url',
}: SourceImagePreviewProps) {
  const [url, setUrl] = useState<string | null>(null)
  const [isOpen, setIsOpen] = useState(true)
  const [failed, setFailed] = useState<string | null>(null)

  const path = question.source_image_path
  const fetchSignedUrl = useCallback(async () => {
    if (!path && !sourceQuestionId) return null
    const separator = signedUrlEndpoint.includes('?') ? '&' : '?'
    const query = path ? `path=${encodeURIComponent(path)}` : `questionId=${encodeURIComponent(sourceQuestionId!)}`
    const response = await fetch(`${signedUrlEndpoint}${separator}${query}`)
    if (!response.ok) {
      const failure=await response.json().catch(()=>null)
      throw new Error(failure?.code === 'SOURCE_DOCUMENT_MISMATCH' ? failure.error : '원본 이미지를 불러오지 못했습니다.')
    }
    const data = await response.json()
    return typeof data.url === 'string' ? data.url : null
  }, [path, signedUrlEndpoint, sourceQuestionId])

  // 대상 이미지가 바뀌면 이전 결과를 즉시 지운다.
  // effect 안에서 setState 하면 렌더가 한 번 더 돌아 이전 이미지가 잠깐 남는다 —
  // 렌더 중 조정(React 공식 패턴)이 더 정확하고 빠르다.
  const requestKey = `${question.source_image_path ?? ''}|${sourceQuestionId ?? ''}|${signedUrlEndpoint}`
  const [loadedKey, setLoadedKey] = useState(requestKey)
  if (loadedKey !== requestKey) {
    setLoadedKey(requestKey)
    setUrl(null)
    setFailed(null)
  }

  useEffect(() => {
    let active = true

    fetchSignedUrl()
      .then((nextUrl) => {
        if (active) setUrl(nextUrl)
      })
      .catch((error: unknown) => {
        if (active) setFailed(error instanceof Error && error.message.startsWith('저장된 원본 PDF') ? error.message : '원본 이미지를 불러오지 못했습니다.')
      })

    return () => {
      active = false
    }
  }, [fetchSignedUrl])

  async function openFreshSignedUrl() {
    try {
      const nextUrl = await fetchSignedUrl()
      if (!nextUrl) return
      setUrl(nextUrl)
      window.open(nextUrl, '_blank', 'noopener,noreferrer')
    } catch {
      setFailed('원본 이미지를 불러오지 못했습니다.')
    }
  }

  if (!question.source_image_path && !sourceQuestionId) {
    if (!question.needs_source_image) return null
    return (
      <div className="rounded-2xl bg-muted px-3 py-2 text-xs text-muted-foreground dark:bg-muted dark:text-muted-foreground">
        원본 이미지가 필요한 문항으로 표시됐지만 저장된 이미지가 없습니다. 시험지를 다시 가져오면 원본 페이지가 저장됩니다.
      </div>
    )
  }

  return (
    <div className="overflow-hidden rounded-2xl bg-slate-50/90 dark:bg-slate-950/40">
      <div className="flex items-center justify-between gap-3 px-3 py-2">
        <span className="text-xs font-medium text-slate-500 dark:text-slate-300">
          원본 페이지{question.source_page ? ` ${question.source_page}` : ''}
        </span>
        <ActionControl treatment="surface"
          type="button"
          onClick={() => setIsOpen((prev) => !prev)}
          className="rounded-full bg-white px-2.5 py-1 text-xs font-medium text-slate-600 shadow-none transition-colors hover:bg-slate-100 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
        >
          {isOpen ? '접기' : '보기'}
        </ActionControl>
      </div>
      {isOpen ? (
        <div className="px-3 pb-3">
          {url ? (
            <ActionControl type="button" onClick={openFreshSignedUrl} className="block w-full">
              <Image
                src={url}
                unoptimized
                loading="eager"
                width={0}
                height={0}
                alt="문항 원본 페이지"
                className={[
                  'h-auto w-full rounded-xl bg-white object-contain shadow-none dark:bg-slate-900',
                  compact ? '' : 'max-h-[560px]',
                ].join(' ')}
              />
            </ActionControl>
          ) : (
            <div className="rounded-xl bg-white px-3 py-4 text-xs text-slate-400 shadow-none dark:bg-slate-900 dark:text-slate-500">
              {failed ?? '원본 이미지를 불러오는 중입니다.'}
            </div>
          )}
        </div>
      ) : null}
    </div>
  )
}
