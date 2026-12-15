export function GET() {
  return Response.json({status:'offline'}, {headers: {
    'Access-Control-Allow-Origin':'https://chujihye.pages.dev',
    'Cache-Control':'no-store'
  }})
}
