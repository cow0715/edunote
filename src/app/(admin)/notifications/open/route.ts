import {NextRequest,NextResponse} from 'next/server'
import {noticeOwner} from '@/components/course/notice-data'
import {noticePath,readNotice} from '@/lib/notice-links'

// Only the teacher can resolve their roster. The destination still requires guardian authentication.
export async function GET(req:NextRequest){
  const id=req.nextUrl.searchParams.get('student')
  const notice=readNotice(req.nextUrl.searchParams.get('notice'))
  if(!id||!notice||!readNotice('weekly~'+id))return new NextResponse(null,{status:400})
  const owner=await noticeOwner()
  const {data,error}=await owner.db.from('student').select('share_token').eq('teacher_id',owner.teacher).eq('id',id).maybeSingle()
  if(error||!data?.share_token)return new NextResponse(null,{status:404})
  return NextResponse.redirect(new URL(noticePath(notice.kind,notice.target,data.share_token),req.url),{headers:{'Cache-Control':'private, no-store'}})
}
