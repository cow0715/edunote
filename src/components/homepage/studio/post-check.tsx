import { ActionControl } from '@/components/ui/interaction'
import { postFiles, postLinks } from './post-media'
import {useState} from 'react'
import {ArrowUpRight, Eye, LockKeyhole} from 'lucide-react'
import {HomepageSelect} from '../homepage-select'
import {audienceError,audienceOf,previewPosts,type ClassOption} from './audience'
import {exposure,isVideo} from './dashboard'

import type {Item} from './catalog'
import {seasonDocument,seasonFeed} from '../revision/season-feed'
import {Rich} from './rich'

export function SiteLinks(){
  const feed=seasonFeed(seasonDocument)
  return <section>
    <h2>운영 홈페이지</h2>
    <p className="hm-guide">현재 서비스의 연결 방식입니다. 링크를 누르면 실제 사이트가 새 탭에서 열립니다.</p>
    <h3>게시판에서 관리</h3>
    <p>공지·자료·영상은 게시할 때 반영됩니다.</p>
    <SitePages links={[['공지사항','notices'],['복습 영상','replay'],['자료실','resources']]}/>
    <h3>시즌별 고정 콘텐츠</h3>
    <p>홈페이지 배포본에 포함된 내용입니다. 내용을 바꾸려면 홈페이지를 다시 배포해야 합니다.</p>
    <SitePages links={[['메인 화면',''],['강사 소개','greeting'],['시간표·수강 문의','consult'],['출강 학원','academies'],['커리큘럼','curriculum'],['교재','books'],['수강 후기 '+feed.reviews.length+'건','reviews']]}/>
    <h3>홈페이지 고정 공지</h3>
    {feed.notices.map(n=><p key={n.id}>{n.title}</p>)}
  </section>
}
function SitePages({links}:{links:string[][]}){
  return <div className="hm-site-pages">{links.map(([text,path])=><a key={path} target="_blank" rel="noopener noreferrer" href={'https://chujihye.com/'+path}>{text}<ArrowUpRight aria-hidden size={16}/></a>)}</div>
}

type Role='방문자'|'학생'|'학부모'
export function PostCheck({item,classes,image,attachments=[]}:{item:Item;classes:ClassOption[];image?:string;attachments?:File[]}){
  const [role,select]=useState<Role>('방문자')
  const [picked,pick]=useState('')
  const audience=audienceOf(item)
  const target=audience.course==='classes'?classes.filter(c=>audience.classIds.includes(c.id)):[]
  const classId=classes.some(c=>c.id===picked)?picked:target[0]?.id??classes[0]?.id??''
  const candidate={...item,pending:false,visible:true}
  const error=audienceError(candidate,classes)
  const level=exposure(item)
  const web=role==='방문자'
  const allowed=web?audience.web:previewPosts({brand:'',channel:'',phones:'',blocks:[candidate]},classId,role==='학부모').length>0
  const files=[...postFiles(item).map(f=>f.filename), ...attachments.map(f=>f.name)]
  const links=postLinks(item)
  return <div className="hm-checkpost">
    <h3>④ 게시 전 확인</h3>
    <p>{error||[level==='public'?'누구나 본문과 첨부파일을 볼 수 있습니다.':level==='locked'?'홈페이지에는 제목과 잠금 표시만 보입니다.':'홈페이지에는 제목도 보이지 않습니다.',
      audience.course==='off'?'내 수업에는 게시되지 않습니다.':
      (audience.course==='all'?'전체 반':target.map(c=>c.name).join(', '))+' · '+(audience.parents?'학생과 학부모':'학생만')+' 열람 가능'].join(' ')}</p>
    <details>
      <summary><Eye size={16}/>게시 후 미리보기</summary>
      <div onChange={e=>e.stopPropagation()}>
        <div className="hm-roles" role="group" aria-label="미리보기 대상">
          {(['방문자','학생','학부모'] as const).map(r=><ActionControl key={r} type="button" aria-pressed={role===r} onClick={()=>select(r)}>{r}</ActionControl>)}
        </div>
        {!web&&classes.length>0&&<HomepageSelect label="미리 볼 반" value={classId} onChange={pick} options={classes.map(c=>({label:c.name,value:c.id}))}/>}
        <article aria-live="polite">
          {error?<p>{error}</p>:allowed?<><strong>{item.title||'제목 미입력'}</strong>
            {item.text&&<p><Rich body={item}/></p>}
            {/* eslint-disable-next-line @next/next/no-img-element -- local editor preview */}
            {image&&<img src={image} alt={item.alt||item.title}/>}
            {links.map((link,i)=><p key={i}>{isVideo(item)?'영상 보기':'링크 열기'} · {new URL(link).hostname}</p>)}
            {files.map((file,i)=><p key={i}>첨부파일 · {file}</p>)}
          </>:web&&level==='locked'?<><strong><LockKeyhole size={16}/> {item.title||'제목 미입력'}</strong>
            <p>학생 로그인{audience.parents?' · 학부모 로그인':''}</p></>:<p>{web?'홈페이지에 표시되지 않습니다.':'이 대상의 내 수업에는 표시되지 않습니다.'}</p>}
        </article>
      </div>
    </details>
  </div>
}
