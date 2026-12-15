import { describe, expect, it } from 'vitest'
import { record, restored, travel, type Timeline } from '@/components/homepage/studio/changes'
import { starter } from '@/components/homepage/studio/model'

describe('homepage recovery', () => {
  const empty: Timeline = {past:[],future:[]}
  const a = starter()
  const b = {...a,brand:'b'}
  const c = {...a,brand:'c'}
  it('merges typing, supports redo and discards redo on a new edit', () => {
    const t = record(record(empty,a),b,true)
    const undo = travel(t,c,false)!
    expect(undo.doc).toBe(a)
    expect(travel(undo.timeline,a,true)?.doc).toBe(c)
    expect(travel(record(undo.timeline,a),b,true)).toBeUndefined()
    expect(travel(empty,a,false)).toBeUndefined()
  })
  it('keeps the most recent 50 states', () => {
    let t = empty
    for(let n=0;n<60;n++) t = record(t,{...a,brand:String(n)})
    expect(t.past).toHaveLength(50)
    expect(t.past[0].brand).toBe('10')
  })
  it('restores a public snapshot without publishing private blocks or duplicating ids', () => {
    const hidden = {...a.blocks[0],title:'비공개',visible:false}
    const doc = restored({...a,blocks:[hidden]},b)
    expect(doc.blocks.at(-1)).toMatchObject({title:'비공개',visible:false})
    expect(doc.blocks.at(-1)?.id).not.toBe(hidden.id)
    expect(doc.blocks.filter(block=>block.visible)).toEqual(b.blocks.filter(block=>block.id!=='news'))
    expect(b.blocks).toHaveLength(5)
  })
})
