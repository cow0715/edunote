import {it,expect} from 'vitest'
import {zipSync,strToU8} from 'fflate'
import {inspectExam} from '@/lib/exam-upload'

const manifest={format:'chu-typeset-export',version:1,material:{kind:'half_mock',name:'A',title:'하프 1회'},items:
  Array.from({length:12},(_,i)=>({seat:i+1,question_type:'topic',answer:'1',points:2,layout:[{t:'stem',html:'지문'}],
    explanation:{unit:String(i+1),answer:['①'],text:'해설'}}))}
it('previews one exam and excludes unrelated files',async()=>{
  const data=strToU8(JSON.stringify(manifest))
  const zip=new File([new Uint8Array(zipSync({'A/data.json':data,'A/note.pdf':data}))],'exam.zip')
  const preview=await inspectExam([zip])
  expect(preview).toMatchObject({count:12,points:24,title:'하프 1회',types:12})
  expect(Array.from(preview.body.keys())).toEqual(['manifest'])
  const file=new File([JSON.stringify(manifest)],'data.json')
  expect((await inspectExam([file])).count).toBe(12)
  await expect(inspectExam([file,file])).rejects.toThrow('회차 하나')
  await expect(inspectExam([new File(['{}'],'questions.json')])).rejects.toThrow('data.json')
})
