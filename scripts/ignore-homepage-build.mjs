import { execFileSync } from 'node:child_process'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

// Public presentation changes reach the embedded preview on the next app build.
// Keep shared data, access rules, dashboard code and deployment config out of this list.
const pagesOnly = new Set([
  '.github/workflows/homepage-pages.yml',
  'scripts/build-teacher-pages.mjs',
  'scripts/subset-teacher-font.py',
  'scripts/ignore-homepage-build.mjs',
  'tests/unit/homepage-pages.test.ts',
  'tests/unit/homepage-pages-runtime.test.ts',
  'public/teacher/book.svg',
  'public/teacher/share.png',
  'public/homepage-view/site.css',
  'public/homepage-view/kakao-consult.png',
  'public/homepage-view/collection-small.webp',
  'public/homepage-view/PretendardVariable.woff2',
  'public/homepage-view/LICENSE.txt',
  'src/components/homepage/studio/public.tsx',
  'src/components/homepage/studio/preview.tsx',
  'src/components/homepage/studio/public-refresh.ts',
  'src/components/homepage/studio/site.tsx',
])

export function onlyPages(paths) {
  return paths.length > 0 && paths.every(path => pagesOnly.has(path) ||
    path.startsWith('src/components/homepage/revision/') ||
    path.startsWith('public/homepage-view/revision/') ||
    /^public\/homepage-view\/sample-[a-z0-9-]+\.(?:html|csv)$/.test(path) ||
    /^src\/components\/homepage\/[\w-]+\.webp$/.test(path))
}

function skipBuild() {
  const { VERCEL_GIT_PREVIOUS_SHA: base, VERCEL_GIT_COMMIT_REF: branch } = process.env
  // HEAD^ could miss an app change earlier in the same push.
  if (branch !== 'main' || !base || !/^[0-9a-f]{40}$/i.test(base)) return false
  try {
    const diff = execFileSync('git', ['diff', '--no-renames', '--name-only', '-z', base, 'HEAD', '--'], { encoding: 'utf8' })
    return onlyPages(diff.split('\0').filter(Boolean))
  } catch {
    return false
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  // Vercel treats exit 0 as skip and exit 1 as build.
  const skip = skipBuild()
  console.log(skip ? 'Cloudflare Pages only' : 'Build EduNote')
  process.exitCode = skip ? 0 : 1
}
