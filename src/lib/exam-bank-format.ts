/** Presentation only. Legacy imports contain both real and escaped newlines. */
export function bankDisplayText(text: string): string {
  return text.replace(/\\r\\n|\\n/g, '\n').replace(/\r\n?/g, '\n')
}

export function bankExplanationText(text: string): string {
  return bankDisplayText(text)
    .replace(/(?:\*\*)?\[AI 보완\s*(풀이|어휘)\](?:\*\*)?\s*/g, '\n\n**AI 보완 $1**\n\n')
    .replace(/\n{3,}/g, '\n\n').trim()
}

export function formatBankChoice(text: string): string {
  return bankDisplayText(text).replace(/\s+/g, ' ').trim()
}

export function formatBankPassage(text: string, preserveParagraphs = false): string {
  const lines = bankDisplayText(text).split('\n')
  let result = ''
  let blank = false
  for (const raw of lines) {
    const line = raw.trim()
    if (!line) { blank = true; continue }
    // Keep source blocks and footnotes separate from continuous prose.
    const structural = /^(?:\([A-D]\)|\*{1,3}\s+\S)/.test(line)
    const separator = result ? (structural || (blank && preserveParagraphs) ? '\n\n' : ' ') : ''
    result += separator + line
    blank = false
  }
  return result
}

export function formatBankExplanation(text: string, vocabulary = false): string {
  // Preserve explanation paragraphs, numbered reasoning and vocabulary rows.
  const joined = bankExplanationText(text)
    .replace(/([①②③④⑤])[ \t]*\n\s*/g, '$1 ')
  if (vocabulary) return joined
  const lines = joined.split('\n')
  const prose = lines.map((line, index) => {
    if (index === 0) return line
    const previous = lines[index - 1].trim()
    const current = line.trim()
    const boundary = !previous || !current
      || /^(?:[①②③④⑤]|\d+[.)]|[-•]|\[|\*\*AI 보완)/.test(current)
      || /^(?:\[.*\]|\*\*.*\*\*)$/.test(previous)
    return (boundary ? '\n' : ' ') + line
  }).join('')
  return prose.replace(/\n{3,}/g, '\n\n').trim()
}

type BankContent = {
  question_number: number
  question_text: string
  passage: string
  choices: string[]
  explanation_intent: string | null
  explanation_translation: string | null
  explanation_solution: string | null
  explanation_vocabulary: string | null
  source_document_id?: string | null
  exam_bank?: { material_kind?: string }
}

export function formatBankQuestion<T extends BankContent>(q: T): T {
  const textbook = !!q.source_document_id || q.exam_bank?.material_kind === 'textbook'
  return {
    ...q,
    question_text: formatBankPassage(q.question_text, true),
    passage: formatBankPassage(q.passage, textbook || q.question_number === 41 || q.question_number === 42),
    choices: q.choices.map(formatBankChoice),
    explanation_intent: q.explanation_intent && formatBankExplanation(q.explanation_intent),
    explanation_translation: q.explanation_translation && formatBankPassage(q.explanation_translation, textbook || q.question_number === 41 || q.question_number === 42),
    explanation_solution: q.explanation_solution && formatBankExplanation(q.explanation_solution),
    explanation_vocabulary: q.explanation_vocabulary && formatBankExplanation(q.explanation_vocabulary, true),
  }
}
