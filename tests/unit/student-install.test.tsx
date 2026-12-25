// @vitest-environment jsdom
import { cleanup,fireEvent,render,screen,waitFor } from '@testing-library/react'
import { afterEach,it,expect,vi } from 'vitest'
import { StudentInstall,StudentInstallButton } from '@/components/course/student-install'

afterEach(()=>{cleanup();localStorage.clear();vi.restoreAllMocks();vi.unstubAllGlobals()})
it.each([['iPhone KAKAOTALK','Safari로 열기'],['Android KAKAOTALK','다른 브라우저로 열기'],['Android Chrome','Chrome 오른쪽'],['iPhone Safari','웹 앱으로 열기']])('QR completion shows inline guidance for %s',async(ua,step)=>{
  vi.spyOn(navigator,'userAgent','get').mockReturnValue(ua)
  render(<StudentInstall studentKey="qr" inline/>)
  await screen.findByText(new RegExp(step))
  expect(screen.queryByRole('dialog')).toBeNull()
  expect(localStorage.getItem('edunote:install:v1:qr')).toBe('seen')
})
const guide=<><StudentInstall studentKey="student"/><StudentInstallButton/></>
it('shows on first use only, can be reopened and offers Safari instructions',async()=>{
  vi.spyOn(navigator,'userAgent','get').mockReturnValue('iPhone Safari')
  const view=render(guide)
  await screen.findByText(/웹 앱으로 열기/)
  expect(screen.getByRole('heading',{name:'홈 화면에 ‘내 수업’ 추가'})).toBeTruthy()
  fireEvent.click(screen.getByText('지금은 웹으로 계속하기'))
  view.unmount()
  vi.useFakeTimers()
  try{
    render(guide)
    vi.advanceTimersByTime(500)
    expect(screen.queryByRole('dialog')).toBeNull()
    fireEvent.click(screen.getByText('설치 안내'))
    screen.getByRole('dialog')
  }finally{vi.useRealTimers()}
})
it('offers a clean student URL from KakaoTalk without a personal token',async()=>{
  vi.spyOn(navigator,'userAgent','get').mockReturnValue('Android KAKAOTALK')
  const copy=vi.fn().mockResolvedValue(undefined)
  Object.defineProperty(navigator,'clipboard',{value:{writeText:copy},configurable:true})
  render(guide)
  fireEvent.click(await screen.findByText('내 수업 주소 복사'))
  expect((await screen.findByRole('status')).textContent).toBe('내 수업 주소를 복사했어요.')
  expect(copy).toHaveBeenCalledWith(location.origin+'/course')
})
it('only prompts when the user clicks the install button',async()=>{
  render(guide)
  const prompt=vi.fn().mockResolvedValue(undefined)
  fireEvent(window,Object.assign(new Event('beforeinstallprompt'),{prompt,userChoice:Promise.resolve({outcome:'accepted'})}))
  const button=await screen.findByText('앱 설치하기')
  expect(prompt).not.toHaveBeenCalled()
  fireEvent.click(button)
  await waitFor(()=>expect(screen.queryByRole('dialog')).toBeNull())
  expect(prompt).toHaveBeenCalledOnce()
})
it('hides prompts when running standalone',()=>{
  vi.stubGlobal('matchMedia',()=>({matches:true}))
  render(guide)
  fireEvent.click(screen.getByText('설치 안내'))
  expect(screen.queryByRole('dialog')).toBeNull()
})
