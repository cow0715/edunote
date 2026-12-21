import { keepConcepts } from '@/lib/concept-settings'

// Old browser tabs may still try to reset every tag, cascading to historical exam links.
export const POST = keepConcepts
