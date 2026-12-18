# EduNote

영어 학원 강사를 위한 수업·학생 관리, 시험 채점, 성적표 공유 웹 서비스입니다. 반과 주차를 만들고 시험 자료를 등록한 뒤, 학생 답안을 채점해 결과를 공유 링크나 문자로 전달합니다.

## 무엇을 할 수 있나요?

| 작업 | 기능 |
| --- | --- |
| 수업·학생 관리 | 반과 주차별로 진단평가, 단어 시험, 과제, 출결을 관리합니다. 학생 등록과 반 이동, 클리닉 수업 편성·출석도 지원합니다. |
| 시험 준비 | 주차별 시험지에서 문항과 정답 근거를 추출하고, 기출·교재를 문제은행에 등록해 검색합니다. 단어장을 가져와 단어 시험지를 만들고 인쇄할 수 있습니다. |
| 답안 채점 | 학생 답안 사진·PDF를 올려 OCR로 읽고, 모의고사 OMR은 일괄 처리할 수 있습니다. 강사가 인식 결과와 서술형 채점을 확인하고 확정합니다. |
| 성적 분석·공유 | 주차별 점수 추이, 유형별 취약점, 오답을 살펴봅니다. 학생·학부모 공유 링크로 결과, 성적표, 다시풀기를 제공하고 Solapi로 성적표와 안내 문자를 발송합니다. |
| 운영 관리 | 강사 가입 승인, 서비스별 비용 조회, 운영 오류 알림을 관리합니다. |

## PDF 업로드 흐름

| 어디에 올리나요? | 어떤 결과가 나오나요? |
| --- | --- |
| **주차별 시험** | 문제지 또는 문제·해설 통합 PDF를 읽어 문항 목록과 정답 근거를 확인하고 **정답 검토 초안**을 만듭니다. 별도 정답·해설 PDF도 함께 올릴 수 있습니다. 초안을 검토하고 확정하는 단계에서 정답을 반영합니다. [정답 검토 코드](src/lib/week-answer-review-server.ts) |
| **문제은행 · 기출** | 영어 독해 18~45번을 기준으로 문제를 추출하고, 해설 파일의 내용을 실제 저장된 문항 번호에 연결합니다. 빠진 번호는 다시 확인하고, 도표·그림 문항에는 원본 영역을 연결합니다. [기출 추출 코드](src/lib/llm/exam-bank.ts) |
| **문제은행 · 교재** | 강·회차별로 공통 지문과 문항을 묶고, 텍스트층의 원문을 읽어 원본 이미지와 대조한 뒤 풀이·어휘를 보완합니다. 처리 결과는 지문 묶음 단위로 저장해 중단 후 검증한 구간을 재사용합니다. [교재 처리 코드](src/lib/book-pdf/native-pipeline.ts) |
| **모의고사 · 채점표** | 문제지와 정답표 등에서 1~45번의 정답·유형·배점을 추출합니다. 채점표를 확인한 뒤 학생 답안을 OCR 또는 OMR로 처리합니다. [모의고사 추출 코드](src/lib/llm/mock-exam.ts) |

운영에서 백그라운드 처리가 설정된 업로드는 Supabase Storage에 파일을 올린 뒤 Cloud Run 워커에 작업을 맡깁니다. 기출·교재의 Anthropic Batch 작업은 대기 중 워커를 종료하고, 예약 실행에서 결과와 저장된 체크포인트를 확인해 이어 처리합니다. 업로드 화면에서는 처리현황과 문항별 결손 사유를 확인할 수 있습니다. [PDF 워커 운영 가이드](docs/GCP_PDF_WORKER_SETUP.md)

왜 페이지 분할과 문항 목록 방식이 달라졌는지, 실험별 결과와 운영 비용·시간 표는 [PDF 업로드 실험 기록](docs/experiments/pdf-ingestion.md)에 정리되어 있습니다.

## 로컬에서 실행하기

웹 실행에는 npm과 개발용 Supabase 프로젝트가 필요합니다. Node.js는 현재 PDF 워커 이미지와 같은 **24 버전**을 권장합니다. 웹을 처음 실행할 때 다음 순서로 설정합니다.

1. `npm ci`로 저장소에 기록된 의존성을 설치합니다.
2. [`.env.example`](.env.example)을 `.env.local`로 복사하고 아래 개발 환경 값을 채웁니다.
3. 새 개발 DB는 [초기 스키마](supabase/migrations/20260323160235_remote_schema.sql)부터 [마이그레이션](supabase/migrations/)을 순서대로 적용합니다. 기존 개발 DB는 적용 현황을 확인해 누락된 마이그레이션만 Supabase SQL Editor에서 실행합니다.
4. `npm run dev`를 실행하고 [http://localhost:3000](http://localhost:3000)을 엽니다.

### 환경변수

| 범위 | 변수 | 용도 |
| --- | --- | --- |
| Supabase 접속 | `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` | 개발 프로젝트의 로그인과 웹 연결 |
| 서버 저장 | `SUPABASE_SERVICE_ROLE_KEY`, `DATABASE_URL`, `DATABASE_CA_CERT` | 서버 전용 작업과 트랜잭션 저장. `DATABASE_URL`은 `edunote_app` 전용 역할의 transaction pooler 연결이며 포트는 `6543`입니다. 필요한 경우 TLS CA 인증서를 설정합니다. |
| 링크·환경 | `NEXT_PUBLIC_APP_URL`, `NEXT_PUBLIC_DB_ENV` | 공유 링크의 기준 주소와 개발 화면의 DB 환경 표시 |
| AI·OCR | `EDUNOTE_LLM_PROVIDER`, `OPENAI_API_KEY` 또는 `ANTHROPIC_API_KEY`, `CLOVA_OCR_API_URL`, `CLOVA_OCR_SECRET` | PDF 추출·채점과 답안 이미지 인식을 사용할 때 설정 |
| 문자 | `SOLAPI_API_KEY`, `SOLAPI_API_SECRET`, `SOLAPI_SENDER` | 문자 발송을 사용할 때 설정 |

로컬 `.env.local`은 개발 DB에 연결하고 운영 DB는 별도 Supabase 프로젝트와 Vercel 환경변수로 관리합니다. LLM 전환은 [신규 작업 설정과 DB 적용 순서](docs/LLM_PDF_ROUTING.md)를 따릅니다. 워커의 환경변수는 Cloud Run에 별도로 설정하며, 필요한 항목은 [환경변수 예시](.env.example)와 [PDF 워커 운영 가이드](docs/GCP_PDF_WORKER_SETUP.md)를 참고합니다. [트랜잭션 연결 설정](src/lib/db/pool-config.ts)

## 검증

| 명령 | 범위 |
| --- | --- |
| `npm run check` | TypeScript 검사, ESLint, Vitest 유닛 테스트 |
| `npm test` | 유닛 테스트만 실행 |
| `npm run test:api` | 로컬 개발 서버와 개발 DB를 사용하는 API 통합 테스트 |
| `npm run test:parse` | PDF 추출 결과를 저장된 기준값과 비교합니다. 실제 LLM 호출로 과금되므로 사용자 요청이 있을 때 실행합니다. |
| `npm run build:worker` | Cloud Run용 PDF 워커 번들 빌드 |

협업·검증·마이그레이션 규칙은 [AGENTS.md](AGENTS.md), UI 디자인 사양은 [design.md](design.md)를 따릅니다.

## 운영

- **웹 배포**는 `npm run check` 통과 → 최신 `main`에 병합·푸시 → Vercel Git 연동 자동 배포 순서로 진행합니다. 배포 후 운영 도메인이 새 `origin/main`의 커밋을 가리키는지 확인합니다. [운영 배포 규칙](AGENTS.md#운영-배포-필수)
- **PDF 워커**는 Cloud Run Jobs에서 실행하고, Batch 결과 확인과 재개는 Cloud Tasks로 예약합니다. 워커를 수정할 때는 이미지 빌드와 Job 업데이트 절차를 따릅니다. [워커 운영 가이드](docs/GCP_PDF_WORKER_SETUP.md)
- **예약 작업**은 Vercel Cron으로 공유 링크 갱신, 운영 비용 동기화, 카카오 알림 유지보수를 실행합니다. GitHub Actions의 DB 백업은 역할·스키마·데이터와 인증 사용자 메타데이터를 S3에 보관하도록 구성되어 있습니다. [Cron 설정](vercel.json) · [DB 백업 워크플로](.github/workflows/db-backup.yml)
- **비용과 오류**는 관리자 비용 관리 화면과 Sentry·카카오 알림으로 확인합니다. [비용 관리 설정](docs/COST_MANAGEMENT_SETUP.md) · [운영 오류 알림 설정](docs/OPERATIONAL_ALERTS_SETUP.md)

## 기술 구성과 저장소 구조

Next.js App Router·React·TypeScript로 웹과 API를 구성하고, Supabase의 PostgreSQL·Auth·Storage를 사용합니다. PDF·이미지 처리에는 unpdf, pdf-lib, sharp, PDFium 등을 사용합니다. [OpenAI 또는 Anthropic](docs/LLM_PDF_ROUTING.md)과 Naver CLOVA OCR은 파싱·채점에, Solapi는 메시지 발송에 사용합니다.

| 경로 | 역할 |
| --- | --- |
| [`src/app/`](src/app/) | 강사 화면, 공개 공유·성적표, API Route Handlers |
| [`src/components/`](src/components/) | 채점, 문제은행, 학부모 공유 화면의 UI |
| [`src/lib/`](src/lib/) | PDF 추출·검증, 채점, DB·외부 API 연동 |
| [`scripts/`](scripts/) | 워커 진입점·빌드와 파싱 실험 스크립트 |
| [`supabase/migrations/`](supabase/migrations/) | DB 스키마·권한·트랜잭션 변경 |
| [`tests/`](tests/) | 유닛 테스트, API 통합 테스트, 검증용 기준 데이터 |
| [`docs/`](docs/) | 운영 설정, 실험 결과, 설계와 작업 기록 |
