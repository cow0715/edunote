import { PACKAGE_BYTE_LIMIT, parseCoursePackage } from './course-package'

type Source={path:string;file:File}
export async function inspectExam(files:File[]){
  let sources:Source[]=files.map(file=>({file,path:file.webkitRelativePath||file.name}))
  if(files.length===1&&/\.zip$/i.test(files[0].name)){
    if(files[0].size>32*1024*1024)throw Error('ZIP이 32MB를 넘어요. 압축을 풀어 회차 폴더를 선택하세요.')
    const {Unzip,UnzipInflate}=await import('fflate')
    sources=[]
    let total=0
    const archive=new Unzip(entry=>{
      if(!/(^|\/)data\.json$|\.svg$/i.test(entry.name)||entry.name.startsWith('__MACOSX/'))return
      if(entry.name.split('/').includes('..')||entry.name.startsWith('/')||sources.some(s=>s.path===entry.name))throw Error('ZIP 안의 파일 경로를 확인해 주세요.')
      const parts:ArrayBuffer[]=[]
      entry.ondata=(error,chunk,final)=>{
        if(error)throw error
        total+=chunk.length
        if(total>PACKAGE_BYTE_LIMIT)throw Error('문항과 도표는 합계 4MB까지 가능해요.')
        parts.push(new Uint8Array(chunk).buffer)
        if(final)sources.push({path:entry.name,file:new File(parts,entry.name.split('/').pop()!)})
      }
      entry.start()
    })
    archive.register(UnzipInflate)
    const bytes=new Uint8Array(await files[0].arrayBuffer())
    for(let i=0;i<bytes.length;i+=8192)archive.push(bytes.subarray(i,i+8192),i+8192>=bytes.length)
  }
  const manifests=sources.filter(s=>s.file.name==='data.json')
  if(manifests.length!==1)throw Error('회차 하나만 선택해 주세요. 안에 data.json 파일이 하나 있어야 해요.')
  const {file,path}=manifests[0]
  if(file.size>PACKAGE_BYTE_LIMIT)throw Error('data.json은 4MB까지 가능해요.')
  const course=parseCoursePackage(JSON.parse(await file.text()))
  const root=path.slice(0,-file.name.length)
  const body=new FormData()
  body.set('manifest',file)
  let bytes=file.size
  for(const figure of course.figures){
    const asset=sources.find(s=>s.path===root+figure&&s.file.name.endsWith('.svg'))
    if(!asset)throw Error('도표가 필요해요. data.json 대신 도표가 포함된 ZIP 또는 회차 폴더를 선택하세요.')
    bytes+=asset.file.size
    if(bytes>PACKAGE_BYTE_LIMIT)throw Error('문항과 도표는 합계 4MB까지 가능해요.')
    body.set('asset:'+figure,asset.file)
  }
  return {body,title:course.material.title,count:course.keys.length,points:course.keys.reduce((n,k)=>n+k.points,0),
    types:course.keys.filter(k=>k.type?.trim()).length,figures:course.figures.length,warnings:course.warnings}
}
