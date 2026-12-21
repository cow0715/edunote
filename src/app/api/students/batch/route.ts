import {getAuth,err,ok} from '@/lib/api'
import {withTeacherTransaction} from '@/lib/db/transaction'
import {readBody} from '@/lib/db/input'
import {saveErrorResponse} from '@/lib/db/errors'
import {saveRosterBatch} from '@/lib/services/students'

export async function POST(request:Request){
  const {user}=await getAuth()
  if(!user)return err('인증 필요',401)
  try{
    const input=await readBody(request)
    return ok(await withTeacherTransaction(user.id,ctx=>saveRosterBatch(ctx,input)))
  }catch(error){return saveErrorResponse(error)}
}
