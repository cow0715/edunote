export const directPortalEnabled = process.env.NEXT_PUBLIC_EDUNOTE_ACCOUNT_PORTAL === '1'

export const portalLoginUrls = {
  student: 'https://student.chujihye.com/login',
  parent: 'https://parent.chujihye.com/login',
} as const
