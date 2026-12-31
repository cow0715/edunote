import type { SupabaseClient } from '@supabase/supabase-js'
import { BOOK_PROFILE_VERSION } from './profiles'

type FileProgress = {
  job_status: string | null
  document_status: string
  limit_usd: number | null
}

export async function listBookBundles(db: SupabaseClient, teacherId: string) {
  const { data, error } = await db.from('book_bundle_progress')
    .select('id,state,created_at,limit_usd,stop_reason,files')
    .eq('teacher_id', teacherId).order('created_at', { ascending: false }).limit(20)
  if (error) return { data: null, error }
  return {
    data: data.map(({ files, ...bundle }) => ({
      ...bundle,
      files: (files ?? []).map(({ job_status, document_status, ...file }: FileProgress) => ({
        ...file,
        status: document_status === 'published' ? 'published' : job_status ?? 'queued',
        limit_usd: file.limit_usd ?? 5,
      })),
    })),
    error: null,
  }
}

export async function readPilotReview(db: SupabaseClient, documentId: string, teacherId: string) {
  return db.from('book_pilot_snapshot').select('phase,review:pilot_review,snapshot_current,approved')
    .eq('document_id', documentId).eq('teacher_id', teacherId).maybeSingle()
}

export async function linkedBookProfile(db: SupabaseClient, jobId: string, token: string) {
  // Keep the lease token out of URL filters. Compare it against the same row as the live lease.
  const { data, error } = await db.from('book_pdf_bundle_file')
    .select('bundle_id,job:pdf_import_job!inner(lease_token)')
    .eq('job_id', jobId).eq('job.kind', 'bank_book').eq('job.status', 'running')
    .gt('job.lease_expires_at', 'now')
    .maybeSingle<{ bundle_id: string; job: { lease_token: string } }>()
  if (error) throw error
  if (!data || !token || data.job?.lease_token !== token) return null
  return { bookProfile: BOOK_PROFILE_VERSION, bundleId: data.bundle_id }
}
