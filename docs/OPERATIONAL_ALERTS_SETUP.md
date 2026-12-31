# 운영 오류 카카오톡 알림 설정

EduNote의 주요 서버 실패를 Sentry로 수집하고, 담당 개발자 한 명의 카카오톡 **나와의 채팅**으로 보낸다. 로컬과 Preview에서는 오류 수집, 웹훅 발송, 토큰 갱신 모두 비활성화된다.

## 수집하는 실패

### 예약 작업

운영에서만 정상 인증된 예약 요청의 완료 시각과 결과를 기록한다. 먼저 `20261231221500_schedule_health.sql`을 적용한다. 상태 조회는 관리자 SQL 편집기 또는 서버 전용 권한으로 수행한다.

```sql
select job, last_seen, last_success, outcome, consecutive_failures, warned_at
from public.schedule_health order by job;
```

- `ok`는 해당 핸들러가 정상 응답했음을 뜻한다. 수신자별 실제 전달을 보장하지 않는다. 문의 삭제 비활성, 공유 토큰 회전 생략, 검수 연동 보류는 `skipped`로 분류한다. 검수 동기화의 수동 요청과 연결 점검은 예약 성공으로 집계하지 않는다.
- Vercel 일일 실행은 28시간, Supabase 승인 동기화는 65분, Supabase 수업 알림 SQL은 15분간 실행 기록이 없으면 다음 관찰에서 지연으로 보고한다. 최초 관찰 전에는 테이블 초기화 시각부터 계산한다. 수업 알림은 활성 pg_cron의 최근 SQL 성공 시각을 본다. 이 작업의 연속 실패 횟수는 집계하지 않는다.
- 인증된 기존 예약 요청과 매일 한국 시간 19시 10분 예정인 상태 확인 작업에서 지연을 검사한다. 지연은 작업별 24시간에 한 번만 보고한다. 마지막 보고 시각은 실제 카카오 수신 확인 시각과 다르다. 업무 작업은 재실행하지 않는다.
- 실패와 지연은 기존 Sentry 운영 오류 경로를 사용한다. 카카오 토큰 갱신 실패는 기존 전달 장애로만 보고해 순환 발송을 막는다. 오류 원문과 작업 데이터는 상태 테이블에 넣지 않는다. 독립된 외부 감시가 없으므로 모든 스케줄러나 웹 전체가 중단되면 감지도 늦어진다.

### 업무 API

| API | 알림 범위 |
| --- | --- |
| `POST/PATCH /api/weeks/[id]/grade` | 채점·저장과 과제·메모 수정의 5xx 및 예외 |
| `PATCH /api/weeks/[id]/grade-confirm` | 서술형 확정 트랜잭션의 5xx와 예외 |
| `POST /api/weeks/[id]/ocr-exam-photo` | 사진 저장·검증, OCR 호출 및 결과 저장의 5xx와 예외 |
| `POST/PATCH /api/weeks/[id]/exam-photo-job` | 채점 작업 시작·정리·검토 저장의 5xx와 예외 |
| `POST /api/weeks/[id]/grade-vocab-photo` | 시험·점수 조회 및 사진·채점 저장의 5xx와 예외, 422로 응답하는 OCR·AI 공급자 장애 |
| `POST /api/report-dispatch` | 성적표 게시·발송 5xx, 발송 기록 저장 실패, Solapi 접수 단계의 인증·제한·잔액·네트워크·서버 장애 |
| `POST /api/exam-bank`, `POST /api/exam-bank/[id]/upload-explanation` | 문제지·해설지 등록, 원본 접근, 워커 실행 요청, 동기 파싱·저장 실패 |
| `POST /api/weeks/[id]/parse-answers` | 주차 정답 PDF 작업 접수, 원본 접근, 워커 실행 요청과 동기 처리 실패 |
| `POST /api/book-pdf`, PDF 작업 재실행과 교재 보류 구간 재개 | 교재 접수 서버 오류와 워커 실행 요청 실패 |
| Cloud Run `edunote-bank-pdf`, `edunote-week-pdf` | DB에 최종 실패로 기록한 문제지·해설지·주차 정답 작업과 교재 처리 중단. 교재의 검수 대기, 일반 품질 보류, 비용 상한에 따른 중단은 제외한다. |
| `POST /api/weeks/[id]/parse-vocab-pdf`, `parse-vocab-xlsx`, `vocab-words` | 단어장 PDF·엑셀 파싱 실패와 업로드에서 시작한 단어 저장 실패 |
| 주차 PDF `import-upload-url` | URL 발급 장애와 저장소 직접 PUT의 HTTP 5xx. PUT 상태는 소유 강사의 브라우저가 보고한다. 파일 거절, 브라우저 오프라인과 전송 취소는 제외한다. |
| 주차 정답 `answer-review` POST | 초안 DB 조회, 확정 원본 보관 및 정답 확정 RPC 장애. 기존 정답 변경 충돌과 교사의 검토 미완료는 제외한다. |
| 모의고사 `metadata`, `ocr`, `omr-batch` | 문제지·정답표·답안 판독 서비스, 채점 자료 조회, OCR 작업 및 결과 저장. 일괄 OMR 성적 저장 장애는 배치당 한 번이며 저신뢰·이름 매칭 검토는 제외한다. |
| 개별·모의고사 성적표 `send` | 발송 자료 조회·게시, Solapi 공급자 장애(배치당 한 번), 발송 이력 DB 저장 장애. 개별 수신자 거절은 제외한다. |

추가 경로는 기능·처리 단계와 함께 확인된 HTTP 상태, DB 오류 코드, 공급자 거절 코드 또는 판독 JSON 오류를 표시한다. 오류 원문, 파일명, 학생 정보와 전화번호는 전송하지 않는다.

입력 검증, 권한 거절, 채점 버전 충돌, 사진을 다시 촬영하라는 응답, 개별 전화번호 거절은 알림 조건에서 제외한다. 성적표 문자 발송이 HTTP 200으로 끝나더라도 확인된 Solapi 서비스 장애는 배치당 한 건을 기록한다. 오류 이벤트에는 고정 기능 코드, 실패 코드, 배포 버전만 담긴다. 카카오톡에는 기능명과 Sentry 이슈 링크를 보낸다.

## 한 번만 설정할 항목

1. [Vercel Marketplace의 Sentry](https://vercel.com/marketplace/sentry/sentry)에서 운영 EduNote 프로젝트를 연결한다. Sentry 프로젝트의 DSN을 `SENTRY_DSN`, 숫자 프로젝트 ID를 `SENTRY_ALERT_PROJECT_ID`, 조직의 이슈 도메인(예를 들어 `https://<organization>.sentry.io`)을 `SENTRY_ALERT_ISSUE_ORIGIN`에 등록한다.
2. [카카오디벨로퍼스](https://developers.kakao.com/)에서 카카오 로그인을 활성화하고 `talk_message` 동의 항목과 OAuth Redirect URI를 등록한다. 제품 링크 관리의 웹 도메인에 위 Sentry 이슈 도메인을 등록한다. 담당 개발자 계정으로 초기 로그인과 동의를 하고, [인가 코드를 토큰으로 교환](https://developers.kakao.com/docs/ko/kakaologin/rest-api#request-token)해 받은 리프레시 토큰을 `KAKAO_ALERT_INITIAL_REFRESH_TOKEN`에 입력한다. 앱의 REST API 키는 `KAKAO_ALERT_REST_API_KEY`, 클라이언트 시크릿이 활성화된 경우 그 값은 `KAKAO_ALERT_CLIENT_SECRET`에 입력한다. 인증 값과 토큰은 Vercel의 **Production** 환경변수에 저장한다.
3. [카카오 알림 마이그레이션](../supabase/migrations/20261118095239_kakao_operational_alerts.sql)을 프로젝트 규칙에 따라 개발 DB와 운영 DB의 SQL Editor에 적용한다. 운영 Vercel의 기존 `SUPABASE_SERVICE_ROLE_KEY`와 `CRON_SECRET`이 설정되어 있는지 확인한다.
4. Sentry에 [알림 액션용 내부 통합](https://docs.sentry.io/integrations/integration-platform/webhooks/issue-alerts/)을 만든다. 웹훅 URL은 운영 도메인의 `/api/webhooks/sentry-alert`로 지정하고 통합의 Client Secret을 `SENTRY_ALERT_WEBHOOK_SECRET`에 저장한다. `production`에서 새 이슈가 생성되거나 해결된 이슈가 재발하면 그 통합을 호출하도록 [알림](https://docs.sentry.io/product/monitors-and-alerts/alerts/create-alerts/)을 만든다. 카카오 전송 규칙에서는 `edunote_area:kakao-delivery`를 제외하고 이슈별 알림 빈도를 30분으로 제한한다. 인증 실패나 발송 장애 때도 알 수 있도록 운영 이메일 규칙은 별도로 둔다.
5. 설정을 반영해 운영에 배포한 뒤, `Authorization: Bearer <CRON_SECRET>` 헤더로 `POST /api/cron/kakao-alerts`를 한 번 호출한다. 응답 `202`, Sentry의 `EduNote alert-test: manual` 이슈, 나와의 채팅에 도착한 메시지, 메시지에서 열리는 이슈 링크를 확인한다. 다시 검증할 때는 기존 테스트 이슈와 알림 제한 시간을 확인한다.

일일 Cron은 05시 KST 시간대에 토큰과 오래된 발송 기록을 관리한다. 초기 토큰은 DB에 저장된 뒤 Vercel에서 제거할 수 있다. 카카오 동의를 다시 받아야 하면 새 리프레시 토큰을 발급하고, 새 값으로 `kakao_operational_token`의 단일 행을 갱신하면서 액세스 토큰과 만료 시각을 비운다. 배포 전 [발송 재시도 마이그레이션](../supabase/migrations/20261205160838_kakao_delivery_retry.sql)을 먼저 적용한다. 웹훅은 발송 전에 이벤트를 DB에 보관하고 2분간 발송 권한을 확보한다. 카카오 거절 시 HTTP 503을 반환하며 같은 웹훅의 재전송과 기존 일일 Cron(회당 최대 20건)이 미완료 이벤트를 재시도한다. 성공 응답을 기록한 이벤트는 다시 보내지 않는다. 카카오가 수신한 직후 연결이 끊기거나 DB에 완료를 기록하지 못하면 재시도에서 중복 수신할 수 있다. 재시도 마이그레이션 이전의 발송 이력은 재전송하지 않는다. 카카오 API의 성공 응답은 Vercel의 `[kakao-alert] message-delivered`로 확인하며, 오류 응답이 오면 상태 코드만 기록한다. 외부 발송에 실패하면 Sentry에서 `kakao-delivery` 오류를 확인할 수 있으며 이메일 규칙은 계속 적용된다.

워커 알림은 최신 `main`에서 [PDF 워커 이미지를 빌드](GCP_PDF_WORKER_SETUP.md)한 뒤 운영 `edunote-bank-pdf`, `edunote-week-pdf` 두 Job에 반영한다. 각 Job에 `PDF_WORKER_ALERT_ENV=production`을 설정하고 웹 운영과 동일한 `SENTRY_DSN`을 [Secret Manager로 주입](https://docs.cloud.google.com/run/docs/configuring/jobs/secrets)한다. Cloud Run 재시도 횟수는 현재 작업의 종료 판정과 동일하게 3회로 유지한다. 워커가 실패 상태를 저장하지 못한 경우에도 완료 상태 저장 장애를 보고한다. 원본 판독 결과가 교사의 검토를 요구하는 경우에는 작업을 보류한다. 프로세스가 알림 코드 실행 전에 강제 종료된 경우에는 Cloud Run 실행 로그를 확인한다.
