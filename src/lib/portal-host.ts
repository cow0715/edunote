// Set only after DNS, TLS and the Kakao redirect URIs are ready.
export function portalRole(origin:string, domain=process.env.EDUNOTE_DOMAIN) {
  if (!domain || !/^(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}$/.test(domain)) return null
  return (['student','parent','admin'] as const).find(role=>origin==='https://'+role+'.'+domain) ?? null
}

export function portalCallback(origin:string, fallback?:string) {
  const role=portalRole(origin)
  return role==='student'||role==='parent' ? origin+'/api/auth/course/callback' : fallback
}

export function portalRoot(origin:string) {
  switch(portalRole(origin)){
    case 'student': return '/course'
    case 'parent': return '/share'
    case 'admin': return '/dashboard'
    default: return null
  }
}
