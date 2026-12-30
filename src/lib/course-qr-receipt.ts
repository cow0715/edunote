import 'server-only'
import { createHmac } from 'node:crypto'
import { cookies } from 'next/headers'
import { cookieOptions, sessionCookie } from './course-access'
import type { ScanResult } from './course-qr-arrival'

// Carry only the display result across the OAuth redirect, bound to this session and QR.
const key = 'course_qr_arrival'
const sign = (session:string, qr:string, body:string) =>
  createHmac('sha256',session).update(qr+'.'+body).digest('base64url')

export async function saveArrival(qr:string,session:string,result:ScanResult) {
  const body=Buffer.from(JSON.stringify({result,expires:Date.now()+60000})).toString('base64url')
  if(body.length>3500)return
  const jar=await cookies()
  jar.set(key,body+'.'+sign(session,qr,body),{...cookieOptions,path:'/join/class',maxAge:60})
}

export async function savedArrival(qr:string):Promise<ScanResult|undefined> {
  const jar=await cookies()
  const session=jar.get(sessionCookie)?.value
  const [body,signature]=(jar.get(key)?.value??'').split('.')
  if(!session||!body||signature!==sign(session,qr,body))return
  const {result,expires}=JSON.parse(Buffer.from(body,'base64url').toString())
  if(expires>Date.now())return result
}
