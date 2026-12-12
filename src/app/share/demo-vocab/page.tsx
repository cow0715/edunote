import { headers } from 'next/headers'
import { notFound } from 'next/navigation'
import { QuizDemo } from './quiz-demo'

export default async function DemoPage() {
  const host = (await headers()).get('host')?.split(':')[0]
  if (process.env.NODE_ENV !== 'development' || !['localhost','127.0.0.1'].includes(host ?? '')) notFound()
  return <QuizDemo/>
}
