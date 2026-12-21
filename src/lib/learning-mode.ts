import {z} from 'zod'

// Accept older registration clients without allowing them to reopen the retired workflow.
export const newClassMode=z.enum(['legacy','csat']).default('csat').transform(()=>'csat' as const)
