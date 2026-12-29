import { ActionControl, NativePanel } from '@/components/ui/interaction'
import { useId, useLayoutEffect, useRef, useState } from 'react'
import styles from './confirmation.module.css'

type Confirmation = {
  title: string
  detail?: string
  action: string
  destructive?: boolean
  onConfirm: () => void
}

function ConfirmationDialog({ request, dismiss }: { request: Confirmation; dismiss: () => void }) {
  const ref = useRef<HTMLDialogElement>(null)
  const title = useId()
  const detail = useId()
  useLayoutEffect(() => {
    const dialog = ref.current!
    // Use the top layer so this also works over the editor's modal sheet.
    dialog.showModal()
    return () => { if (dialog.open) dialog.close() }
  }, [])

  function finish(accepted: boolean) {
    const dialog = ref.current
    if (!dialog?.open) return
    dialog.close()
    dismiss()
    if (accepted) request.onConfirm()
  }

  return <NativePanel ref={ref} className={styles.prompt} role="alertdialog" aria-modal="true"
    aria-labelledby={title} aria-describedby={request.detail ? detail : undefined}
    onCancel={e => { e.preventDefault(); finish(false) }}>
    <h2 id={title}>{request.title}</h2>
    {request.detail && <p id={detail}>{request.detail}</p>}
    <div className={styles.actions}>
      <ActionControl type="button" onClick={() => finish(false)}>취소</ActionControl>
      <ActionControl type="button" className={styles.accept} data-danger={request.destructive}
        onClick={() => finish(true)}>{request.action}</ActionControl>
    </div>
  </NativePanel>
}

export function useConfirmation() {
  const [request, setRequest] = useState<Confirmation>()
  return {
    ask: (next: Confirmation) => setRequest(next),
    confirmation: request && <ConfirmationDialog request={request} dismiss={() => setRequest(undefined)} />,
  }
}
