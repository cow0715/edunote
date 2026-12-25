'use client'

import { useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import { Workspace } from './workspace'
import cover from '../syntax.webp'
import collection from '../collection.webp'

const defaults = { syntax: cover.src, collection: collection.src }

export function HomepageAdmin() {
  const [db] = useState(() => createClient())
  return <Workspace boardOnly db={db} defaults={defaults} />
}
