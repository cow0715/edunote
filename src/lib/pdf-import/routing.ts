import { configuredProvider, getDefaultTaskBindings, type LlmTask } from '../llm/tasks'
import { getModel } from '../llm/models'
import type { LlmProvider } from '../llm/types'
import type { PdfImportJob, PdfImportKind } from './types'
import { PdfBatchStopped } from './batch-policy'

export type PdfRoute = { provider: LlmProvider; bindings: Partial<Record<LlmTask, string>>; grouped: boolean }

const tasks: Record<PdfImportKind, LlmTask[]> = {
  week_answers: ['week.parseAnswers'],
  bank_questions: ['examBank.parseQuestions', 'examBank.extractExplanations', 'vocab.enrich'],
  bank_explanation: ['examBank.extractExplanations', 'vocab.enrich'],
  bank_book: ['book.mapSource', 'book.auditSource', 'book.enrichMaterial', 'book.verifyLegacy'],
}

export function newPdfRoute(kind: PdfImportKind, provider = configuredProvider()): PdfRoute {
  const defaults = getDefaultTaskBindings(provider)
  return { provider, bindings: Object.fromEntries(tasks[kind].map(task => [task, defaults[task]])),
    grouped: kind === 'bank_questions' || kind === 'bank_explanation' }
}

export function readPdfRoute(job: Pick<PdfImportJob, 'kind' | 'payload'>): PdfRoute {
  const route = job.payload.llmRoute as PdfRoute | undefined
  // Before routing snapshots every job used Anthropic. Never switch in flight.
  if (route === undefined) return { ...newPdfRoute(job.kind, 'anthropic'), grouped: false }
  if ((route?.provider !== 'anthropic' && route?.provider !== 'openai')
    || typeof route.grouped !== 'boolean' || !route.bindings
    || Object.keys(route.bindings).length !== tasks[job.kind].length
    || tasks[job.kind].some(task => getModel(route.bindings[task] ?? '')?.provider !== route.provider)) {
    throw new PdfBatchStopped('저장된 PDF 모델 설정을 확인해주세요.')
  }
  return route
}
