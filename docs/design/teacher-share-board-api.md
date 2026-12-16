# 내 수업 공지·자료실 서버 연동

## 구현 범위

홈페이지 작업본의 `src/app/api/homepage/board/server.ts`는 서버에서만 import한다. 현재 작업본은 HTTP 경로를 열지 않는다. 아래 네 경로는 통합 시 Share 담당이 추가할 예시다. 기존 학생·학부모 세션을 사용하므로 별도 로그인이나 프록시 예외가 필요 없다.

게시 대상 마이그레이션 `supabase/migrations/20261214210000_homepage_post_audience.sql`을 적용한 환경에서 검증한다. 관리자가 게시물을 **반영**하면 `homepage_course_post`에 내 수업용 공개본이 기록된다. 초안 저장은 기존 공개본에 영향을 주지 않는다.

## 학생

학생 경로는 `studentAccount()`가 읽은 카카오 수업 세션을 사용한다. 브라우저에서 학생 ID, 반 ID, 역할을 전달할 필요가 없다.

```ts
// src/app/api/share/board/route.ts
import { courseBoard } from '@/app/api/homepage/board/server'

export async function GET() {
  return courseBoard()
}
```

```ts
// src/app/api/share/board/[id]/[asset]/route.ts
import { courseBoardAsset } from '@/app/api/homepage/board/server'

export async function GET(_request: Request, context: {params: Promise<{id: string; asset: string}>}) {
  const {id, asset} = await context.params
  return courseBoardAsset(id, asset)
}
```

## 학부모

학부모 경로에서는 Share 서버의 `canReadReport` 함수를 그대로 전달한다. 서버 모듈이 공유 토큰으로 학생을 조회하고 현재 명부의 학생 정보로 `canReadReport(student, true)`를 호출한다. 유효한 학부모 세션과 자녀 연결이 필요하다. 학생 세션이나 공유 토큰만으로는 열리지 않는다.

```ts
// src/app/api/share/[token]/board/route.ts
import { courseBoard } from '@/app/api/homepage/board/server'
import { canReadReport } from '@/lib/parent-access'

export async function GET(_request: Request, context: {params: Promise<{token: string}>}) {
  const {token} = await context.params
  return courseBoard({token, canReadReport})
}
```

```ts
// src/app/api/share/[token]/board/[id]/[asset]/route.ts
import { courseBoardAsset } from '@/app/api/homepage/board/server'
import { canReadReport } from '@/lib/parent-access'

export async function GET(_request: Request, context: {
  params: Promise<{token: string; id: string; asset: string}>
}) {
  const {token, id, asset} = await context.params
  return courseBoardAsset(id, asset, {token, canReadReport})
}
```

## 응답과 화면 연결

목록은 상단 고정, 게시일 내림차순으로 정렬한다. `section` 값은 `notice`와 `resource`다. 날짜와 추가 링크가 없으면 빈 문자열, 첨부가 없으면 `file: null`, 이미지가 없으면 `images: []`가 내려온다.

```json
{
  "posts": [
    {
      "id": "winter",
      "section": "notice",
      "title": "보강 일정",
      "text": "기존 강의실에서 진행합니다.",
      "category": "수업",
      "date": "2026-12-23",
      "pinned": true,
      "link": "",
      "file": {"name": "보강.pdf", "type": "pdf"},
      "images": [{"asset": "image-0", "alt": "시간표"}]
    }
  ]
}
```

- 학생은 `/api/share/board`, 학부모는 `/api/share/{token}/board`를 기준 경로로 쓴다. 목록은 같은 출처에서 `fetch(base, {cache: 'no-store'})`로 읽는다.
- 첨부 다운로드 링크는 `base + '/' + encodeURIComponent(post.id) + '/file'`이다. PDF와 MP3를 지원한다. 표시 파일명은 `file.name`을 사용한다.
- 이미지 주소는 `base + '/' + encodeURIComponent(post.id) + '/' + image.asset`이다. `image.alt`를 대체 텍스트로 사용한다. 게시물의 이미지 순서가 바뀌면 목록도 다시 읽는다.
- 본문은 줄바꿈이 있는 일반 텍스트다. 링크는 HTTPS만 반환한다. 외부 링크는 `rel="noopener noreferrer"`를 사용한다.
- 목록과 첨부의 권한은 요청마다 검사한다. 응답은 `private, no-store`다. 서비스 워커·오프라인 저장소·공유 캐시에 저장하지 않는다. 학부모 토큰이 포함된 주소는 외부 분석 도구로 전달하지 않는다.

| 상태 | 처리 |
| --- | --- |
| 200 | 허용된 게시물이 없으면 빈 목록을 보여준다. |
| 401 | 해당 학생 또는 학부모의 기존 로그인·링크 확인 흐름을 사용한다. |
| 403 | 현재 수강 중인 반이 없거나 소속 교사가 승인 상태가 아니다. |
| 404 | 해당 글이나 첨부를 볼 수 없다. 목록을 다시 읽는다. |
| 503 | 조회가 실패했다. 재시도 버튼을 제공한다. |

## 통합 검증

1. 같은 교사의 A·B반 학생과 학부모로 전체, A반 한정, 학부모 포함 여부를 교차 확인한다. 학부모 쿠키가 없는 공유 링크, 질문 전용 카카오 로그인, 다른 강사 계정으로는 전용 글이 보이지 않아야 한다.
2. A반 학생이 첨부를 연 뒤 A반 퇴원, 반 보관, 게시 대상 변경, 글 숨김을 각각 적용해 같은 첨부 주소의 재접근이 차단되는지 확인한다. B반에 남아 있을 때 전체 재원생용 게시물은 유지된다.
3. 학부모의 자녀 연결을 해제하거나 명부의 연락처를 변경한 뒤 목록·파일·이미지가 모두 차단되는지 확인한다. 학생 쿠키가 함께 있어도 학부모 경로에서 학생 권한으로 전환되지 않아야 한다.
4. 홈페이지 전용 글, 미반영 초안, 비공개 파일의 스토리지 키, 반 목록과 학생 정보가 내 수업 응답에 섞이지 않는지 확인한다.

단위 테스트는 `tests/unit/homepage-course-board.test.ts`에서 모의 세션과 데이터로 실행한다. 실제 카카오 로그인, 저장소와 PWA 캐시 검증은 두 작업본 통합 후 진행한다.
