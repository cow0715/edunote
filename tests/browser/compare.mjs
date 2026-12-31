import { mkdir, readFile, writeFile } from 'node:fs/promises'

const directory='tests/browser/baselines'
const updating=process.argv.includes('--update')
if(updating) await mkdir(directory,{recursive:true})

export async function compare(page,name,actual,results){
  const file=directory+'/'+name+'.png'
  if(updating && (!process.argv.includes('--notification-only')||/-notification(?:-overview|-history|-panel)?$/.test(name)) && (!process.argv.includes('--policy-only') || name.endsWith('-policy')) && (!process.argv.includes('--roles-only') || /-(roles|checklist)$/.test(name))){
    await writeFile(file,actual)
    return
  }
  const expected=await readFile(file)
  if(expected.equals(actual))return
  const result=await page.evaluate(async pair=>{
    async function pixels(data){
      const image=new Image()
      image.src='data:image/png;base64,'+data
      await image.decode()
      const canvas=document.createElement('canvas')
      canvas.width=image.width
      canvas.height=image.height
      const ctx=canvas.getContext('2d')
      ctx.drawImage(image,0,0)
      return {canvas,ctx,frame:ctx.getImageData(0,0,image.width,image.height)}
    }
    const [{frame:base},{canvas,ctx,frame:current}]=await Promise.all(pair.map(pixels))
    const {width,height,data}=current
    if(base.width!==width||base.height!==height){
      return {error:base.width+'x'+base.height+' → '+width+'x'+height}
    }
    let changed=0, peak=0
    const blocks=new Map()
    for(let p=0;p<data.length;p+=4){
      const diff=Math.max(...[0,1,2].map(c=>Math.abs(data[p+c]-base.data[p+c])))
      if(diff<=32){data[p+3]=60;continue}
      changed++
      const block=Math.floor(p/4/width/96)*Math.ceil(width/96)+Math.floor((p/4%width)/96)
      const count=(blocks.get(block)||0)+1
      blocks.set(block,count)
      peak=Math.max(count,peak)
      data[p]=255; data[p+1]=0; data[p+2]=90
    }
    if(changed<=width*height*0.01&&peak<=920)return {}
    ctx.putImageData(current,0,0)
    return {error:changed+' pixels changed, peak block '+peak,diff:canvas.toDataURL().split(',')[1]}
  },[expected,actual].map(buffer=>buffer.toString('base64')))
  if(result.error){
    await writeFile(results+'/'+name+'-expected.png',expected)
    if(result.diff)await writeFile(results+'/'+name+'-diff.png',Buffer.from(result.diff,'base64'))
    return name+' '+result.error
  }
}
