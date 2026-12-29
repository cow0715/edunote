import { ActionControl, AlertMessage } from '@/components/ui/interaction'
import { postFiles, postLinks } from './post-media'
import { HomepageSelect } from '../homepage-select'
import { useState } from 'react'
import { Download } from 'lucide-react'
import { previewPosts, type ClassOption } from './audience'
import type { Item } from './catalog'
import { type Document, type Images } from './model'
import { Rich } from './rich'
import './board-preview.css'

type Props = {
  doc: Document
  images: Images
  classes: ClassOption[]
  error?: string
  download: (file: string, title: string) => Promise<void>
}

function Post({item, images, download}: Pick<Props, 'images'|'download'> & {item: Item}) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(false)
  const f = item.fields || {}
  const links = postLinks(item)
  async function getFile(f: {file:string; filename:string}) {
    setBusy(true)
    setError(false)
    try { await download(f.file, f.filename) }
    catch { setError(true) }
    finally { setBusy(false) }
  }
  return <details>
    <summary>
      <strong>{f.pin === 'yes' && <span>고정 </span>}{item.title}</strong>
      <small>{[f.category, f.date].filter(Boolean).join(' · ')}</small>
    </summary>
    {item.text && <p><Rich body={item}/></p>}
    {[{image: item.image, alt: item.alt}, ...(item.photos || [])].map(({image, alt}, i) =>
      // eslint-disable-next-line @next/next/no-img-element -- the editor holds local and private image data.
      image && images[image] && <img key={i} src={images[image]} alt={alt || item.title}/>)}
    {links.map((link,i) => <a key={i} href={link} target="_blank" rel="noopener noreferrer">관련 링크 {links.length > 1 && i+1} ↗</a>)}
    {postFiles(item).map(f => <ActionControl key={f.file} disabled={busy} onClick={() => getFile(f)}><Download size={16} aria-hidden/>{f.filename || '첨부파일'}</ActionControl>)}
    {error && <AlertMessage>첨부파일을 열 수 없습니다.</AlertMessage>}
  </details>
}

export function BoardPreview({ doc, images, classes, error, download }: Props) {
  const [classId, setClassId] = useState(classes[0]?.id || '')
  const [parent, setParent] = useState(false)
  const posts = previewPosts(doc, classId, parent)
    .sort((a,b) => Number(b.fields?.pin === 'yes') - Number(a.fields?.pin === 'yes') ||
      (b.fields?.date || '').localeCompare(a.fields?.date || ''))
  return <section className="hm-board-preview" aria-label="내 수업 게시물 미리보기">
    <div>
      <HomepageSelect label="미리 볼 반" value={classId} onChange={setClassId}
        options={[{value:'', label:'공통 글만'}, ...classes.map(c => ({value:c.id, label:c.name}))]}/>
      <HomepageSelect label="미리 볼 대상" value={parent ? 'parent' : 'student'} align="end"
        onChange={value => setParent(value === 'parent')}
        options={[{value:'student', label:'학생'}, {value:'parent', label:'학부모'}]}/>
    </div>
    {error && <AlertMessage>{error}</AlertMessage>}
    {(['notice','resource'] as const).map(key => {
      const rows = posts.filter(b => (b.section || 'notice') === key)
      return <section key={key}>
        <h3>{key === 'notice' ? '공지사항' : '자료실'} <small>{rows.length}건</small></h3>
        {rows.map(b => <Post key={b.id} item={b} images={images} download={download}/>)}
        {!rows.length && <p>표시할 글이 없습니다.</p>}
      </section>
    })}
  </section>
}
