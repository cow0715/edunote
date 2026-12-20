import 'server-only'
import { isAskEnabled, canSubmitQuestions } from '@/app/api/homepage/ask-session'
import type { AskStatus } from '@/components/homepage/studio/site'

export function getAskStatus(): AskStatus {
  if (!isAskEnabled()) return 'offline'
  return canSubmitQuestions() ? 'ready' : 'paused'
}
