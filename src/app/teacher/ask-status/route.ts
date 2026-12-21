import { getAskStatus } from './policy'

// Public and cacheable across visitors. Keep all session and question data on /ask.
export function GET() {
  return Response.json({ status: getAskStatus() }, {
    headers: {
      'Access-Control-Allow-Origin': 'https://chujihye.com',
      'Cache-Control': 'public, max-age=30, s-maxage=30, must-revalidate',
    },
  })
}
