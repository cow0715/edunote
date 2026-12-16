import { keepConcepts, saveConcept } from '@/lib/concept-settings'

export async function PUT(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return saveConcept(request, 'concept_category', (await params).id)
}

export const DELETE = keepConcepts
