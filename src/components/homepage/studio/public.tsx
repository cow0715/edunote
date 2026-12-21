import { createRoot } from 'react-dom/client'
import { flatten, hydrate, imageBucket, isFile, isAsset, toPublic, type Document, type Images } from './model'
import { readAskStatus } from './ask-status'
import { onSiteReturn } from './public-refresh'
import { Site, type Answer, type AskStatus } from './site'

const endpoint = process.env.HOMEPAGE_REST_URL!
const headers = { apikey: process.env.HOMEPAGE_PUBLISHABLE_KEY! }
// The same object can move from public to class-only without its path changing.
const publicRead = { headers, credentials: 'omit', cache: 'no-store' } as const

async function read<T>(query: string): Promise<T | undefined> {
  const response = await fetch(endpoint + query, publicRead)
  if (!response.ok) throw new Error('read failed')
  const rows: T[] = await response.json()
  return rows[0]
}

async function start() {
  const query = '/homepage_document?kind=eq.public&limit=1&select='
  const row = await read<{body: Document; revision: string}>(query + 'body,revision')
  // A notice can be withdrawn while this page is in the browser's back/forward cache.
  // Only re-fetch the full document and its images if its published revision changed.
  function checkRevision() {
    void read<{revision: string}>(query + 'revision').then(current => {
      if (current?.revision !== row?.revision) location.reload()
    }, () => { /* Keep the last public page during a network outage. */ })
  }
  if (!row?.body.blocks.length) {
    onSiteReturn(checkRevision)
    document.getElementById('notice')!.textContent = '새 강의 안내를 준비하고 있습니다.'
    return
  }
  const doc = toPublic(hydrate(row.body))
  const images: Images = { syntax: '/syntax.webp', collection: '/collection.webp' }
  const ids = [...new Set(flatten(doc).blocks.map(b => b.image).filter(id => isAsset(id) || isFile(id)))]
  document.title = doc.brand + ' | 수능 영어 강의 안내'
  const root = createRoot(document.getElementById('homepage-root')!)
  let failed = false
  let answers:Answer[]=[]
  let askStatus: AskStatus = 'offline'
  let qaError=false
  let loading=true
  async function download(file:string,title:string) {
    if(!/^[a-f0-9-]{36}[.](pdf|mp3)$/.test(file)) throw new Error()
    const response=await fetch(new URL('/storage/v1/object/authenticated/homepage-files/'+file,endpoint),publicRead)
    if(!response.ok)throw new Error()
    const a=document.createElement('a')
    a.href=URL.createObjectURL(await response.blob())
    a.download=title||file
    a.click()
    setTimeout(()=>URL.revokeObjectURL(a.href),30000)
  }
  const draw = () => root.render(<Site doc={doc} images={{...images}} failed={failed} answers={answers} download={download} qaError={qaError} loading={loading} askStatus={askStatus} />)
  // On returning from a withdrawal, never restore an old public answer from the page cache.
  let request:AbortController | undefined
  async function refreshAnswers(){
    request?.abort()
    const controller=new AbortController()
    request=controller
    answers=[]
    // The previous tab state may predate a pause in new questions.
    askStatus='offline'
    loading=true
    qaError=false
    draw()
    // Public answers and media must remain available even if the app is offline.
    void readAskStatus(process.env.HOMEPAGE_ASK_STATUS_URL!).then(status => {
      if (!controller.signal.aborted && status !== askStatus) {
        askStatus = status
        draw()
      }
    })
    try {
      const response=await fetch(endpoint+'/rpc/homepage_answers',{
        ...publicRead, signal:controller.signal,
      })
      if(!response.ok)throw new Error()
      const current=await response.json()
      if(!Array.isArray(current))throw new Error()
      if (!controller.signal.aborted) answers=current
    } catch {
      if (!controller.signal.aborted) qaError=true
    } finally {
      if (!controller.signal.aborted) {loading=false;draw()}
    }
  }
  onSiteReturn(() => {
    checkRevision()
    void refreshAnswers()
  })
  void refreshAnswers()
  await Promise.all(ids.map(async id => {
    try {
      if (isFile(id)) {
        const url = new URL('/storage/v1/object/authenticated/' + imageBucket + '/' + id, endpoint)
        const response = await fetch(url, publicRead)
        if (!response.ok) throw new Error('image unavailable')
        const blob = await response.blob()
        if (blob.type !== 'image/webp') throw new Error('invalid image')
        images[id] = URL.createObjectURL(blob)
      } else {
        const item = await read<{data:string}>('/homepage_media?id=eq.' + id + '&select=data')
        if (item?.data.startsWith('data:image/webp;base64,')) images[id] = item.data
        else failed = true
      }
    } catch { failed = true }
    draw()
  }))
}
start().catch(() => {
  document.getElementById('notice')!.textContent = '강의 안내를 불러오지 못했습니다. 잠시 후 새로고침해 주세요.'
})
