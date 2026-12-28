import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type { ConceptCategory, ConceptTag } from '@/lib/types'
import { toast } from '@/components/ui/feedback'

type Scope = 'legacy' | 'csat' | 'all'
type Named = { name: string; sort_order: number }
type TagInput = Named & { concept_category_id: string }

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, init)
  if (!res.ok) {
    const body = await res.json().catch(() => null)
    throw new Error(body?.error ?? '요청에 실패했어요. 다시 시도해 주세요.')
  }
  return res.json()
}

// Keep existing school exam editors on their original dataset and cache key.
function useConceptList<T>(resource: 'concept-categories' | 'concept-tags', scope: Scope) {
  return useQuery<T[]>({
    queryKey: scope === 'legacy' ? [resource] : [resource, scope],
    queryFn: () => request<T[]>('/api/' + resource + (scope === 'legacy' ? '' : '?scope=' + scope)),
  })
}

export function useConceptCategories(scope: Scope = 'legacy') {
  return useConceptList<ConceptCategory>('concept-categories', scope)
}

export function useConceptTags(scope: Scope = 'legacy') {
  return useConceptList<ConceptTag>('concept-tags', scope)
}

function useSaveConcept<T extends Named & {id?: string}, R>(resource: 'concept-categories' | 'concept-tags') {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ id, ...body }: T) => request<R>('/api/' + resource + (id ? '/' + id : ''), {
      method: id ? 'PUT' : 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(id ? body : { ...body, exam_scope: 'csat' }),
    }),
    onSuccess: async () => {
      // Tag responses also contain the category's name.
      await Promise.all([
        qc.invalidateQueries({ queryKey: ['concept-tags'] }),
        resource === 'concept-categories' && qc.invalidateQueries({ queryKey: ['concept-categories'] }),
      ])
      toast.success(resource === 'concept-categories' ? '영역을 저장했어요.' : '유형을 저장했어요.')
    },
  })
}

export function useSaveConceptCategory() {
  return useSaveConcept<Named & {id?: string}, ConceptCategory>('concept-categories')
}

export function useSaveConceptTag() {
  return useSaveConcept<TagInput & {id?: string}, ConceptTag>('concept-tags')
}
