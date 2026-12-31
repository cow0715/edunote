import { existsSync } from 'node:fs'
import type { NextConfig } from "next";

// The optional course library needs both the editor and the assignment catalogue.
const hasCourseLibrary = existsSync('src/app/(admin)/materials/page.tsx') &&
  existsSync('src/app/api/materials/route.ts')

const nextConfig: NextConfig = {
  env: { COURSE_LIBRARY_INSTALLED: String(hasCourseLibrary) },
  ...(process.env.NODE_ENV === 'development' && process.env.EDUNOTE_DEV_DIST_DIR
    ? { distDir: process.env.EDUNOTE_DEV_DIST_DIR }
    : {}),
  // React Compiler: 컴포넌트/훅을 자동 메모이즈해 상위 state 변경 시 불필요한 리렌더를 막는다.
  // 프로젝트 전반에 수동 memo 가 거의 없어(React.memo 4개) 효과가 크다. 단 계산량 자체를 줄이진 않으므로
  // 무거운 파생 계산은 여전히 useMemo 로 묶어야 한다. 린트의 react-compiler 경고가 뜬 컴포넌트는 최적화에서 제외된다.
  reactCompiler: true,
  async redirects() {
    return [
      { source: '/signup', destination: '/login', permanent: false },
      ...(!hasCourseLibrary ? [
        { source: '/materials', destination: '/exam-bank?tab=import', permanent: false },
      ] : []),
      {
        source: '/dashboard/:classId/weeks/:weekId/settings/vocab-test/:path*',
        destination: '/dashboard/:classId/weeks/:weekId/vocab-test/:path*',
        permanent: false,
      },
      {
        source: '/dashboard/:classId',
        has: [{ type: 'query', key: 'panel', value: 'account' }],
        destination: '/students?view=accounts&classId=:classId',
        permanent: false,
      },
    ]
  },
  serverExternalPackages: [
    '@napi-rs/canvas',
    '@napi-rs/canvas-win32-x64-msvc',
    'sharp',
  ],
  outputFileTracingIncludes: {
    '/api/share/*/source-image-url': ['./assets/pdf-fonts/NotoSans.ttf'],
    '/api/weeks/*/questions/*/source-image': ['./assets/pdf-fonts/NotoSans.ttf'],
  },
  experimental: {
    optimizePackageImports: ['lucide-react', 'recharts'],
  },
};

export default nextConfig;
