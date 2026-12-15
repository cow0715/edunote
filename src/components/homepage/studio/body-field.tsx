'use client'

import { useState } from 'react'
import { Mark } from '@tiptap/core'
import { EditorContent, useEditor, useEditorState } from '@tiptap/react'
import StarterKit from '@tiptap/starter-kit'
import { editorDoc, serialize, type Body } from './format'
import { safeLink } from './model'

const accent = Mark.create({
  name: 'accent',
  parseHTML: () => [{ tag: 'em.hp-accent' }],
  renderHTML: () => ['em', { class: 'hp-accent' }, 0],
})

export function BodyField({ body, change }: { body: Body; change: (body: Body) => void }) {
  const [url, setUrl] = useState<string | null>(null)
  const [error, setError] = useState('')
  const editor = useEditor({
    immediatelyRender: false,
    autofocus: 'end',
    extensions: [StarterKit.configure({
      heading: false, blockquote: false, code: false, codeBlock: false, horizontalRule: false,
      italic: false, strike: false, underline: false, orderedList: false, trailingNode: false,
      link: { openOnClick: false, autolink: false, linkOnPaste: false, isAllowedUri: uri => !!safeLink(uri) },
    }), accent],
    content: editorDoc(body),
    editorProps: { attributes: { role: 'textbox', 'aria-label': '내용', 'aria-multiline': 'true' } },
    onUpdate: ({ editor }) => change(serialize(editor.getJSON())),
  })
  const active = useEditorState({ editor, selector: ({ editor: e }) => ({
    bold: !!e?.isActive('bold'), accent: !!e?.isActive('accent'),
    list: !!e?.isActive('bulletList'), link: !!e?.isActive('link'),
  }) })
  if (!editor || !active) return null
  function apply() {
    if (!editor) return
    const href = safeLink(url?.trim() || '')
    if (!href || href.length > 500) return setError('https://로 시작하는 주소를 확인해 주세요.')
    const chain = editor.chain().focus()
    if (editor.state.selection.empty && !editor.isActive('link')) {
      chain.insertContent({ type: 'text', text: href, marks: [{ type: 'link', attrs: { href } }] }).run()
    } else chain.extendMarkRange('link').setLink({ href }).run()
    setUrl(null)
  }
  return <div className="hp-body">
    <div className="hp-row"><b>내용</b><small>{body.text.length.toLocaleString()} / 2,500</small></div>
    <div className="hp-format" role="group" aria-label="본문 서식" onMouseDown={e => e.preventDefault()}>
      <button type="button" aria-pressed={active.bold} onClick={() => editor.chain().focus().toggleBold().run()}><b>굵게</b></button>
      <button type="button" aria-pressed={active.accent} onClick={() => editor.chain().focus().toggleMark('accent').run()}><em className="hp-accent">강조색</em></button>
      <button type="button" aria-pressed={active.list} onClick={() => editor.chain().focus().toggleBulletList().run()}>목록</button>
      <button type="button" aria-expanded={url !== null} aria-pressed={active.link} onClick={() => {
        setError('')
        setUrl(url === null ? editor.getAttributes('link').href || '' : null)
      }}>링크</button>
    </div>
    {url !== null && <div className="hp-url">
      <input aria-label="링크 주소" placeholder="https://" type="url" autoFocus maxLength={500}
        value={url} onChange={e => { setUrl(e.target.value); setError('') }}
        onKeyDown={e => {
          if (e.key === 'Enter') { e.preventDefault(); apply() }
          if (e.key === 'Escape') { setUrl(null); editor.commands.focus() }
        }} />
      {error && <small role="alert">{error}</small>}
      <div className="hp-actions">
        <button type="button" onClick={apply}>적용</button>
        {active.link && <button type="button" onClick={() => {
          editor.chain().focus().extendMarkRange('link').unsetLink().run()
          setUrl(null)
        }}>링크 해제</button>}
        <button type="button" onClick={() => { setUrl(null); editor.commands.focus() }}>취소</button>
      </div>
    </div>}
    <EditorContent editor={editor} />
    {body.text.length > 2500 && <small role="alert">내용을 2,500자 이내로 줄여 주세요.</small>}
  </div>
}
