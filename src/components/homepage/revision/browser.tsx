import { flushSync } from 'react-dom'
import { createRoot, hydrateRoot } from 'react-dom/client'
import { boards, boardKind, legacySections, type BoardKind } from './routes'
import type { WebsiteBoard } from './season-board'
import { loadBoardImage, loadWebsiteBoard } from './live-board'
import { onSiteReturn } from '../studio/public-refresh'
import { SeasonSite } from './season'

const { pathname, search, hash } = window.location
const path = (pathname.replace(/\/$/, '') || '/').replace(/\.html$/, '')
const legacy = path === '/' || path === '/teacher' ? legacySections[hash] : undefined
const root = document.getElementById('root')!

type BoardHistory = { y?: number; link?: string; fromList?: string }

function startBoard(kind: BoardKind) {
  const boardPath = boards[kind].path
  const app = createRoot(root)
  let params = new URLSearchParams(location.search)
  let board: WebsiteBoard | undefined
  let image: string | undefined
  let imageId: string | null = null
  let imageKey: string | undefined
  let imageRequest = 0
  let refreshRequest = 0

  function render() {
    const data = board && { ...board, image: imageId === params.get('id') ? image : undefined }
    app.render(<SeasonSite pathname={path} search={'?' + params.toString()} boardData={data}/>)
  }

  function revoke(url?: string) {
    if (url?.startsWith('blob:')) URL.revokeObjectURL(url)
  }

  async function refreshImage(force = false) {
    const id = params.get('id')
    const request = ++imageRequest
    const key = board?.items.find(item => item.id === id)?.image
    if (!force && image && imageId === id && imageKey === key) return
    let next = await loadBoardImage(key).catch(() => undefined)
    if (next && request === imageRequest) {
      const preview = new Image()
      preview.src = next
      try { await preview.decode() }
      catch { revoke(next); next = undefined }
    }
    if (request !== imageRequest) return revoke(next)
    const previous = image
    image = next
    imageId = id
    imageKey = key
    render()
    revoke(previous)
  }

  async function refresh() {
    const request = ++refreshRequest
    const next = await loadWebsiteBoard(kind)
    if (request !== refreshRequest) return
    board = next
    render()
    void refreshImage(true)
  }

  function focus(selector: string) {
    root.querySelector<HTMLElement>(selector)?.focus({ preventScroll: true })
  }

  function show(state: BoardHistory = {}, restore = false) {
    const previousId = params.get('id')
    params = new URLSearchParams(location.search)
    flushSync(render)
    const id = params.get('id')
    if (previousId !== id) void refreshImage()
    if (restore) {
      window.scrollTo({ top: state.y ?? 0, behavior: 'instant' })
      if (state.link) focus('.boardList a[href=' + CSS.escape(state.link) + ']')
      else focus(id ? '.seasonBoard article h2' : '.pageBand h1')
    } else if (previousId !== id) {
      window.scrollTo({ top: 0, behavior: 'instant' })
      focus(id ? '.seasonBoard article h2' : '.pageBand h1')
    }
  }

  function navigate(url: URL, link?: string) {
    if (url.search === location.search) return
    const detail = params.get('id')
    const nextId = url.searchParams.get('id')
    const state: BoardHistory = history.state ?? {}
    if (detail && !nextId && state.fromList === url.search) {
      history.back()
      return
    }
    history.replaceState({ ...state, y: window.scrollY, link }, '')
    history.pushState(!detail && nextId ? { fromList: location.search } : {}, '', url)
    show()
  }

  history.scrollRestoration = 'manual'
  root.addEventListener('click', event => {
    if (event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.defaultPrevented) return
    if (!(event.target instanceof Element)) return
    const anchor = event.target.closest<HTMLAnchorElement>('.seasonBoard a')
    if (!anchor || anchor.target || anchor.hasAttribute('download')) return
    const url = new URL(anchor.href)
    if (url.origin !== location.origin || url.pathname !== boardPath) return
    event.preventDefault()
    navigate(url, anchor.closest('.boardList') ? anchor.getAttribute('href') ?? undefined : undefined)
  })
  root.addEventListener('submit', event => {
    if (!(event.target instanceof HTMLFormElement) || !event.target.matches('.seasonBoard form[role=search]')) return
    event.preventDefault()
    const form = new FormData(event.target)
    const url = new URL(boardPath, location.origin)
    for (const [name, value] of form) if (typeof value === 'string' && value.trim()) url.searchParams.set(name, value)
    navigate(url)
  })
  window.addEventListener('popstate', event => show(event.state ?? {}, true))
  render()
  void refresh()
  onSiteReturn(() => { void refresh() })
}

if (legacy && !search) {
  window.location.replace(legacy)
} else if (path === '/teacher') {
  const kind = boardKind(new URLSearchParams(search).get('board'))
  if (kind) {
    const url = new URL(boards[kind].path, location.origin)
    const params = new URLSearchParams(search)
    params.delete('board')
    params.delete('grade')
    url.search = params.toString()
    window.location.replace(url)
  } else window.location.replace('/')
} else {
  const kind = boardKind(path)
  if (kind) startBoard(kind)
  else hydrateRoot(root, <SeasonSite pathname={path}/>)
}
