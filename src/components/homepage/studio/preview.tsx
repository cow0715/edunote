import { createRoot } from 'react-dom/client'
import { Site, type AskStatus } from './site'
import type { Document, Images } from './model'

const admin = 'https://edunote-psi.vercel.app'
const root = createRoot(document.getElementById('homepage-root')!)
const pending = new Map<number, (ok: boolean) => void>()
let sequence = 0

function download(file: string) {
  const id = ++sequence
  return new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => { pending.delete(id); reject(new Error()) }, 60000)
    pending.set(id, ok => {
      clearTimeout(timer)
      pending.delete(id)
      if (ok) resolve()
      else reject(new Error())
    })
    window.parent.postMessage({ type: 'preview-download', id, file }, admin)
  })
}

window.addEventListener('message', e => {
  if (window.parent === window || e.source !== window.parent || e.origin !== admin) return
  if (e.data?.type === 'preview-result') pending.get(e.data.id)?.(e.data.ok)
  if (e.data?.type !== 'preview-document') return
  const { doc, images, askStatus }: { doc: Document; images: Images; askStatus: AskStatus } = e.data
  root.render(<Site doc={doc} images={{ portrait:'/portrait.webp', lesson:'/lesson.webp', 'book-syntax':'/collection.webp',
    'book-reading':'/collection.webp', 'book-final':'/collection.webp', syntax:'/syntax.webp', collection:'/collection.webp', ...images }} failed={false} askStatus={askStatus} download={download}/>)
  window.parent.postMessage({ type: 'preview-loaded' }, admin)
})

document.addEventListener('click', e => {
  const a = e.target instanceof Element && e.target.closest('a')
  if (a && !a.getAttribute('href')?.startsWith('#')) {
    a.target = '_blank'
    a.rel = 'noopener noreferrer'
  }
})
