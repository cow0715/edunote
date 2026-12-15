import { sample, sampleResources } from '../../sample'
import type { Item } from '@/components/homepage/studio/catalog'

// 모든 본문은 버전 관리하는 시안 원고다. 관리자가 저장한 HTML, 파일 경로나 DB 입력은 받지 않는다.
const sheets = {
  'sample-syntax': {
    label: '01　SYNTAX',
    practice: `<p>다음 문장의 주어에서 핵심 명사에 동그라미를 치고, 주절의 동사에 밑줄을 그으세요. 수식어를 괄호로 묶고 문장의 중심 내용을 한 줄로 적어 보세요.</p>
      <ol lang="en">
        <li>The sound of bicycles on the old wooden bridge wakes the dog each morning.<div class="line"></div></li>
        <li>The postcards that Mina keeps in a small blue box tell the story of her first year away from home.<div class="line"></div></li>
        <li>One of the trees planted by the students who joined the project last spring has begun to flower.<div class="line"></div></li>
      </ol>`,
    check: '동사가 여러 개라면 각각의 주어가 무엇인지 확인했나요?',
    key: `<ol>
      <li><strong>sound → wakes</strong><p lang="en">The sound (of bicycles on the old wooden bridge) wakes the dog each morning.</p>
        자전거가 오래된 나무다리를 지날 때 나는 소리가 매일 아침 개를 깨웁니다. bicycles는 of 뒤에 있어요. 단수 명사 sound에 맞춰 wakes가 쓰였습니다.</li>
      <li><strong>postcards → tell</strong><p lang="en">The postcards (that Mina keeps in a small blue box) tell the story of her first year away from home.</p>
        미나가 파란 상자에 간직한 엽서들은 집을 떠나 보낸 첫해의 이야기를 들려줍니다. 관계절 안에서 keeps의 주어는 Mina입니다.</li>
      <li><strong>One → has begun</strong><p lang="en">One (of the trees planted by the students who joined the project last spring) has begun to flower.</p>
        지난봄에 프로젝트에 참여한 학생들이 심은 나무 중 한 그루에 꽃이 피기 시작했습니다. planted는 trees를 꾸미고, who joined는 학생들을 설명합니다. 나무 한 그루가 주어라서 has를 씁니다.</li>
      </ol>`,
    recap: '세 번째 문장에서 One of the trees를 Two of the trees로 바꾸면 has begun은 have begun으로 달라집니다.',
  },
  'sample-blank': {
    label: '02　READING',
    practice: `<p>다음 글의 빈칸에 들어갈 말로 가장 적절한 것을 고르세요. 보기를 읽기 전 마지막 문장을 우리말로 먼저 완성해 보세요.</p>
      <blockquote lang="en">At the local library, a volunteer wanted to know which seats visitors preferred. For a week, she counted the readers in each room at noon. The sunny room was always full, while the smaller room across the hall was almost empty. She was about to recommend adding more windows when she noticed a sign on the smaller room’s door. It said the room was reserved for staff until one. She repeated her count in the afternoon, when both rooms were open, and found the readers evenly distributed. Before using a choice as evidence of a preference, it helps to check ________.</blockquote>
      <div class="line"></div>
      <ol lang="en" class="choices">
        <li>how often the staff rearrange the chairs</li><li>whether the readers usually visit at noon</li>
        <li>which options were actually available</li><li>how much light each window lets in</li>
        <li>why readers prefer to work in smaller groups</li>
      </ol>`,
    check: '정오와 오후 사이에 바뀐 조건에 밑줄을 그어 보세요.',
    key: `<h3 lang="en">③ which options were actually available</h3>
      <p>관찰된 선택을 선호의 증거로 삼기 전에 실제로 어떤 선택지가 열려 있었는지 확인해야 한다는 뜻입니다.</p>
      <h3>관찰을 두 번 한 이유</h3>
      <p><strong>정오</strong>　작은 방은 오후 한 시까지 직원 전용이었습니다. 독자들은 그 방을 고를 수 없었습니다.</p>
      <p><strong>오후</strong>　두 방이 모두 열리자 독자 수가 고르게 나뉘었습니다. 햇볕을 선호한다는 첫 추측에는 근거가 부족합니다.</p>
      <h3>선택지 점검</h3>
      <p>① 의자 재배치와 ⑤ 소규모 집단 선호는 글에서 확인되지 않습니다. ② 방문 빈도는 두 방의 이용 가능 여부를 설명하지 못합니다. ④ 채광은 처음에 떠올렸던 가설입니다. 새로운 관찰을 반영한 결론은 ③입니다.</p>`,
    recap: 'when both rooms were open을 가리면 두 번째 관찰이 왜 중요한지 설명하기 어렵습니다. 이 구절을 직접 옮겨 쓰세요.',
  },
  'sample-order': {
    label: '03　READING',
    practice: `<p>주어진 글 다음에 이어질 세 단락을 순서대로 배열하세요. 각 단락의 첫 문장에서 앞부분을 가리키는 표현을 찾아보세요.</p>
      <blockquote lang="en">A school gardener wondered why seeds planted near the wall took longer to sprout. She suspected that the wall kept the soil too cool.</blockquote>
      <p lang="en"><strong>(A)</strong> This small difference in temperature seemed unlikely to explain a delay of several days. So she checked another factor and found that the soil near the wall was much drier.</p>
      <p lang="en"><strong>(B)</strong> To test that idea, she placed one thermometer near the wall and another in the middle of the garden. Over the next week, their readings differed by less than half a degree.</p>
      <p lang="en"><strong>(C)</strong> To find out whether the lack of water mattered, she planted a second batch of seeds and kept the two areas equally moist. This time the seeds sprouted on the same day.</p>
      <h3>순서와 근거</h3><div class="line"></div><div class="line"></div>`,
    check: 'another factor가 등장하기 전에 어떤 요인을 먼저 조사했나요?',
    key: `<h3>주어진 글 → B → A → C</h3>
      <p><strong>주어진 글 → B</strong>　that idea는 벽 때문에 흙이 너무 차가워졌다는 첫 추측입니다. 이 추측을 시험하려고 두 곳에 온도계를 놓습니다.</p>
      <p><strong>B → A</strong>　B의 less than half a degree를 A가 This small difference in temperature로 바꾸어 말합니다. 온도 차가 작자 다른 요인을 살펴보고 벽 근처의 흙이 더 건조하다는 점을 발견합니다.</p>
      <p><strong>A → C</strong>　much drier가 the lack of water로 이어집니다. 두 곳의 수분을 비슷하게 유지했더니 새로 심은 씨앗이 같은 날 싹을 틔웁니다.</p>
      <h3>처음과 마지막 실험 비교하기</h3>
      <p>처음에는 온도를 측정했습니다. 마지막에는 흙의 수분을 직접 조절했습니다. 각각의 행동에 밑줄을 긋고, 관찰한 결과를 옆에 적어 보세요.</p>`,
    recap: '앞 문장의 어떤 구절을 가리키는지 연결할 수 있다면, 지시어와 반복 표현을 순서의 근거로 사용할 수 있어요.',
  },
}

function worksheet(title: string, sheet: (typeof sheets)[keyof typeof sheets]) {
  return `<!doctype html>
<html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>추지혜 영어 · ${title} · 예시</title>
<style>
  *{box-sizing:border-box}
  body{margin:0;color:#0c2441;background:#f4f6f9;font:16px/1.75 "Malgun Gothic",sans-serif;word-break:keep-all;overflow-wrap:anywhere}
  article{max-width:210mm;margin:24px auto;padding:clamp(20px,6vw,17mm);background:white}
  header,footer{display:flex;flex-wrap:wrap;justify-content:space-between;gap:8px;font-size:13px;color:#1548ac;font-weight:bold}
  header{border-bottom:2px solid;padding-bottom:12px}
  footer{border-top:1px solid #cbd6e3;padding-top:12px;margin-top:30px}
  h1,h2{font-size:26px;line-height:1.4;letter-spacing:-.04em;margin:24px 0 12px}
  h3{font-size:18px;margin:26px 0 8px}
  [lang=en]{font:19px/1.6 Georgia,serif;word-break:normal}
  ol{padding-left:1.5em}li{margin-bottom:22px;padding-left:4px}.choices li{margin:2px 0}
  blockquote{margin:18px 0;padding:0 0 0 14px;border-left:3px solid #1548ac}
  strong,li::marker{color:#1548ac}
  .line{height:2em;border-bottom:1px solid #bcc8d8}
  aside{border-top:1px solid #bcc8d8;padding-top:12px;margin:20px 0;font-size:14px}
  @page{size:A4;margin:17mm}
  @media print{body{background:white;font-size:11pt}article{padding:0;margin:0}article+article{break-before:page}[lang=en]{font-size:13pt}li,aside{break-inside:avoid}}
</style></head><body>
<article><header><span>추지혜 영어 · 예시 자료</span><span>${sheet.label}</span></header>
  <h1>${title}</h1>${sheet.practice}<aside>${sheet.check}</aside>
  <footer><span>이름 __________________</span><span>01　연습</span></footer>
</article>
<article><header><span>추지혜 영어 · 예시 자료</span><span>${sheet.label}</span></header>
  <h2>정답과 해설</h2>${sheet.key}<aside>${sheet.recap}</aside>
  <footer><span>${title}</span><span>02　해설</span></footer>
</article>
</body></html>`
}

function csv(rows: string[][]) {
  // Excel에서 한글이 깨지지 않도록 UTF-8 BOM과 CRLF를 사용한다.
  return '\uFEFF' + rows.map(row => row.map(value => '"' + value.replaceAll('"', '""') + '"').join(',')).join('\r\n') + '\r\n'
}

function table(file: string) {
  if (file === 'sample-vocab') return csv([
    ['추지혜 영어 예시 단어', '뜻 1', '예문 1', '뜻 2', '예문 2', '직접 찾은 표현'],
    ['address', '주소', 'Write your address on the card.', '다루다', 'The report addresses the housing problem.', ''],
    ['claim', '주장하다', 'They claim the new route is faster.', '찾아가다', 'You can claim your bags at the desk.', ''],
    ['fine', '미세한', 'A fine layer of dust covered the desk.', '벌금', 'She paid a fine for parking there.', ''],
    ['issue', '쟁점', 'Cost is a key issue in this debate.', '발급하다', 'The office issued a new pass.', ''],
    ['match', '경기', 'The match ended in a draw.', '일치하다', 'His description matches the photo.', ''],
    ['novel', '소설', 'I finished the novel on the train.', '참신한', 'They found a novel use for old maps.', ''],
    ['object', '물체', 'A bright object appeared in the sky.', '반대하다', 'Several neighbors objected to the plan.', ''],
    ['volume', '음량', 'Please turn down the volume.', '부피', 'The gas expanded to twice its original volume.', ''],
  ])
  if (file === 'sample-review') return csv([
    ['추지혜 영어 예시 기록', '날짜', '교재 및 문항', '유형', '처음 고른 답', '정답', '놓친 단서', '다음 날 점검', '일주일 뒤 점검'],
    ['작성 예시', '1월 4일', '자료실 빈칸 연습지', '빈칸', '④', '③', 'when both rooms were open', '두 방의 개방 시간 확인', '선택지를 가리고 결론 설명'],
    ...Array.from({ length: 7 }, (_, i) => ['기록 ' + (i + 1), '', '', '', '', '', '', '', '']),
  ])
  const items: Item[] = sample.blocks
  const classes = items.filter(item => item.section === 'schedule')
  return csv([
    ['추지혜 영어 시안용 시간표', '지역', '학원', '반', '요일', '시간', '개강일', '모집 상태'],
    ...classes.map(({ title, fields = {} }) => {
      const school = items.find(item => item.id === fields.academy)
      return ['가상 일정', school?.fields?.area || '', school?.title || '', title, fields.day, fields.time, fields.start, fields.status]
    }),
  ])
}

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  if (process.env.NODE_ENV !== 'development') return new Response(null, { status: 404 })
  const { id } = await params
  const resource = sampleResources.find(item => item.fields?.file === id)
  if (!resource?.fields) return new Response(null, { status: 404 })

  const sheet = sheets[id as keyof typeof sheets]
  const body = sheet ? worksheet(resource.title, sheet) : table(id)
  const filename = encodeURIComponent(resource.fields.filename)
  return new Response(body, {
    headers: {
      'Content-Type': sheet ? 'text/html; charset=utf-8' : 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="${id}.${sheet ? 'html' : 'csv'}"; filename*=UTF-8''${filename}`,
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'",
      'Cache-Control': 'no-store',
    },
  })
}
