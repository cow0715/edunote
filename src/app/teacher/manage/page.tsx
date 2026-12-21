import { notFound } from 'next/navigation'
import { DemoManager } from './manager'

export const metadata = { title: '홈페이지·게시판 관리 시안', robots: { index: false, follow: false } }

export default function ManagePage() {
  if (process.env.NODE_ENV !== 'development') notFound()
  return <DemoManager />
}
