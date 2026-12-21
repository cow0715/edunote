import 'server-only'

export function askPrivacy() {
  const contact = process.env.HOMEPAGE_PRIVACY_CONTACT?.trim() ?? ''
  const raw = process.env.HOMEPAGE_PRIVACY_URL?.trim()
  const url = URL.parse(raw || 'https://chujihye.com/privacy')
  if (url?.origin === 'https://chujihye.pages.dev' && url.pathname === '/privacy') {
    url.hostname = 'chujihye.com'
  }
  return {
    contact,
    url: url?.protocol === 'https:' && !url.username && !url.password ? url.href : '',
  }
}
