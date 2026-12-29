import { ActionControl } from '@/components/ui/interaction'
import { useId, useRef, type ReactNode } from 'react'
import { FileText, ImagePlus, Paperclip, X } from 'lucide-react'
import s from './file-picker.module.css'

import type { Attachment } from './post-media'

type Props =
  | { kind: 'image'; hasImage: boolean; children?: ReactNode; onPick: (file: File) => void }
  | { kind: 'attachment'; pending: File[]; saved: Attachment[]; onPick: (files: File[]) => void; onRemove: (index: number, pending: boolean) => void }

export function FilePicker(props: Props) {
  const input = useRef<HTMLInputElement>(null)
  const button = useRef<HTMLButtonElement>(null)
  const hint = useId()
  const image = props.kind === 'image'
  const rows = image ? [] : [
    ...props.saved.map(({filename}, index) => ({ name: filename || '첨부파일', index, pending: false })),
    ...props.pending.map(({name}, index) => ({ name, index, pending: true })),
  ]
  const replace = image && props.hasImage
  const formats = image ? 'JPG, PNG, WebP (최대 15MB)' : 'PDF, MP3 (여러 개 선택 가능 · 개당 최대 10MB)'
  const Icon = image ? ImagePlus : Paperclip

  return <>
    <div className={s.row}>
      <input type="file" multiple={!image} hidden ref={input}
        accept={image ? 'image/png,image/jpeg,image/webp' : '.pdf,.mp3'}
        aria-label={`${image ? '이미지' : '첨부파일'} · ${formats}`}
        onChange={event => {
          const files = Array.from(event.currentTarget.files ?? [])
          // Keep the selected file in the editor so a failed upload can be retried.
          event.currentTarget.value = ''
          if (files.length) { if (image) props.onPick(files[0]); else props.onPick(files) }
        }} />
      <ActionControl type="button" ref={button} aria-describedby={hint} onClick={() => input.current?.click()}>
        <Icon size={17} aria-hidden />{image ? '이미지' : '파일'} {replace ? '교체' : '첨부'}
      </ActionControl>
      {image && props.children}
      <small id={hint}>{formats}</small>
    </div>
    {!image && rows.map(({name,index,pending}, i) => <div key={i} className={s.file}>
      <FileText size={17} aria-hidden />
      <span dir="auto">{name}</span>
      <ActionControl type="button" aria-label={`${name} ${pending ? '첨부 취소' : '제거'}`}
        title={pending ? '첨부 취소' : '파일 제거'}
        onClick={() => {
          props.onRemove(index, pending)
          button.current?.focus()
        }}>
        <X size={17} aria-hidden />
      </ActionControl>
    </div>)}
  </>
}
