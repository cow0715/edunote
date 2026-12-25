import {notFound} from 'next/navigation'
import {staffClasses} from '@/lib/course-access'
import {createClient} from '@/lib/supabase/server'
import {QuestionCenter} from './center'

export default async function QuestionPage(){
  const {classes,teacher,ownerId}=await staffClasses()
  if(!teacher||!ownerId)notFound()
  const db=await createClient()
  const editor=process.env.HOMEPAGE_ENABLED!=='false'&&await db.from('homepage_editor').select('auth_id').maybeSingle()
  if(editor&&editor.error)throw editor.error
  return <QuestionCenter key={ownerId} owner={String(ownerId)} classes={classes.map(c=>({id:String(c.id),name:String(c.name)}))} website={!!(editor&&editor.data)}/>
}
