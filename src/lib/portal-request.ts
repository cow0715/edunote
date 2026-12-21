import 'server-only'
import {headers} from 'next/headers'
import {siteFor} from './portal-urls'

export async function portalRequest(){
  const host=(await headers()).get('host')??''
  const local=process.env.NODE_ENV==='development'&&host.split(':')[0].endsWith('.localhost')
  const origin=(local?'http://':'https://')+host
  return {site:siteFor(origin),origin}
}
