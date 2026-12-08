import { expect, it, vi } from 'vitest'
import * as XLSX from 'xlsx'
import { POST } from '@/app/api/weeks/[id]/parse-vocab-xlsx/route'

vi.mock('@/lib/api', () => ({
  getAuth: async () => ({ supabase: {}, user: { id: 'auth-user' } }),
  getTeacherId: async () => 'teacher',
  assertWeekOwner: async () => true,
  ok: (data: unknown) => Response.json(data),
  err: (error: string, status = 400) => Response.json({ error }, { status }),
}))
vi.mock('@/lib/report-operational-failure', () => ({ reportOperationalFailure: vi.fn() }))

it('accepts the vocabulary upload JSON and parses Korean cells in a real xlsx workbook', async () => {
  const workbook = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet([
    ['지문', '본문 단어', '품사', '본문 의미', '문맥 동의어'],
    ['20.', '', '', '', ''],
    ['', 'surprise', 'v.', '놀라게 하다', 'astonish'],
  ]), '단어장')
  const buffer = XLSX.write(workbook, { type: 'buffer', bookType: 'xlsx' }) as Buffer

  const response = await POST(new Request('https://example.test/api/weeks/week/parse-vocab-xlsx', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ fileName: '단어장.xlsx', fileData: buffer.toString('base64') }),
  }), { params: Promise.resolve({ id: 'week' }) })

  expect(response.status).toBe(200)
  expect(await response.json()).toMatchObject({
    ok: true,
    words: [{
      english_word: 'surprise',
      correct_answer: '놀라게 하다',
      passage_label: '20',
      synonyms: ['astonish'],
    }],
  })
})
