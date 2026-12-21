import { listConcepts, saveConcept } from '@/lib/concept-settings'

export function GET(request: Request) {
  return listConcepts(request, 'concept_category')
}

export function POST(request: Request) {
  return saveConcept(request, 'concept_category')
}
