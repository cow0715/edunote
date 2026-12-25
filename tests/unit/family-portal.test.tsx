// @vitest-environment jsdom
import {afterEach,expect,it,vi} from 'vitest'
import {cleanup,render,screen,fireEvent} from '@testing-library/react'
import {DirectParent} from '@/app/share/direct-parent'
import {LoginForm} from '@/components/course/signup-progress'
const kids=[{student_id:'a',name:'첫째',report_token:'one'},{student_id:'b',name:'둘째',report_token:'two'}]
vi.mock('next/headers',()=>({cookies:async()=>({get:()=>({value:'session'})})}))
vi.mock('@/lib/course-access',()=>({hashToken:()=> 'hash'}))
vi.mock('@/lib/supabase/service',()=>({createServiceClient:()=>({
  from:()=>({select:()=>({eq:()=>({gt:()=>({maybeSingle:async()=>({data:{kakao_id:'900'}})})})})}),
  rpc:async()=>({data:kids})
})}))
vi.mock('@/components/course/learning-portal',()=>({LearningPortal:({id,token,audience,switchChild}:{switchChild?:React.ReactNode;id:string;token:string;audience:string})=><><p>{id}:{token}:{audience}</p>{switchChild}</>}))
afterEach(cleanup)
it('routes only linked children to their own read-only report',async()=>{
  for(const child of [undefined,'unrelated','a','b']){
    render(await DirectParent({query:{child}}))
    const kid=kids.find(k=>k.student_id===child)
    if(kid){
      expect(screen.getByText(kid.student_id+':'+kid.report_token+':parent')).toBeTruthy()
      expect(screen.getByText('자녀 바꾸기')).toBeTruthy()
    }else{
      for(const k of kids)expect(screen.getByText(k.name).getAttribute('href')).toBe('/?child='+k.student_id)
    }
    cleanup()
  }
})
it('shows pending login without losing return parameters and resets on back',()=>{
  render(<LoginForm action="/login"><input type="hidden" name="returnTo" value="/questions"/><button>로그인</button></LoginForm>)
  const form=screen.getByRole('button').closest('form')!
  fireEvent.submit(form)
  expect(screen.getByRole('status').textContent).toContain('연결 중')
  expect(new FormData(form).get('returnTo')).toBe('/questions')
  expect(fireEvent.submit(form)).toBe(false)
  fireEvent(window,new Event('pageshow'))
  expect(screen.queryByRole('status')).toBeNull()
})
