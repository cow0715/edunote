# EduNote — 에이전트 공통 협업 규칙

이 파일이 공통 규칙의 원본이다. Claude Code 는 CLAUDE.md 에서 이 파일을 import 하고,
Claude 전용 사항(자동 검증 훅)만 CLAUDE.md 에 따로 둔다. 규칙을 고칠 때는 이 파일을 고친다.

## Codex Cloud 새 채팅 시작 (EDUNOTE_CODEX_CLOUD=1인 경우만)
- 첫 작업 전에 저장소 루트, `git status -sb`, `git rev-parse HEAD`, `git worktree list`를 확인한다.
  `git fetch origin main` 성공 직후 `git rev-parse FETCH_HEAD`로 최신 SHA를 확인한다.
  실패하면 이전 FETCH_HEAD를 사용하지 않고 최신 기준이 미확인임을 알린다.
- 기본 main에서 시작하는 새 작업만 갱신한다. 브랜치·PR·커밋을 지정했거나 기존 작업을 이어가는 경우,
  미커밋·미추적 파일이 있거나 이력이 갈라진 경우에는 현재 작업을 보존하고 차이를 알린다.
- HEAD가 최신 SHA와 다르면 작업 기준과 차이를 먼저 알린다. 깨끗한 기본 체크아웃에서
  `git merge-base --is-ancestor HEAD <최신 SHA>`가 성공할 때만 `git merge --ff-only <최신 SHA>`로 갱신한다.
  HEAD가 해당 SHA인지 확인하고 변경된 AGENTS.md를 다시 읽는다. 실패 시 강제 전환하지 않는다.
- 의존성이 바뀌면 `npm ci`로 갱신한다. 검사 전 `./node_modules/.bin/next typegen`을 실행한다.
  `npm run check`에는 클라우드용 Vitest 설정이 자동 적용된다.

## 검증 (필수)
- **코드 수정 후 반드시 `npm run check` 를 실행한다.** (타입체크 + 린트 + 유닛테스트)
  - 이건 반드시 초록불이어야 한다. 실패하면 작업을 완료로 보고하지 않는다.
  - 자동 훅이 있는 환경(Claude Code)이라도 훅은 알림용 보조 장치일 뿐이다.
    어떤 에이전트든 작업을 마치기 전에는 직접 `npm run check` 를 돌려 확인한다.
- **린트 에러는 0이 기준이다.** warning 은 남아있어도 되지만 새로 늘리지 않는다.
- `react-hooks/set-state-in-effect` 는 대부분 **렌더 중 조정**으로 풀린다:
  ```ts
  const [synced, setSynced] = useState<Key | null>(null) // sentinel — useState(key) 금지
  if (synced !== key) { setSynced(key); setDerived(...) }
  ```
  effect 안에서 setState 하기 전에 이 형태를 먼저 검토한다.
  **초기값은 반드시 sentinel(null/undefined)로 둔다.** `useState(key)` 로 라이브 값을 넣으면
  캐시(Zustand/react-query)가 이미 차 있는 채 재마운트될 때 "변경 없음"으로 판정돼
  파생 state 가 빈 채로 남는다 (react-query 는 refetch 해도 데이터가 같으면 참조를 유지한다).
  예외: 파생 state 의 초기값 자체를 같은 라이브 값으로 시드하는 경우는 `useState(key)` 여도 안전하다.
  정말 못 피하면 `eslint-disable` 하되 **왜 그런지 반드시 주석으로 남긴다.**
- `src/lib/` 의 순수 로직을 수정하면 `tests/unit/` 에 케이스를 추가하거나 갱신한다.
- 유닛테스트는 `tests/unit/**/*.test.ts` 만 실행된다 (vitest, `vitest.config.ts` 참고).
- `npm run test:parse` 는 **실제 LLM을 호출해 과금되므로** 사용자가 요청할 때만 실행한다.
- `it.fails(...)` 로 표시된 테스트는 알려진 미해결 결함이다. 해당 로직을 고쳤다면
  `.fails` 를 떼고 정상 테스트로 바꾼다.

## 디자인 시스템
- UI 변경 전에 `design.md`와 `docs/design/components.md`를 읽고, design.md 표에 따라 해당 화면의 필수 문서를 확인한다. 공통 UI 변경은 두 역할의 기준을 모두 확인한다.
- 백오피스를 포함한 모든 역할에 같은 토스 스타일을 적용한다. 색상·타이포그래피·간격·그림자·조작은 공통 기준을 우선하고 화면별 문서는 업무 흐름과 배치에 사용한다. 관련 CSS와 컴포넌트에서 실제 적용 범위를 확인한다.
- `docs/design/archive/`, 작업 일지, 과거 시안과 handoff 문서를 시각 기준으로 사용하지 않는다. 변경 시 현행 항목을 갱신하고 기능 규칙은 `docs/specs/`에 분리한다.

## 새 세션에서 운영 기준 확인
- 운영 기준 작업은 파일을 수정하기 전에 `git rev-parse --show-toplevel`, `git status -sb`, `git rev-parse HEAD`로 현재 작업 폴더, 브랜치 또는 detached HEAD 상태, HEAD 커밋과 미커밋 변경을 확인한다.
- `git fetch origin main` 후 `git rev-parse FETCH_HEAD`로 방금 가져온 원격 `main`의 SHA를 확인한다. 대상 서비스의 배포 콘솔에서 실제 트래픽을 받는 운영 배포의 커밋 SHA도 별도로 확인한다. 확인할 수 없는 값은 미확인으로 표시한다.
- 운영 동작의 재현·비교 기준은 실제 배포 SHA로, 다음 배포를 위한 개발 기준은 최신 원격 `main`으로 잡는다. 두 SHA나 현재 HEAD가 다르면 착수 전에 사용할 기준과 차이를 알린다. 최신 기준이 필요하면 이번 세션 전용 작업 폴더를 사용한다.
- `git worktree list`로 작업 폴더를 구분한다. 다른 세션의 작업 폴더는 필요한 경우 읽기만 한다. 그곳에서 파일 수정, 브랜치 전환, `reset`, `stash`, 삭제를 하지 않는다.

## 커밋 / 푸시
- 사용자가 명시적으로 요청하기 전까지 절대 혼자 커밋하거나 푸시하지 않는다.

## 운영 배포 (필수)
- **`npm run check` 통과 → 최신 `main`에 병합·푸시 → Vercel Git 연동 자동 배포** 순서로만 운영에 반영한다.
- 운영 코드의 기준은 원격 `main`이다. `main`에 없는 브랜치 코드나 로컬 미커밋 코드를 운영에 배포하지 않는다.
- **CLI 직접 운영 배포와 수동 운영 승격을 금지한다.** `vercel --prod`, `vercel deploy --prod`, `vercel deploy --prebuilt --prod`, `vercel promote` 등을 사용하지 않는다. API·MCP·대시보드를 통한 수동 운영 배포·승격·운영 도메인 재연결로 우회하지 않는다.
- 병합 전 최신 `origin/main`을 확인하고 다른 작업의 변경을 보존한다. 병합·충돌 해결로 코드가 바뀌면 최종 통합본에서 `npm run check`를 다시 실행한다. 검사가 실패한 코드는 `main`에 푸시하지 않는다.
- 푸시 후 자동 배포의 성공 상태와 운영 도메인이 가리키는 배포의 커밋 SHA가 반영할 `origin/main` 커밋과 일치하는지 확인한다. 배포 실패를 CLI 직접 운영 배포로 우회하지 않는다.
- 위 절차는 기존 커밋·푸시 승인 규칙을 대체하지 않는다. 사용자의 명시적 요청 없이 커밋하거나 푸시하지 않는다.

## DB 환경
- `.env.local` → 개발 DB (Supabase 개발 프로젝트)
- Vercel 환경변수 → 운영 DB (별도 프로젝트)
- 두 DB는 독립적으로 운영됨

## DB 마이그레이션 규칙
- **스키마 변경(테이블 추가, 컬럼 추가/변경)이 필요한 코드를 작성할 때는 반드시 migration SQL 파일도 함께 만든다.**
- 파일 위치: `supabase/migrations/YYYYMMDDHHMMSS_설명.sql`
- 예시: `supabase/migrations/20260325000001_add_student_note.sql`
- 파일에는 `alter table` 또는 `create table if not exists` 문 작성
- 사용자가 개발/운영 DB 양쪽 SQL Editor에 직접 붙여넣어 적용함
- 전체 초기 스키마: `supabase/migrations/20260323160235_remote_schema.sql`

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
