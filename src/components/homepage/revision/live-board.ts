import { publicItems } from '../studio/catalog'
import { hydrate, imageBucket, isAsset, isFile, toPublic, type Document } from '../studio/model'
import { readAskStatus } from '../studio/ask-status'
import type { Answer } from '../studio/site'
import type { WebsiteBoard } from './season-board'
import type { BoardKind } from './routes'

const endpoint = process.env.HOMEPAGE_REST_URL!
const askStatusUrl = process.env.HOMEPAGE_ASK_STATUS_URL!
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
  const data:WebsiteBoard={items:[],answers:[],askStatus:'offline',askOrigin:new URL(askStatusUrl).origin,download}
  if(kind==='replay') return data
  if(kind==='questions'){
    const [answers,status]=await Promise.allSettled([read<Answer[]>('/rpc/homepage_answers'),readAskStatus(askStatusUrl)])
    if(answers.status==='fulfilled'&&Array.isArray(answers.value))data.answers=answers.value
    else data.error=true
    if(status.status==='fulfilled')data.askStatus=status.value
    return data
  }
  try {
    const [row]=await read<{body:Document}[]>('/homepage_document?kind=eq.public&limit=1&select=body')
    if(row?.body)data.items=publicItems(toPublic(hydrate(row.body))).filter(item=>item.section===(kind==='resources'?'resource':'notice'))
  }catch{
    data.error=true
  }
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
