import { publicItems } from '../studio/catalog'
import { hydrate, imageBucket, isAsset, isFile, toPublic, type Document } from '../studio/model'
import type { Answer } from '../studio/site'
import type { LockedTitle, WebsiteBoard } from './season-board'
import type { BoardKind } from './routes'

const endpoint = process.env.HOMEPAGE_REST_URL!
const options = { headers: { apikey: process.env.HOMEPAGE_PUBLISHABLE_KEY! },
  credentials: 'omit', cache: 'no-store' } as const

async function read<T>(path:string):Promise<T> {
  const response=await fetch(endpoint+path,options)
  if(!response.ok)throw new Error('Board request failed')
  return response.json()
}

async function download(key:string,name:string) {
  if(!/^[a-f0-9-]{36}[.](pdf|mp3)$/.test(key))throw new Error('Unsupported attachment')
  const response=await fetch(new URL('/storage/v1/object/authenticated/homepage-files/'+key,endpoint),options)
  if(!response.ok)throw new Error('Attachment unavailable')
  const url=URL.createObjectURL(await response.blob())
  const link=document.createElement('a')
  link.href=url
  link.download=name
  link.click()
  setTimeout(()=>URL.revokeObjectURL(url),30000)
}

export async function loadWebsiteBoard(kind:BoardKind):Promise<WebsiteBoard> {
  const data:WebsiteBoard={items:[],answers:[],download}
  if(kind==='questions'){
    try {
      const answers=await read<Answer[]>('/rpc/homepage_answers')
      if(Array.isArray(answers))data.answers=answers
      else data.error=true
    }catch{data.error=true}
    return data
  }
  const titles=read<LockedTitle[]>('/rpc/homepage_locked_titles')
    .then(rows=>{data.locked=rows.filter(row=>row.board===kind&&typeof row.title==='string'&&typeof row.family==='boolean')})
    .catch(()=>{data.error=true})
  try {
    const [row]=await read<{body:Document}[]>('/homepage_document?kind=eq.public&limit=1&select=body')
    if(row?.body?.blocks?.length)data.items=publicItems(toPublic(hydrate(row.body))).filter(item=>item.section===(kind==='notices'?'notice':'resource'))
  }catch{
    data.error=true
  }
  await titles
  return data
}

export async function loadBoardImage(key?: string) {
  if (key && isFile(key)) {
    const response = await fetch(new URL('/storage/v1/object/authenticated/' + imageBucket + '/' + key, endpoint), options)
    if (!response.ok) return
    const blob = await response.blob()
    if (blob.type === 'image/webp') return URL.createObjectURL(blob)
  } else if (key && isAsset(key)) {
    const [item] = await read<{data:string}[]>('/homepage_media?id=eq.' + key + '&select=data')
    if (item?.data.startsWith('data:image/webp;base64,')) return item.data
  }
}
