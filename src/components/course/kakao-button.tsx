export const kakaoButton='flex min-h-14 w-full items-center justify-center gap-2.5 rounded-2xl bg-[#fee500] px-4 py-3 text-center text-base font-semibold text-black/85 active:brightness-95 disabled:opacity-60'

// Use the symbol region of the existing 366 × 90 Kakao login asset at half size.
export function KakaoSymbol(){
  return <span aria-hidden className="size-5 shrink-0 bg-no-repeat" style={{
    backgroundImage:"url('/homepage-view/kakao-login.png')",backgroundSize:'183px 45px',backgroundPosition:'-13.5px -12.5px'
  }}/>
}

export function AttendanceLogin({href}:{href:string}){
  return <a className={kakaoButton} href={href}><KakaoSymbol/>카카오 로그인 후 출석</a>
}
