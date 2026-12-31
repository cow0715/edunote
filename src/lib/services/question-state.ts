import 'server-only'
import { getPool } from '../db/pool'

type Change = { action: 'withdraw' | 'delete'; owner: string } | { action: 'editor-delete' }

// Owner comes from the verified ask session. The editor route checks editorQuestion first.
// A single UPDATE keeps ownership, expiry and the first deletion time atomic.
export async function changeQuestionState(id: string, change: Change) {
  const editor = change.action === 'editor-delete'
  if (!editor && !change.owner) return false
  const result = await getPool().query(
    change.action === 'withdraw'
      ? `update edunote_moderation.question_state
         set requested_public=false, published=false
         where id=$1 and owner_key=$2 and deleted_at is null and expires_at>now()`
      : `update edunote_moderation.question_state
         set requested_public=false, published=false, deleted_at=coalesce(deleted_at,now())
         where id=$1 and ($2::boolean or owner_key=$3) and (deleted_at is not null or expires_at>now())`,
    change.action === 'withdraw' ? [id, change.owner] : [id, editor, editor ? null : change.owner],
  )
  return result.rowCount === 1
}
