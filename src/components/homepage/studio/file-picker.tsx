import { useId, useRef, type ReactNode } from 'react'
import { FileText, ImagePlus, Paperclip, X } from 'lucide-react'
import s from './file-picker.module.css'

type Props = { onPick: (file: File) => void } & (
  | { kind: 'image'; hasImage: boolean; children?: ReactNode }
  | { kind: 'attachment'; pending?: File; savedName?: string; onRemove: () => void }
)

export function FilePicker(props: Props) {
  const input = useRef<HTMLInputElement>(null)
  const button = useRef<HTMLButtonElement>(null)
  const hint = useId()
  const image = props.kind === 'image'
  const name = image ? '' : props.pending?.name ?? props.savedName
  const replace = image ? props.hasImage : !!name
  const formats = image ? 'JPG, PNG, WebP (최대 15MB)' : 'PDF, MP3 (최대 10MB)'
  const Icon = image ? ImagePlus : Paperclip

  return <>
    <div className={s.row}>
      <input type="file" hidden ref={input}
        accept={image ? 'image/png,image/jpeg,image/webp' : '.pdf,.mp3'}
        aria-label={`${image ? '이미지' : '첨부파일'} · ${formats}`}
        onChange={event => {
          const file = event.currentTarget.files?.[0]
          // Keep the selected file in the editor so a failed upload can be retried.
          event.currentTarget.value = ''
          if (file) props.onPick(file)
        }} />
      <button type="button" ref={button} aria-describedby={hint} onClick={() => input.current?.click()}>
        <Icon size={17} aria-hidden />{image ? '이미지' : '파일'} {replace ? '교체' : '첨부'}
      </button>
      {image && props.children}
      <small id={hint}>{formats}</small>
    </div>
    {name && !image && <div className={s.file}>
      <FileText size={17} aria-hidden />
      <span dir="auto">{name}</span>
      <button type="button" aria-label={`${name} ${props.pending ? '첨부 취소' : '제거'}`}
        title={props.pending ? '첨부 취소' : '파일 제거'}
        onClick={() => {
          props.onRemove()
          button.current?.focus()
        }}>
        <X size={17} aria-hidden />
      </button>
    </div>}
  </>
}
