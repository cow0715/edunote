import { listConcepts, saveConcept } from '@/lib/concept-settings'

export function GET(request: Request) {
  return listConcepts(request, 'concept_tag')
}

export function POST(request: Request) {
  return saveConcept(request, 'concept_tag')
}
