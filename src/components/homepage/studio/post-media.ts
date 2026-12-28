import { safeLink } from './asset-keys'

export type Attachment = { file: string; filename: string }
export type ExtraMedia = { extraFiles?: Attachment[]; extraLinks?: string[] }

// Keep the first slot compatible with existing posts and downloads.
export function postFiles(post: ExtraMedia & {fields?: {file?: string; filename?: string}}): Attachment[] {
  const first = post.fields
  return [
    ...(first?.file ? [{ file: first.file, filename: first.filename || '' }] : []),
    ...(post.extraFiles ?? []),
  ]
}

export function fileFields(fields: Record<string,string> | undefined, files: Attachment[]) {
  const [first, ...extraFiles] = files
  return { fields: { ...fields, file: first?.file || '', filename: first?.filename || '' }, extraFiles }
}

export function postLinks(post: ExtraMedia & {link?: string}) {
  return [post.link || '', ...(post.extraLinks ?? [])].map(url => safeLink(url)).filter(Boolean)
}
