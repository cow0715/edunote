import { renderToString } from 'react-dom/server'
import { SeasonSite } from './season'

export function renderSeason(pathname: string) {
  return renderToString(<SeasonSite pathname={pathname} boardShell={pathname === '/teacher'}/>)
}
