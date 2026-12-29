import {Textarea as FieldTextarea} from '@/components/ui/textarea'
import { useLayoutEffect, useRef, type ComponentPropsWithoutRef } from 'react'
import s from './auto-textarea.module.css'

// Older webviews need explicit measurement. CSS still controls both height limits.
function fit(field: HTMLTextAreaElement) {
  field.style.overflowY = 'hidden'
  field.style.height = '0px'
  field.style.height = field.scrollHeight + field.offsetHeight - field.clientHeight + 'px'
  field.style.overflowY = ''
}

export function AutoTextarea({ value, className, ...props }: ComponentPropsWithoutRef<'textarea'>) {
  const ref = useRef<HTMLTextAreaElement>(null)
  const controlled = value !== undefined

  useLayoutEffect(() => {
    const field = ref.current
    if (!field || globalThis.CSS?.supports?.('field-sizing', 'content')) return

    const measure = () => fit(field)
    // Answers can start hidden inside a collapsed question and reopen at a new width.
    let width = field.clientWidth
    const observer = typeof ResizeObserver !== 'undefined' && new ResizeObserver(() => {
      if (field.clientWidth === width) return
      width = field.clientWidth
      measure()
    })
    if (observer) observer.observe(field)
    else window.addEventListener('resize', measure)

    const form = field.form
    const reset = () => queueMicrotask(measure)
    if (!controlled) {
      field.addEventListener('input', measure)
      form?.addEventListener('reset', reset)
    }
    return () => {
      if (observer) observer.disconnect()
      else window.removeEventListener('resize', measure)
      field.removeEventListener('input', measure)
      form?.removeEventListener('reset', reset)
    }
  }, [controlled])

  useLayoutEffect(() => {
    if (ref.current && !globalThis.CSS?.supports?.('field-sizing', 'content')) fit(ref.current)
  }, [value])

  return <FieldTextarea {...props} ref={ref} value={value} className={className ? s.field + ' ' + className : s.field} />
}
