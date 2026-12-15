import { useEffect, useState } from 'react'
import { Check } from 'lucide-react'
import styles from './save-notice.module.css'

// Remount the timer even when the same action succeeds twice in quick succession.
export function useSaveNotice() {
  const [notice, setNotice] = useState<{ text: string } | null>(null)
  useEffect(() => {
    if (!notice) return
    const timer = window.setTimeout(() => setNotice(null), 2600)
    return () => window.clearTimeout(timer)
  }, [notice])
  return {
    notify: (text: string) => setNotice(text ? { text } : null),
    toast: <div className={styles.host} role="status" aria-atomic="true">
      {notice && <div className={styles.message}><Check size={18} strokeWidth={2.5} aria-hidden />{notice.text}</div>}
    </div>,
  }
}
