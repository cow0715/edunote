/** Display/copy formatting only: stored explanation text remains unchanged. */
export function formatExplanation(text: string): string {
  return text
    .replace(/\r\n?/g, '\n')
    .replace(/[ \t]+\n/g, '\n')
    // PDF column wraps are layout artifacts. Keep short lines (greetings,
    // signatures, vocabulary entries) and explicit paragraph boundaries.
    .replace(/([^\n]{20,})\n(?=[^\n])/g, '$1 ')
    .replace(/(?:\*\*)?\[AI 보완\s*(풀이|어휘)\](?:\*\*)?\s*/g, '\n\n**AI 보완 $1**\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}
