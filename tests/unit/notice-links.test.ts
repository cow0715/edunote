import {youtubeLink,directLink} from '@/lib/talk-destinations'
import {it,expect} from 'vitest'
import {noticePath,readNotice,noticeTab,withNotice} from '@/lib/notice-links'
import {kinds} from '@/lib/notice-center'
const id='01234567-1234-1234-1234-123456789abc'
it('keeps guardian links on the selected read-only report',()=>{
  for(const kind of kinds){
    expect(noticePath(kind,id,id)).toBe('/share/'+id+'?notice='+kind+'~'+id)
    expect(noticePath(kind,id)).toBe('/course?notice='+kind+'~'+id)
  }
  expect(noticeTab('check',true)).toBe('score')
  expect(noticeTab('check',false)).toBe('lessons')
  expect(noticeTab('absent',true)).toBe('attendance')
  expect(noticeTab('weekly',true)).toBe('home')
})
it('never accepts arbitrary redirect paths or injected parameters',()=>{
  for(const v of ['//bad.example','vocab~no','mock&login=a','absent~'+id+'~'+id,'constructor',null]){
    expect(readNotice(v)).toBeUndefined()
    expect(withNotice('/course',v)).toBe('/course')
  }
  expect(withNotice('/course?login=retry','mock')).toBe('/course?login=retry&notice=mock')
})

it('uses only a valid YouTube video ID for the weekly link',()=>{
  for(const url of ['https://youtu.be/abcdefghijk?t=8','https://www.youtube.com/watch?v=abcdefghijk','https://m.youtube.com/shorts/abcdefghijk']){
    expect(youtubeLink(url)).toBe('https://www.youtube.com/watch?v=abcdefghijk')
  }
  for(const url of ['https://youtube.com.example/watch?v=abcdefghijk','https://youtu.be/no','http://youtu.be/abcdefghijk'])expect(youtubeLink(url)).toBeUndefined()
  expect(directLink('javascript:alert(1)')).toBeUndefined()
  expect(directLink('https://example.com')).toBe('https://example.com')
})
