import { renderToString } from 'react-dom/server'
import { boardKind } from './routes'
import { SeasonSite } from './season'

export function renderSeason(pathname: string) {
  return renderToString(<SeasonSite pathname={pathname} boardShell={pathname === '/teacher' || !!boardKind(pathname)}/>)
}
