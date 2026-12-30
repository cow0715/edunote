import { z } from 'zod'
import Catalog from '@/components/materials/catalog'
import WeeklyMaterials from '@/components/materials/weekly-materials'

export default async function MaterialsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  const { view, id, work } = await searchParams
  if (view !== 'teacher_mock') return <Catalog />
  const uuid = z.string().uuid().optional()
  const initialId = uuid.catch(undefined).parse(id)
  const initialWork = uuid.catch(undefined).parse(work)
  return (
    <WeeklyMaterials
      key={initialWork ?? initialId ?? 'new'}
      initialId={initialId}
      initialWork={initialWork}
    />
  )
}
