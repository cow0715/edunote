import 'server-only'

import {officialHomepage} from '@/lib/portal-urls'

export function askPrivacy() {
  const contact = process.env.HOMEPAGE_PRIVACY_CONTACT?.trim() ?? ''
  const raw = process.env.HOMEPAGE_PRIVACY_URL?.trim()
  const url = raw ? URL.parse(raw) : null
  return {
    contact,
    url: process.env.NODE_ENV === 'production' && process.env.EDUNOTE_DOMAIN==='chujihye.com'
      ? officialHomepage+'/privacy'
      : url?.protocol === 'https:' && !url.username && !url.password ? url.href : '',
  }
}
