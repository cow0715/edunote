import {portalRole} from './portal-host'
import type {TabId} from '@/app/share/[token]/share-types'

export type Site='student'|'parent'|'admin'|'homepage'
export const kakaoCallback='/api/auth/kakao/callback'
export const kakaoLogin='/api/auth/kakao/login'
export const officialHomepage = 'https://chujihye.com'
export const reportChoice='edunote_report_choice'

const sites: readonly Site[] = ['student', 'parent', 'admin', 'homepage']

function previewPrefix() {
  const prefix = process.env.EDUNOTE_PREVIEW_HOST_PREFIX
  if (process.env.VERCEL_ENV === 'preview' && prefix && /^edunote-[a-z0-9-]{1,40}$/.test(prefix)) return prefix
}

function previewOrigin(prefix: string, site: Site) {
  return `https://${prefix}-${site}.vercel.app`
}

export function siteFor(origin:string,domain=process.env.EDUNOTE_DOMAIN):Site|null{
  if(process.env.NODE_ENV==='development'){
    const match=/^http:\/\/(?:(student|parent|admin)\.)?edunote\.localhost(?::\d+)?$/.exec(origin)
    if(match)return (match[1]||'homepage') as Site
  }
  const preview = previewPrefix()
  if (preview) return sites.find(site => origin === previewOrigin(preview, site)) ?? null
  if(domain && origin==='https://'+domain && portalRole('https://student.'+domain,domain))return 'homepage'
  return portalRole(origin,domain)
}

// Production OAuth is limited to the configured hosts once the new domain is active.
export function allowsLegacyOAuth() {
  return process.env.NODE_ENV !== 'production' || (!process.env.EDUNOTE_DOMAIN && !previewPrefix())
}

export function siteOrigin(site:Site,origin:string){
  if(!siteFor(origin))return null
  const preview = previewPrefix()
  if (preview) return previewOrigin(preview, site)
  const url=new URL(origin)
  const base=url.protocol==='http:'?'edunote.localhost':process.env.EDUNOTE_DOMAIN
  url.hostname=(site==='homepage'?'':site+'.')+base
  return url.origin
}

const studentPaths={menu:'/menu',home:'/',lessons:'/lessons',score:'/exams',analysis:'/analysis',wrongnote:'/review',vocab:'/vocabulary',attendance:'/attendance'}
const parentPaths={home:'/',score:'/weekly',analysis:'/analysis',attendance:'/attendance'}
export function tabPath(site:Site,tab:TabId){
  const paths:Partial<Record<TabId,string>>=site==='student'?studentPaths:site==='parent'?parentPaths:{}
  return paths[tab]
}
export function pathTab(site:Site,path:string){
  const paths=site==='student'?studentPaths:site==='parent'?parentPaths:{}
  return Object.entries(paths).find(([,url])=>url===path)?.[0] as TabId|undefined
}
export function portalRoute(site:Site,path:string){
  if(site==='homepage'){
    if(path==='/')return '/teacher'
    if(path==='/login')return '/ask/mine'
    if(path==='/ask/write'||path==='/ask/mine')return '/ask'
  }
  if(site==='admin')return path==='/'?'/dashboard':path==='/account'?'/course/account':null
  if(site==='student'){
    if(path==='/questions')return '/course/questions'
    if(path==='/account')return '/course/account'
    if(path==='/login'||pathTab(site,path))return '/course'
  }
  if(site==='parent'&&(path==='/login'||path==='/account'||pathTab(site,path)))return '/share'
  return null
}

// Only store known destinations. The provider never receives a report ID or a return URL.
export function allowedReturn(site:Site|null,value:unknown):string|undefined{
  if(!site||typeof value!=='string')return
  if(site==='student'&&/^\/join\/class\?qr=[A-Za-z0-9_-]{32}$/.test(value))return value
  if(site==='student'&&/^\/questions\?question=[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}$/i.test(value))return value
  if(pathTab(site,value)||(site==='student'&&['/questions','/account'].includes(value)))return value
}
export function acceptsRole(site:Site|null,role:string){
  return !site || (site==='homepage'?'ask':site==='admin'?'assistant':site)===role
}

// Next dev can normalize *.localhost to localhost. Never trust a forwarded redirect target.
export function requestOrigin(req:{headers:Headers;nextUrl:{origin:string}}){
  const host=req.headers.get('host')
  if(process.env.NODE_ENV==='development'&&host&&siteFor('http://'+host))return 'http://'+host
  return req.nextUrl.origin
}

export function registrationUrl(origin:string,path:string,parent:boolean){
  path=path.replace('/api/auth/course/login?', '/join?')
  if(siteFor(origin,'chujihye.com')!=='admin')return origin+path
  const url=new URL(origin)
  url.hostname=url.hostname.replace(/^admin\./,parent?'parent.':'student.')
  return url.origin+path.replace('/api/auth/course/login',kakaoLogin)
}

export type JoinQuery=Record<string,string|string[]|undefined>
export function joinAction(q:JoinQuery,site:Site|null){
  const parent=q.role==='parent'
  const start=site?kakaoLogin:'/api/auth/course/login'
  if(site&&site!==(parent?'parent':'student'))return null
  if(!parent)return q.role===undefined&&q.share===undefined&&q.guardian===undefined&&typeof q.invite==='string'&&/^[A-Za-z0-9_-]{32}$/.test(q.invite)?start+'?invite='+q.invite:null
  if(q.invite!==undefined||typeof q.share!=='string'||!/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(q.share)||(q.guardian!=='mother'&&q.guardian!=='father'))return null
  return start+'?role=parent&share='+q.share+'&guardian='+q.guardian
}
