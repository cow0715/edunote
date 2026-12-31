import { notFound } from 'next/navigation'

// Keep unmatched children at 404 when the parallel study slot matches a URL.
export default function CourseFallback() {
  notFound()
}
