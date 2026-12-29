'use client'

let active:HTMLDialogElement|null=null

function confirmLabel(message:string) {
  if (message.includes('버릴')) return '버리기'
  if (message.includes('초기화')) return '초기화'
  if (message.includes('발송을 중지')) return '중지'
  if (message.includes('발송을 재개')) return '재개'
  if (message.includes('삭제')) return '삭제'
  if (message.includes('예약할까요')) return '예약'
  if (/발송|보낼까요/.test(message)) return '발송'
  if (message.includes('제출')) return '제출'
  return '확인'
}

/** Keep the confirmation inside the active focus scope, even in a portalled sheet. */
export function confirmAction(message:string):Promise<boolean> {
  if(active?.isConnected)return Promise.resolve(false)
  const dialog=document.createElement('dialog')
  if(typeof dialog.showModal!=='function')return Promise.resolve(window.confirm(message))
  const opener=document.activeElement
  const scope=opener?.closest('dialog[open], [role="dialog"], [role="alertdialog"]')??document.body
  const danger=/삭제|폐기|초기화|버릴/.test(message)
  dialog.className='app-confirm'
  dialog.setAttribute('role','alertdialog')
  dialog.dataset.danger=String(danger)
  dialog.setAttribute('aria-labelledby','app-confirm-question')
  const title=document.createElement('h2')
  title.id='app-confirm-question'
  title.textContent=message
  const actions=document.createElement('footer')
  const cancel=document.createElement('button')
  const accept=document.createElement('button')
  cancel.type=accept.type='button'
  cancel.textContent='취소'
  cancel.autofocus=true
  accept.textContent=confirmLabel(message)
  actions.append(cancel,accept)
  dialog.append(title,actions)
  scope.append(dialog)
  active=dialog
  return new Promise(resolve=>{
    function finish(ok:boolean){
      if(active!==dialog)return
      active=null
      observer.disconnect()
      document.removeEventListener('keydown',escape,true)
      if(dialog.open)dialog.close()
      dialog.remove()
      if(opener instanceof HTMLElement&&opener.isConnected)opener.focus({preventScroll:true})
      resolve(ok)
    }
    function escape(event:KeyboardEvent){
      if(event.key!=='Escape')return
      event.preventDefault()
      event.stopImmediatePropagation()
      finish(false)
    }
    const observer=new MutationObserver(()=>{if(!dialog.isConnected)finish(false)})
    observer.observe(document.body,{subtree:true,childList:true})
    document.addEventListener('keydown',escape,true)
    cancel.onclick=()=>finish(false)
    accept.onclick=()=>finish(true)
    dialog.onclose=()=>finish(false)
    dialog.showModal()
  })
}
