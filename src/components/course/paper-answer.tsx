import { ActionControl } from '@/components/ui/interaction'
import { Input } from '@/components/ui/input'
import { splitChoiceSentence } from '@/lib/vocab-example-blank'

export type PaperItem = {
  id: string
  test_number: number
  prompt_text?: string | null
  prompt_source?: string | null
}

export function paperPart(item: PaperItem) {
  switch (item.prompt_source) {
    case 'example_choice': return '문장 속 알맞은 단어 선택'
    case 'example': return '영어 빈칸 채우기'
    case 'example_meaning': return '괄호 안 단어의 뜻 쓰기'
    default: return '단어 뜻 쓰기'
  }
}

export function choiceOf(item: PaperItem) {
  return item.prompt_source === 'example_choice' ? splitChoiceSentence(item.prompt_text ?? '') : null
}

export function PaperAnswer({ item, value, change, next }: {
  item: PaperItem
  value: string
  change: (value: string) => void
  next: () => void
}) {
  const text = item.prompt_text ?? ''
  const choice = choiceOf(item)
  const number = item.test_number + '번'
  const english = item.prompt_source === 'example' || item.prompt_source === 'example_choice'
  const blank = english && !choice && text.split(/_{3,}/)
  const target = item.prompt_source==='example_meaning' && text.match(/\(([^()]+)\)/)?.[1]
  const input = <Input type="text" aria-label={number+' 답안'} maxLength={200} autoComplete="off"
    spellCheck={false} autoCapitalize="none" autoCorrect="off" enterKeyHint="next"
    placeholder={english?'영어 답안':'한글 뜻'} value={value} onChange={e=>change(e.target.value)}
    onKeyDown={e=>{
      if(e.key==='Enter' && !e.nativeEvent.isComposing){e.preventDefault();next()}
    }}
    className={'min-h-11 min-w-0 rounded-xl border bg-secondary px-3 text-base focus-visible:outline-2 focus-visible:outline-primary '+
      (blank && blank.length===2?'mx-1 my-1 w-32 max-w-full align-middle':'w-full')}/>
  return <div className="flex min-w-0 items-baseline gap-2 py-1.5">
    <span className="w-6 shrink-0 text-center text-sm font-semibold tabular-nums text-muted-foreground">{item.test_number}</span>
    {choice ? <div role="group" aria-label={number+' 답안'} className="min-w-0 flex-1 break-words leading-7">
      {choice.before}
      <span className="my-1 inline-flex max-w-full gap-0.5 rounded-xl bg-secondary p-0.5 align-middle">
        {choice.options.map((word,index)=><ActionControl key={index} type="button" aria-pressed={value===word}
          onClick={()=>change(value===word?'':word)}
          className="min-h-11 min-w-11 rounded-[10px] px-2.5 font-semibold text-muted-foreground [overflow-wrap:anywhere] aria-pressed:bg-primary aria-pressed:text-primary-foreground aria-pressed:underline aria-pressed:underline-offset-4">
          {word}
        </ActionControl>)}
      </span>
      {choice.after}
    </div> : blank && blank.length===2 ? <div className="min-w-0 flex-1 break-words leading-7">
      {blank[0]}{input}{blank[1]}
    </div> : target ? <div className="min-w-0 flex-1">
      <div className="grid grid-cols-2 items-center gap-2">
        <strong className="[overflow-wrap:anywhere]">{target}</strong>{input}
      </div>
      <details className="group">
        <summary className="min-h-11 cursor-pointer py-2.5 text-sm text-muted-foreground">
          <span className="group-open:hidden">예문 보기</span><span className="hidden group-open:inline">예문 접기</span>
        </summary>
        <p className="break-words pb-2 leading-7">{text}</p>
      </details>
    </div> : item.prompt_source==='example_meaning' || english ?
      <div className="grid min-w-0 flex-1 gap-2">
        <p className="break-words leading-7">{text.split(/(\([^()]+\))/).map((part,i)=>
          i%2 ? <strong key={i} className="text-primary">{part}</strong> : part)}</p>
        {input}
      </div> : <div className="grid min-w-0 flex-1 grid-cols-[minmax(0,2fr)_minmax(0,3fr)] items-center gap-2">
        <span className="font-semibold [overflow-wrap:anywhere]">{text}</span>{input}
      </div>}
  </div>
}
