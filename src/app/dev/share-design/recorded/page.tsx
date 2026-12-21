import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { notFound } from 'next/navigation'
import { ShareDataPreview, type RecordedSample } from '../preview'
import type { MockLearningSample } from '@/lib/mock-learning-insight'
import type { CrossLearningRow } from '@/lib/cross-learning-insight'
import { CrossAnalysisPreview } from '../cross-preview'

export const dynamic = 'force-dynamic'

export default async function ShareDesignPage() {
  if (process.env.NODE_ENV !== 'development') notFound()
  let samples: RecordedSample[]
  try {
    samples = JSON.parse(await readFile(path.join(process.cwd(), 'design-data/share-preview.json'), 'utf8'))
  } catch {
    return <p className="p-6">로컬 비교용 운영 기록이 없습니다.</p>
  }
  let mockSamples: MockLearningSample[] = []
  try {
    mockSamples = JSON.parse(await readFile(path.join(process.cwd(), 'design-data/mock-analysis-preview.json'), 'utf8'))
  } catch { /* Optional local-only snapshot. */ }
  let crossRows: CrossLearningRow[] = []
  try {
    crossRows = JSON.parse(await readFile(path.join(process.cwd(), 'design-data/cross-analysis-preview.json'), 'utf8'))
  } catch { /* Optional local-only snapshot. */ }
  const previous = <ShareDataPreview samples={samples} mockSamples={mockSamples} />
  return crossRows.length > 0 ? <CrossAnalysisPreview rows={crossRows}>{previous}</CrossAnalysisPreview> : previous
}
