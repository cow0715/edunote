# 12월 23일 홈페이지 통합 파일 점검표

홈페이지 기준은 로컬 `codex/dec26-homepage` 브랜치다. 기준 커밋은 `ad431e130`이다. 이 브랜치의 작업은 로컬에만 보관하며 운영 반영은 별도 승인 대상이다.

## 1. 누락과 덮어쓰기 방지

통합 직전 아래 명령으로 홈페이지 커밋과 포함 파일을 확인한다. 로컬에서 커밋한 뒤 별도로 푸시하지 않았으므로 같은 저장소의 로컬 브랜치를 기준으로 대조한다.

```powershell
git log --oneline ad431e130..codex/dec26-homepage
git diff --name-status ad431e130..codex/dec26-homepage
git status -sb
```

12월 15일 홈페이지 커밋 대상은 133개 파일이다. 새 파일 131개와 공통 파일 `src/proxy.ts`, `vercel.json` 두 개다. 아래 수치는 당시의 로컬 Git 기록으로 비교했다. 통합 직전 최신 main과 Share를 다시 확인한다.

| 비교한 커밋 | 새 파일 중 같은 경로 | 내용이 다른 파일 | 통합 기준 |
| --- | --- | --- | --- |
| `origin/main`의 로컬 사본 `496311fbd` | 38 | 24 | 홈페이지 화면·테스트·Pages 빌드와 워크플로는 홈페이지 작업을 기준으로 이후 main 변경을 대조한다. |
| `codex/dec26-share`의 `d9f17ec52` | 13 | 8 | 홈페이지 질문 UI·API와 테스트는 홈페이지 원본을 쓰고 Share의 카카오 및 수업 세션 변경을 확인한다. |

양쪽의 `20261213064251_homepage_editor.sql`과 main의 폰트 라이선스는 줄 끝 공백 또는 마지막 빈 줄만 다르다. 같은 SQL을 중복 적용하지 않는다. Share와 내용 차이가 있는 나머지 7개는 `src/app/ask/{page.tsx,questions.tsx,ask.module.css}`, `src/app/api/homepage/{ask-session.ts,questions/route.ts}`, `tests/unit/homepage-{proxy,questions}.test.ts`다.

| 확인할 묶음 | 홈페이지 작업본에서 챙길 경로 |
| --- | --- |
| 관리 화면과 진입 링크 | `src/app/(admin)/homepage/page.tsx`, `src/app/(admin)/settings/layout.tsx` |
| 질문과 게시판 | `src/app/ask/`, `src/app/api/homepage/` 전체. 질문 철회·로그아웃, 관리자 답변·사진, 정리 경로 포함 |
| 강사 화면과 공통 코드 | `src/app/teacher/`, `src/components/homepage/`의 화면, CSS 모듈, 이미지. Share 조회에 필요한 `api/homepage/board/server.ts`와 `studio/asset-keys.ts`를 함께 확인 |
| 정적 파일 | `public/homepage-view/`의 CSS, 폰트, 라이선스, 카카오 로그인·상담 PNG와 `public/teacher/{book.svg,share.png}` |
| 공개 빌드와 검사 | `.github/workflows/homepage-pages.yml`, `scripts/build-teacher-pages.mjs`, `scripts/check-homepage-share.mjs`, `tests/unit/homepage-*.test.{ts,tsx}`, **`tests/unit/homepage-select-helper.ts`** |
| DB와 문서 | 아래 SQL 및 `docs/design/teacher-*.md` 중 현행 인계·운영 문서 |

- 소스 후보와 공개 배포 파일을 구분한다. Cloudflare Pages는 `studio/public.tsx`를 진입점으로 빌드한 결과만 사용한다. Next의 `/teacher/ask-status`는 공개 사이트가 호출한다. `/teacher/manage`와 `/teacher/samples/*`는 운영에서 404여야 한다.
- 강사 검토용 홈페이지는 `/teacher` 한 가지다. 개발 환경의 `/teacher/manage`와 `/teacher/samples/*`는 같은 화면의 관리와 자료 다운로드에 사용한다. `/teacher?source=published`는 같은 레이아웃에 개발 DB의 공개 데이터를 표시한다. 구형 디자인 선택, 별도 공지·후기 상세 페이지와 `/teacher/schedule.csv`는 삭제했다. 통합 후 개발·운영에서 모두 404를 확인한다.
- 기존 `origin/main` 사본 `496311fbd`에는 `public/homepage-view/edit.css`가 있지만 홈페이지 브랜치의 기준 커밋에는 없다. 통합 후 이 구형 편집기 스타일이 남아 있으면 참조 여부를 확인해 제외한다. `tmp/`, 개발 서버가 생성한 `AGENTS.md` 변경, 환경 변수와 인증 정보는 포함하지 않는다.

## 2. Share와 겹치는 파일

- 질문 화면, 홈페이지 API, 홈페이지 단위 테스트, 홈페이지 SQL은 이 작업본을 기준으로 대조한다. Share가 별도로 추가한 내용은 차이를 확인한 뒤 보존한다. 카카오 로그인·콜백·연결 해제, 학생·학부모 조회 API, 수업 화면, PWA와 서비스 워커는 Share 담당이다.
- `src/proxy.ts`는 홈페이지의 질문 경로별 HTTP 메서드, `/teacher` 하위 경로 제한, Share의 카카오 분기를 함께 유지한다. `/homepage`와 관리자 API의 인증, 기존 루트 이동을 확인한다.
- `vercel.json`은 양쪽 예약 작업을 경로와 시간으로 대조한다. 12월 15일 기준 기존 4개에 홈페이지 정리(`30 18 * * *`)와 카카오 연결 해제 재시도(`45 18 * * *`)를 합쳐 6개다. 시각은 UTC다.

## 3. DB 적용 순서

기존 수업 인증 테이블과 홈페이지 편집·이미지·공개 이력·질문 게시판 SQL 4개의 적용 상태를 먼저 확인한다. 각 환경의 이력과 실제 함수를 대조해 누락분만 검토한다. 개발 이력 번호 차이는 [12월 15일 기록](./teacher-share-dec15.md#통합-시-선택할-코드)을 참고한다.

| 순서 | 원본 | `supabase/migrations/` 아래 파일 |
| --- | --- | --- |
| 1 | 홈페이지 | `20261214183000_homepage_ask_session.sql` |
| 2 | Share | `20261214190000_ask_oauth_state.sql` |
| 3 | 홈페이지 | `20261214200000_homepage_question_lifecycle.sql` |
| 4 | 홈페이지 | `20261214210000_homepage_post_audience.sql` |
| 5 | Share | `20261214210100_kakao_account_unlink.sql` |
| 6 | 홈페이지 | `20261215100000_homepage_scoped_publish.sql` |
| 7 | 홈페이지 | `20261215190249_homepage_editorial_posts.sql` |

**운영 SQL 목록에서 `20261215090000_dev_public_board_assets.sql`을 제외한다.** 개발 복사본 전용 정책이며 `homepage-post-sql.test.ts`와 통합 검사가 파일을 직접 읽으므로 검사 소스에는 보존한다. 개발 DB의 `homepage_dev_qa5_cleanup_*` 및 `revoke_homepage_dev_qa5_cleanup_*`는 테스트 파일 세 개를 정리하고 회수한 임시 권한 이력이다. 운영으로 옮기지 않는다. Share의 `kakao-unlink-dev` 배포 설정도 운영에서 제외한다. 연결 해제 SQL 적용 뒤에는 이전 질문 수명주기 SQL만 재실행하지 않는다. 새 관리 화면과 개별 게시 함수의 전환 시점을 맞추고 이전 관리 탭은 새로고침한다.

## 4. 검사 순서

1. 두 작업본이 분리된 상태에서 홈페이지 폴더의 `node scripts/check-homepage-share.mjs`로 사본 차이, SQL 중복, 예약 작업, 프록시와 연동 테스트를 확인한다. 검사는 임시 사본에서 수행하며 실제 병합 파일은 바꾸지 않는다.
2. `node scripts/build-teacher-pages.mjs --check`로 공개 빌드를 오프라인에서 확인한다. 워크플로의 변경 감지 경로와 실제 빌드 의존 파일도 대조한다. 탭 복귀 처리용 `studio/public-refresh.ts`와 배포 전 검사에 쓰는 `tests/unit/homepage-pages-runtime.test.ts`를 포함한다.
3. 합친 작업본에서 `npm run check`를 실행한다. 실제 계정·첨부·PWA 검증은 [통합 검증표](./teacher-share-dec15.md#실제-계정으로-남은-점검)를 따른다. 운영 승인이 있을 때만 최신 main 푸시를 통한 자동 배포와 배포 SHA를 확인한다.
