import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  autoNotice, markRead, noticeFingerprint, resourceWeek, wasRead, type NoticeInfo,
} from '@/components/course/board-preferences'

const notice: NoticeInfo = {
  id: 'winter', title: '보강 일정', category: '필독', date: '2026-12-23',
  text: '강의실 변경', link: 'https://example.com', pinned: true,
  file: {name: '시간표.pdf', type: 'pdf'}, images: [{asset: 'image-0', alt: '보강 시간표'}],
}

afterEach(() => { vi.unstubAllGlobals() })

describe('자료 주차', () => {
  it('분류·제목·파일명에서 명시한 주차만 읽고 중복 표기는 허용한다', () => {
    expect(resourceWeek({...notice, category: '제 1주차'})).toBe(1)
    expect(resourceWeek({...notice, title: '[3 주차] 12월 모의고사'})).toBe(3)
    expect(resourceWeek({...notice, file: {name: '단어_Week 02.pdf', type: 'pdf'}})).toBe(2)
    expect(resourceWeek({...notice, title: '제4주차', category: 'WEEK4'})).toBe(4)
  })

  it('범위, 충돌, 회차나 날짜만 있는 경우에는 주차를 추측하지 않는다', () => {
    for (const title of ['12월 3일 2회차', 'Day 1', '1~3주차', 'Week 1-3', '1주차 / 2주차', '0주차', 'midweek 2']) {
      expect(resourceWeek({...notice, title})).toBeNull()
    }
    expect(resourceWeek({...notice, category: '3주차', file: {name: 'Week 2.mp3', type: 'mp3'}})).toBeNull()
  })
})

it('고정한 필독·중요 공지만 자동으로 연다', () => {
  expect(autoNotice(notice)).toBe(true)
  expect(autoNotice({...notice, category: ' 중요 '})).toBe(true)
  expect(autoNotice({...notice, pinned: false})).toBe(false)
  for (const category of ['', '필독 공지', '중요사항', '필독/중요']) {
    expect(autoNotice({...notice, category})).toBe(false)
  }
})

describe('공지 읽음 표시', () => {
  it('같은 내용은 동일한 값이며 사용자나 공지 내용이 바뀌면 달라진다', async () => {
    const hash = await noticeFingerprint(notice, 'reader-a')
    expect(hash).toMatch(/^[a-f0-9]{32}$/)
    expect(await noticeFingerprint({...notice, file: {type: 'pdf', name: '시간표.pdf'}}, 'reader-a')).toBe(hash)
    expect(await noticeFingerprint(notice, 'reader-b')).not.toBe(hash)
    for (const edit of [
      {id: 'spring'}, {title: '휴강'}, {category: '중요'}, {text: '변경'}, {date: '2026-12-25'},
      {link: ''}, {pinned: false}, {file: null}, {images: [{asset: 'image-0', alt: '다른 사진'}]},
    ]) {
      expect(await noticeFingerprint({...notice, ...edit}, 'reader-a')).not.toBe(hash)
    }
  })

  it('사용자 구분이나 안전한 해시 계산이 불가능하면 읽음 처리하지 않는다', async () => {
    expect(await noticeFingerprint(notice, '')).toBe('')
    vi.stubGlobal('crypto', undefined)
    expect(await noticeFingerprint(notice, 'reader-a')).toBe('')
    expect(wasRead('')).toBe(false)
  })

  it('저장 키 하나에 중복 없이 최근 150개의 해시만 보관한다', async () => {
    const store = new Map<string, string>()
    vi.stubGlobal('window', {localStorage: {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => store.set(key, value),
    }})
    const first = await noticeFingerprint(notice, 'reader-a')
    const rest = Array.from({length: 150}, (_, i) => i.toString(16).padStart(32, '0'))
    markRead(first)
    rest.slice(0, 149).forEach(markRead)
    markRead(first)
    markRead(rest[149])
    markRead(notice.title)
    markRead('')
    expect(wasRead(first)).toBe(true)
    expect(wasRead(rest[0])).toBe(false)
    expect(store.size).toBe(1)
    const [[key, raw]] = store
    expect(key).not.toContain('reader-a')
    expect(JSON.parse(raw)).toEqual([...rest.slice(1, 149), first, rest[149]])
  })

  it('잘못된 저장값과 차단된 브라우저 저장소를 허용한다', () => {
    const hash = 'a'.repeat(32)
    vi.stubGlobal('window', {localStorage: {
      getItem: () => 'malformed',
      setItem: () => { throw new Error('quota exceeded') },
    }})
    expect(wasRead(hash)).toBe(false)
    expect(() => markRead(hash)).not.toThrow()
    vi.stubGlobal('window', {get localStorage() { throw new Error('blocked') }})
    expect(wasRead(hash)).toBe(false)
    expect(() => markRead(hash)).not.toThrow()
  })
})
