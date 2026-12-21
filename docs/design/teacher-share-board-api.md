# 내 수업 공지·자료실 서버 연동

## 구현 범위

홈페이지 작업본의 `src/app/api/homepage/board/server.ts`는 서버에서만 import한다. 현재 작업본은 HTTP 경로를 열지 않는다. 아래 네 경로는 12월 15일 Share 작업본에 구현되어 있다. 예시는 요청과 응답의 기준이다. [12월 15일 진행 상황과 검증 결과](./teacher-share-dec15.md)를 확인한다. 기존 학생·학부모 세션을 사용하므로 별도 로그인이나 프록시 예외가 필요 없다.

[게시판 SQL 적용 순서](./teacher-share-dec15.md#sql-순서)를 따른다. 후기와 FAQ는 홈페이지 전용이며 이 API에 포함하지 않는다. 등록·수정·숨김·삭제는 해당 글의 수업 게시본을 즉시 갱신한다. 임시저장과 홈페이지 일괄 반영 중에는 기존 게시본이 유지된다. Share는 지금처럼 서버에서 `homepage_course_post`만 조회하고 관리용 RPC나 초안에 접근하지 않는다.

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

12월 15일 `tests/unit/homepage-course-board.test.ts`의 모의 세션 검사 16건을 통과했다. [편집자·비로그인 파일 검증](./teacher-share-dec15.md#개발-db-파일과-공개-범위-검증)과 구분해서 아래 표를 실제 Share 계정으로 확인한다. 테스트 자료는 홈페이지에 공개하지 않은 A반 전용 글에 올린다.

| 통합본에서 바꿀 조건 | 같은 파일 주소를 다시 열 때 기대 결과 |
| --- | --- |
| A·B반 학생이 A반 수강을 종료하고 B반만 유지 | A반 글은 404, 전체 재원생 글은 200 |
| 마지막 활성 반 수강도 종료하거나 반 보관 | 학생 세션이 유효하고 활성 반이 없으면 403 |
| A반 학생의 학부모가 한 번 열어 본 뒤 학부모 열람 해제 | 학부모는 404, 해당 학생은 200 |
| 자녀 연결이 끊기거나 이전 공유 토큰의 유예 기간이 만료됨 | 이전 학부모 경로는 401. 학생 세션이 함께 있어도 동일 |
| 토큰 교체 직후 기존 링크가 아직 유예 기간 안에 있음 | 유효한 학부모 세션과 자녀 연결, 해당 글 열람 권한을 모두 유지한 경우만 200 |
| 유효한 재원생이 열어 본 글을 숨김 또는 삭제 | 목록에서 사라지고 기존 첨부와 이미지 경로는 404 |

성공과 거부 응답의 `Cache-Control: private, no-store`를 확인한다. PWA 자녀 전환·로그아웃·오프라인 전환 후 화면과 서비스 워커에 이전 자료가 남는지도 별도로 확인한다. 기기에 직접 저장한 파일은 검사 대상에서 제외한다. 기록에는 실제 공유 주소, 쿠키, 학생·학부모 이름을 남기지 않는다.
