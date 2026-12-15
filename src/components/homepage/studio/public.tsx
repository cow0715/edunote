import { createRoot } from 'react-dom/client'
import { flatten, hydrate, imageBucket, isFile, isAsset, toPublic, type Document, type Images } from './model'
import { readAskStatus } from './ask-status'
import { onSiteReturn } from './public-refresh'
import { Site, type Answer, type AskStatus } from './site'

const endpoint = process.env.HOMEPAGE_REST_URL!
const headers = { apikey: process.env.HOMEPAGE_PUBLISHABLE_KEY! }
// The same object can move from public to class-only without its path changing.
const publicRead = { headers, credentials: 'omit', cache: 'no-store' } as const

async function read<T>(query: string): Promise<T | undefined> {
  const response = await fetch(endpoint + query, publicRead)
  if (!response.ok) throw new Error('read failed')
  const rows: T[] = await response.json()
  return rows[0]
}

async function start() {
  const query = '/homepage_document?kind=eq.public&limit=1&select='
  const row = await read<{body: Document; revision: string}>(query + 'body,revision')
  // A notice can be withdrawn while this page is in the browser's back/forward cache.
  // Only re-fetch the full document and its images if its published revision changed.
  function checkRevision() {
    void read<{revision: string}>(query + 'revision').then(current => {
      if (current?.revision !== row?.revision) location.reload()
    }, () => { /* Keep the last public page during a network outage. */ })
  }
  if (!row?.body.blocks.length) {
    onSiteReturn(checkRevision)
    document.getElementById('notice')!.textContent = '새 강의 안내를 준비하고 있습니다.'
    return
  }
  const doc = toPublic(hydrate(row.body))
  const images: Images = { portrait:'/portrait.webp', lesson:'/lesson.webp', 'book-syntax':'/collection.webp', 'book-reading':'/collection.webp', 'book-final':'/collection.webp', syntax: '/syntax.webp', collection: '/collection.webp' }
  const ids = [...new Set(flatten(doc).blocks.map(b => b.image).filter(id => isAsset(id) || isFile(id)))]
  document.title = doc.brand + ' | 수능 영어 강의 안내'
  const root = createRoot(document.getElementById('homepage-root')!)
  let failed = false
  const examples:Answer[] = doc.blocks.some(b=>b.image==='portrait') ? [{"id":"qa-level","category":"수업","title":"[예시] 긴 문장을 거의 못 읽는데 수업을 따라갈 수 있을까요?","body":"단어는 아는데 한 문장이 세 줄만 넘어가도 앞에서 읽은 걸 잊어버려요. 구문 공부를 따로 하고 들어가야 할까요?","answer":"겨울반 첫 시간에 바로 그런 문장을 다뤄요. 수식어를 가리고 주어와 동사부터 찾습니다. 자료실의 구문 연습지 첫 문제를 풀어 보면 어떤 수업인지 감이 올 거예요."},{"id":"qa-classes","category":"수업","title":"[예시] 대치 월요반이랑 목동 토요반 진도가 같나요?","body":"평일에는 대치에서, 주말에는 목동에서 들을 수 있어서 어느 반으로 갈지 고민이에요.","answer":"네, 두 반 모두 같은 주에 같은 단원을 배워요. 교재도 같으니 다니기 편한 요일로 고르세요."},{"id":"qa-book","category":"교재","title":"[예시] 겨울반 교재는 세 권 다 사야 하나요?","body":"커리큘럼에 Syntax, Reading, Final이 있던데 처음부터 다 필요한가요?","answer":"1월부터 3월까지는 Syntax 한 권만 써요. Reading과 Final은 해당 수업이 시작할 때 안내합니다."},{"id":"qa-blank","category":"학습","title":"[예시] 빈칸 문제에서 보기 두 개가 다 맞아 보여요","body":"둘 다 지문에 나온 단어가 들어 있어서 자꾸 헷갈려요. 마지막엔 뭘 보고 골라야 하나요?","answer":"두 보기가 어디서 달라지는지 표시해 보세요. 글에는 some students라고 했는데 한쪽 보기만 all students라면, 글에 없던 ‘전부’라는 뜻이 들어갔죠. 이렇게 범위를 바꾼 단어가 있는지 확인해 보세요."},{"id":"qa-order","category":"학습","title":"[예시] However 앞에는 어떤 문단이 와야 해요?","body":"순서 문제에서 However를 찾아도 나머지 두 문단 중에 뭐가 앞에 와야 할지 모르겠어요.","answer":"However 뒤에 “실제로는 시간이 더 걸렸다”가 나온다고 해 볼게요. 그럼 앞에 “시간이 줄어들 거라고 예상했다”가 오면 자연스럽겠죠? 이렇게 앞뒤에서 무엇이 달라졌는지 짝을 지어 보세요."},{"id":"qa-work","category":"수업","title":"[예시] 내신 기간에도 수능 진도가 계속 나가나요?","body":"학교마다 시험 범위가 다른데 시험 기간에는 어떤 수업을 하는지 궁금해요.","answer":"시험 기간에도 같은 진도로 수능 기출을 풉니다. 학교별 시험 범위는 따로 다루지 않아요."},{"id":"qa-material","category":"기타","title":"[예시] 연습지에서 문제만 인쇄할 수 있나요?","body":"정답이랑 해설은 나중에 보고 싶어요.","answer":"인쇄할 때 페이지 범위에 1만 입력하세요. 미리보기에서 문제만 나오는지 확인하고 인쇄하면 돼요."},{"id":"qa-reading","category":"교재","title":"[예시] 독해 교재에는 어떤 문제가 실려 있나요?","body":"한 회씩 시간을 재고 푸는 모의고사인지, 유형별로 묶인 문제집인지 궁금합니다.","answer":"Reading은 빈칸, 순서, 삽입처럼 유형별로 기출을 묶은 교재예요. 한 회씩 시간을 재는 연습은 Final에서 합니다."},{"id":"qa-timing","category":"학습","title":"[예시] 지금부터 시간을 재고 풀어야 할까요?","body":"시간을 재기 시작하니까 지문도 다 못 읽고 답부터 골라요.","answer":"우선 시간제한 없이 한 문제를 풀어 보세요. 지문을 다 읽었을 때와 답을 골랐을 때 시간을 각각 적으면, 읽는 데 오래 걸리는지 보기를 비교하는 데 오래 걸리는지 알 수 있어요."}] : []
  let answers:Answer[]=[]
  let askStatus: AskStatus = 'offline'
  let qaError=false
  let loading=true
  async function download(file:string,title:string) {
    if(!/^[a-f0-9-]{36}[.](pdf|mp3)$/.test(file)) throw new Error()
    const response=await fetch(new URL('/storage/v1/object/authenticated/homepage-files/'+file,endpoint),publicRead)
    if(!response.ok)throw new Error()
    const a=document.createElement('a')
    a.href=URL.createObjectURL(await response.blob())
    a.download=title||file
    a.click()
    setTimeout(()=>URL.revokeObjectURL(a.href),30000)
  }
  const draw = () => root.render(<Site doc={doc} images={{...images}} failed={failed} answers={answers.length ? answers : examples} download={download} qaError={qaError} loading={loading} askStatus={askStatus} />)
  // On returning from a withdrawal, never restore an old public answer from the page cache.
  let request:AbortController | undefined
  async function refreshAnswers(){
    request?.abort()
    const controller=new AbortController()
    request=controller
    answers=[]
    // The previous tab state may predate a pause in new questions.
    askStatus='offline'
    loading=true
    qaError=false
    draw()
    // Public answers and media must remain available even if the app is offline.
    void readAskStatus(process.env.HOMEPAGE_ASK_STATUS_URL!).then(status => {
      if (!controller.signal.aborted && status !== askStatus) {
        askStatus = status
        draw()
      }
    })
    try {
      const response=await fetch(endpoint+'/rpc/homepage_answers',{
        ...publicRead, signal:controller.signal,
      })
      if(!response.ok)throw new Error()
      const current=await response.json()
      if(!Array.isArray(current))throw new Error()
      if (!controller.signal.aborted) answers=current
    } catch {
      if (!controller.signal.aborted) qaError=true
    } finally {
      if (!controller.signal.aborted) {loading=false;draw()}
    }
  }
  onSiteReturn(() => {
    checkRevision()
    void refreshAnswers()
  })
  void refreshAnswers()
  await Promise.all(ids.map(async id => {
    try {
      if (isFile(id)) {
        const url = new URL('/storage/v1/object/authenticated/' + imageBucket + '/' + id, endpoint)
        const response = await fetch(url, publicRead)
        if (!response.ok) throw new Error('image unavailable')
        const blob = await response.blob()
        if (blob.type !== 'image/webp') throw new Error('invalid image')
        images[id] = URL.createObjectURL(blob)
      } else {
        const item = await read<{data:string}>('/homepage_media?id=eq.' + id + '&select=data')
        if (item?.data.startsWith('data:image/webp;base64,')) images[id] = item.data
        else failed = true
      }
    } catch { failed = true }
    draw()
  }))
}
start().catch(() => {
  document.getElementById('notice')!.textContent = '강의 안내를 불러오지 못했습니다. 잠시 후 새로고침해 주세요.'
})
