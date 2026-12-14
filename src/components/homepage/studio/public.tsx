import { createRoot } from 'react-dom/client'
import { flatten, hydrate, imageBucket, isFile, isAsset, toPublic, type Document, type Images } from './model'
import { Site, type Answer } from './site'

const endpoint = process.env.HOMEPAGE_REST_URL!
const headers = { apikey: process.env.HOMEPAGE_PUBLISHABLE_KEY! }

async function read<T>(query: string): Promise<T | undefined> {
  const response = await fetch(endpoint + query, { headers, credentials: 'omit', cache: 'no-store' })
  if (!response.ok) throw new Error('read failed')
  const rows: T[] = await response.json()
  return rows[0]
}

async function start() {
  const row = await read<{body: Document}>('/homepage_document?kind=eq.public&select=body&limit=1')
  if (!row) {
    document.getElementById('notice')!.textContent = '새 강의 안내를 준비하고 있습니다.'
    return
  }
  const doc = toPublic(hydrate(row.body))
  const images: Images = { syntax: '/syntax.webp', collection: '/collection.webp' }
  const ids = [...new Set(flatten(doc).blocks.map(b => b.image).filter(id => isAsset(id) || isFile(id)))]
  document.title = doc.brand
  const root = createRoot(document.getElementById('home')!)
  let failed = false
  let answers:Answer[]=[]
  let qaError=false
  async function download(file:string,title:string) {
    if(!/^[a-f0-9-]{36}[.](pdf|mp3)$/.test(file)) throw new Error()
    const response=await fetch(new URL('/storage/v1/object/authenticated/homepage-files/'+file,endpoint),{headers,credentials:'omit'})
    if(!response.ok)throw new Error()
    const a=document.createElement('a')
    a.href=URL.createObjectURL(await response.blob())
    a.download=title||file
    a.click()
    setTimeout(()=>URL.revokeObjectURL(a.href),30000)
  }
  const draw = () => root.render(<Site doc={doc} images={{...images}} failed={failed} answers={answers} download={download} qaError={qaError} />)
  void fetch(endpoint+'/rpc/homepage_answers',{headers,credentials:'omit',cache:'no-store'})
    .then(async r=>{if(!r.ok)throw new Error();answers=await r.json()})
    .catch(()=>{qaError=true}).finally(draw)
  draw()
  await Promise.all(ids.map(async id => {
    try {
      if (isFile(id)) {
        const url = new URL('/storage/v1/object/authenticated/' + imageBucket + '/' + id, endpoint)
        const response = await fetch(url, { headers, credentials: 'omit' })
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
