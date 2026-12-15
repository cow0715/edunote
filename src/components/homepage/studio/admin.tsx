'use client'

import { useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import { Workspace } from './workspace'
import cover from '../syntax.webp'
import collection from '../collection.webp'

import portrait from '../portrait.webp'
import lesson from '../lesson.webp'

const defaults = { portrait:portrait.src, lesson:lesson.src, 'book-syntax':collection.src, 'book-reading':collection.src, 'book-final':collection.src, syntax: cover.src, collection: collection.src }

export function HomepageAdmin() {
  const [db] = useState(() => createClient())
  return <Workspace db={db} defaults={defaults} />
}
