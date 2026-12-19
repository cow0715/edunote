import { createRoot, hydrateRoot } from 'react-dom/client'
import { legacySections } from './routes'
import { SeasonSite } from './season'

const { pathname, search, hash } = window.location
const cleanPath = pathname.replace(/\/$/, '') || '/'
const path = cleanPath.replace(/\.html$/, '')
const legacy = path === '/' || path === '/teacher' ? legacySections[hash] : undefined
const root = document.getElementById('root')!
if (legacy && !search) {
  window.location.replace(legacy)
} else if (search && path === '/teacher') {
  createRoot(root).render(<SeasonSite pathname={path} search={search}/>)
} else {
  hydrateRoot(root, <SeasonSite pathname={path}/>)
}
