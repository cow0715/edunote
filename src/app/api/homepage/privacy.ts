import 'server-only'

export function askPrivacy() {
  const contact = process.env.HOMEPAGE_PRIVACY_CONTACT?.trim() ?? ''
  const raw = process.env.HOMEPAGE_PRIVACY_URL?.trim()
  const url = raw ? URL.parse(raw) : null
  return {
    contact,
    url: url?.protocol === 'https:' && !url.username && !url.password ? url.href : '',
  }
}
