import { createRoot, hydrateRoot } from 'react-dom/client'
import { legacySections } from './routes'
import { boardKind } from './season-board'
import { loadWebsiteBoard } from './live-board'
import { onSiteReturn } from '../studio/public-refresh'
import { SeasonSite } from './season'

const { pathname, search, hash } = window.location
const cleanPath = pathname.replace(/\/$/, '') || '/'
const path = cleanPath.replace(/\.html$/, '')
const legacy = path === '/' || path === '/teacher' ? legacySections[hash] : undefined
const root = document.getElementById('root')!
if (legacy && !search) {
  window.location.replace(legacy)
} else if (search && path === '/teacher') {
  const app=createRoot(root)
  const kind=boardKind(new URLSearchParams(search).get('board'))
  app.render(<SeasonSite pathname={path} search={search}/>)
  if(kind){
    let request=0
    let image:string|undefined
    const refresh=()=>{
      const current=++request
      if(image?.startsWith("blob:"))URL.revokeObjectURL(image)
      image=undefined
      app.render(<SeasonSite pathname={path} search={search}/>)
      void loadWebsiteBoard(kind).then(boardData=>{
        if(current!==request){
          if(boardData.image?.startsWith("blob:"))URL.revokeObjectURL(boardData.image)
          return
        }
        image=boardData.image
        app.render(<SeasonSite pathname={path} search={search} boardData={boardData}/>)
      })
    }
    refresh()
    onSiteReturn(refresh)
  }
} else {
  hydrateRoot(root, <SeasonSite pathname={path}/>)
}
