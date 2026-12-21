import {courseSmsEnabled} from '@/lib/course-channel-policy'
import { invitationSmsPlan, invitationRecipient } from './invite-delivery'
import { developmentRecipient } from './course-delivery-guard'
import type { InviteRole } from './notice-center'
import { sendMessages } from './solapi'

export function signupTestPhone() {
  if (!courseSmsEnabled() || process.env.COURSE_INVITE_SMS_RELEASE !== 'approved' ||
      !process.env.SOLAPI_API_KEY || !process.env.SOLAPI_API_SECRET ||
      !/^\d{8,11}$/.test(process.env.SOLAPI_SENDER ?? '')) return null
  return developmentRecipient()
}

type Row = Parameters<typeof invitationRecipient>[0] & {name:string;id:string}
export async function sendSignupTest(row:Row,role:InviteRole,content:string,path:string) {
  const {phone}=invitationRecipient(row,role)
  if (!phone || phone!==signupTestPhone()) return false
  const parent=role!=='student'
  const origin=parent?process.env.COURSE_REVIEW_PARENT_ORIGIN:process.env.COURSE_REVIEW_STUDENT_ORIGIN
  if (!origin || !/^https:\/\/[a-zA-Z0-9.-]+$/.test(origin) || !path.startsWith('join?')) return false
  const plan=invitationSmsPlan(parent,content,row.name,path,origin)
  const [receipt]=await sendMessages([{studentId:row.id,studentName:row.name,recipientLabel:role,phone,message:plan.text}])
  return receipt?.success===true
}
