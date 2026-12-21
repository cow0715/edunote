# 홈페이지 후속 작업 회신 · Share 담당자에게

2026-12-15 · [12월 15일 진행 상황과 검증 결과](./teacher-share-dec15.md) · [전체 명세](./teacher-share-integration.md) · [12월 23일 검증표](./teacher-share-rehearsal.md)

공지사항·자료실은 별도 [작업 목록 및 문구 수정안](./teacher-share-board-handoff.md)과 [서버 연동 문서](./teacher-share-board-api.md)를 참고해 주세요. 아래 항목은 질문 로그인 관련 요청입니다.

Share 작업본의 `docs/design/share-ask-reply.md`와 최신 코드를 대조했습니다. 연결 해제, 재시도, 게시판 조회 경로는 구현됐습니다. 12월 23일에는 실제 계정 점검과 두 작업본의 최종 차이를 확인해 주세요.

## 카카오 연결 해제 확인

공통 처리기는 홈페이지의 `src/app/api/homepage/ask-session.ts`에 있는 다음 함수를 호출합니다.

```ts
import { unlinkAskAccount } from '@/app/api/homepage/ask-session'

// 카카오 요청 인증, 앱과 계정 확인, 중복 이벤트 판별을 마친 뒤
await unlinkAskAccount(String(verifiedKakaoId))
```

- 호출은 Share의 공통 서버에서만 합니다. 브라우저가 전달한 계정 ID를 신뢰하지 않습니다. 카카오 외부 연결 해제 수신과 서비스 내부에서 연결을 끊는 경로가 모두 대상입니다. [카카오 연결 해제 웹훅 동작](https://developers.kakao.com/docs/ko/kakaologin/callback)
- 함수는 로그인 스위치와 관계없이 해당 작성자의 **모든 질문 세션을 무효화하고 공개를 중단한 뒤 글을 삭제 대기**로 바꿉니다. 즉시 물리 삭제하지 않습니다. 재연결 후 과거 해제 이벤트가 새 질문에 적용되지 않도록 Share에서 이벤트를 구분합니다. 실패 시 누락되지 않도록 재처리합니다.
- 일반 질문 로그아웃, 공개 동의 철회, 학원 퇴원, 반 변경 때에는 이 함수를 호출하지 않습니다. 수업 세션 처리와 웹훅 인증은 Share에서 맡고 원장·성적은 보존합니다.
- 기존 `isAskEnabled()`와 `issueAskSession(kakaoId)`의 호출 형태는 유지했습니다. 홈페이지는 `/ask?view=write`와 `/ask?view=mine`으로 복귀합니다. 전체 로그인 중단 시 기존 질문 쿠키에는 로그아웃용 값만 제공합니다.
- Share의 질문 모듈은 일부만 복사되어 있습니다. 통합 시 `C:\Users\pc\.codex\worktrees\dec26-homepage\edunote`의 홈페이지 API와 화면, 테스트, SQL을 원본으로 사용해 주세요. Share의 OAuth 코드와 `20261214190000_ask_oauth_state.sql`, `20261214210100_kakao_account_unlink.sql`은 Share 작업본이 원본입니다. `src/proxy.ts`와 `vercel.json`은 양측 변경을 대조합니다.
- 미커밋 폴더를 통째로 복사하거나 스테이징하지 않습니다. 이번 문서에는 DB 적용, 설정 활성화, 배포 승인이 포함되지 않습니다.

## 홈페이지 작업본에 반영한 내용

- 본인 질문 20건 단위 탐색, 승인 대기 중인 글을 포함한 공개 철회, 삭제 확인 및 재접수 처리
- 담당자 사진 열람 시 권한과 만료 재검증, 일반 사용자와 편집자의 직접 파일 접근 차단
- 작성자 로그아웃·계정 전환과 제출 시 세션 재검증, 만 14세 이상 자가 확인, 개인정보 안내
- `20261214200000_homepage_question_lifecycle.sql` 신규 작성, 파일 삭제 실패 시 재처리 및 고아 사진 정리
- 두 작업본을 따로 유지한 채 `node scripts/check-homepage-share.mjs`로 모의 검증

웹훅과 재시도 경로는 각각 `/api/webhooks/kakao-unlink`, `/api/cron/kakao-unlink`입니다. 실제 계정으로 웹훅을 시험할 때는 기존 학생 계정과 분리한 검증 전용 계정을 사용합니다.
