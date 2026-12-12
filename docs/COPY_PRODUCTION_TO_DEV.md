# 운영 데이터를 개발로 복사

## 관리자 비밀번호 없는 API 복사 경로

`scripts/copy-production-via-api.mjs`는 기존 Supabase service role 연결과 관리자 도구를 함께 사용하는 별도 경로다. 운영에는 REST GET/HEAD와 Storage 목록/다운로드만 사용한다. Auth 비밀번호/해시/세션은 복사하지 않으며, 사용자 승인 후 ID·이메일 비교값으로 확인한 기존 개발 계정에 `teacher.auth_id`만 연결한다.

이 경로는 `.local-data-copies/api-copy-tables.json`의 관리자 조회 테이블 목록과 `api-copy-auth-map.json`의 승인된 계정 매핑이 필요하다. `20261029090950_dev_copy_staging.sql`의 임시 테이블은 개발에서만 명시적으로 활성화하며, RLS를 켜고 service_role만 접근하도록 제한한다.

```powershell
node scripts/copy-production-via-api.mjs --run=복사용UUID --confirm=otlyfjciikngdoazjusq
```

스크립트는 개발 public 데이터·파일을 백업하고, 운영 public 데이터를 임시 테이블에 넣으며, 파일을 복사해 SHA-256을 확인한다. PostgreSQL bigint는 원본 JSON 숫자 그대로 전달한다. 테이블별 원본·백업은 `.local-data-copies/<UUID>/*.jsonl`, 파일 백업은 같은 폴더의 `.bin`과 `storage-backup.json`, 검증 결과는 `complete.json`에 저장한다. source JSON은 원본 그대로 보관하며 개발에 넣는 URL과 교사 로그인 연결만 변환한다.

`READY` 후에도 실제 public 테이블은 교체 전이다. 관리자 도구에서 **개발 프로젝트를 대상으로** `scripts/finalize-dev-copy.sql`의 BEGIN 직후에 아래 설정을 넣어 실행한다. 마지막 교체는 단일 트랜잭션이다. 운영 원본과 개발 백업의 테이블 이름을 각각 현재 개발 스키마와 비교하고, 행 수·기존 개발 계정 연결·외래키를 검사한 뒤 commit한다. 기존 개발 Auth 계정과 로그인 세션은 유지한다.

```sql
SET LOCAL edunote.target_project_ref='otlyfjciikngdoazjusq';
SET LOCAL edunote.copy_run='복사용UUID';
```

마이그레이션으로 테이블을 추가하거나 제거했다면 두 DB의 복사 대상 목록을 확인한 뒤 `api-copy-tables.json`을 갱신해 새 복사를 준비한다. 기존 개발 전용 `edunote_dev_tools.apply_copy` 함수에는 50개 테이블 고정 검사가 남아 있다. 갱신한 목록은 `scripts/finalize-dev-copy.sql`로 최종화한다. 관리자 도구의 요청이 만료되면 개발 postgres 연결에서 같은 설정을 넣은 SQL 파일을 `psql`로 실행한다.

운영 DB와 Storage를 아우르는 일관된 스냅샷은 아니다. 실행 중 운영의 추가/삭제가 발견되면 최종화 전에 중단한다. Storage는 DB 트랜잭션과 별개여서 일부 파일이 먼저 복사될 수 있으며, 기존 개발 파일을 덮어쓴 경우 `restore-dev-storage.mjs`로 백업에서 복구할 수 있다. 개발 원본 행도 임시 테이블의 `backup` 데이터와 로컬 JSONL에 보존된다. 원본 Auth 계정을 변경하지 않으므로 개발에서 운영 비밀번호를 사용할 필요가 없다.

DB 원복이 필요하면 같은 개발 관리자 트랜잭션에 `SET LOCAL edunote.copy_kind='backup';`를 추가해 동일 SQL을 실행한다. 임시 테이블의 백업 public 행을 복원하고 기존 개발 Auth는 유지한다. 임시 테이블을 정리하기 전까지 이 원복 경로를 사용할 수 있다. 임시 공간은 일반 사용자에게 권한이 없으며, 백업 보존 필요성을 확인한 뒤 별도로 정리한다.

개발의 SMS 키와 자동 PDF 워커 플래그는 복사 중 비활성화한다. 이전 값은 해당 백업 폴더의 `dev-outbound-before.local`에 보존하며, 실제 수신자에게 발송되지 않는 구성이 마련되기 전에는 복원하지 않는다. 익명 DB 접근 차단으로 공유 페이지 메타데이터의 학생 이름은 기본 제목으로 대체될 수 있으나, 공유 API의 서버 조회 경로는 유지된다.

아래는 PostgreSQL 관리자 URL과 `psql`/`pg_dump`를 사용할 수 있을 때의 원래 복사 경로다.

운영 DB는 PostgreSQL 세션을 읽기 전용으로 강제하며 Storage는 목록/다운로드만 호출한다. **이 문서의 실행 명령은 개발 데이터를 교체한다.** 스크립트 작성 자체로 복사를 실행하지는 않는다.

## 준비

- Node.js 22.16 이상(내장 `util.parseEnv`), `npm ci`로 설치한 프로젝트 의존성.
- `psql`, `pg_dump`를 PATH에 설치한다. pg_dump는 운영 서버와 같은 major 버전 권장(서버보다 오래된 버전은 실패한다).
- 개발 DB에 필요한 migration을 먼저 적용한다. 스키마/함수/RLS/Storage 정책/확장/Edge Functions/로그인 공급자 설정은 복사하지 않는다. 개발에서 추가한 컬럼은 기본값/nullable이어야 하며, 호환되지 않으면 DB 적용을 롤백한다.
- 실제 개인정보를 복사하기 전에 개발 DB의 익명 접근을 닫아야 한다. 스크립트는 `public` 테이블/뷰에 대한 익명 DML 권한과 사용자 정의 RPC 실행 권한이 남아 있으면 미리보기 단계에서도 중단한다. 로그인 사용자와 서버 서비스 역할은 계속 사용할 수 있다.
- `.env.local`은 **개발 프로젝트**의 `NEXT_PUBLIC_SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`를 사용해야 한다.
- 개발 앱, PDF 워커, 예약 작업/cron, DB Webhook 등 자동 실행을 중지한다. 개발 `.env.local`의 `SOLAPI_API_KEY`, `SOLAPI_API_SECRET`을 비우고 다른 실제 발송 연동도 해제한다. 스크립트는 문자 키가 있으면 실행을 차단한다. 재시작할 때도 실제 발송 키를 넣지 않는다.
- 복사는 개인정보와 로그인 비밀번호 해시를 포함한 원본 데이터다. 로컬 개발 전용으로 취급하고 개발 사이트를 공개하지 않는다. 자동 익명화는 하지 않는다.

루트에 `.env.copy-production.local` 파일을 직접 만든다(이미 `.env*` 규칙으로 Git에서 제외됨). 비밀값을 채팅/명령행 인수에 붙이지 않는다.

```dotenv
COPY_PROD_URL=https://운영ref.supabase.co
COPY_PROD_SERVICE_ROLE_KEY=운영_서버전용_service_role_또는_secret_key
COPY_PROD_DB_URL=postgresql://postgres:URL인코딩한비밀번호@db.운영ref.supabase.co:5432/postgres
COPY_DEV_PROJECT_REF=개발ref
COPY_DEV_DB_URL=postgresql://postgres:URL인코딩한비밀번호@db.개발ref.supabase.co:5432/postgres
COPY_DEV_SERVICES_STOPPED=yes
```

IPv4 환경에서는 대시보드 Connect의 **Session pooler(5432)** URL을 사용한다. 사용자명은 `postgres.<ref>`, DB는 `postgres`. Transaction pooler(6543), custom domain, URL query 옵션은 허용하지 않는다. 비밀번호의 `@`, `#`, `%` 등은 URL 인코딩한다. DB 접속 정보는 자식 프로세스 환경변수로 전달되며 명령행에 노출하지 않는다. 운영 DB 자격증명 자체도 읽기 전용으로 제한하면 방어를 더할 수 있지만 이 스크립트의 검증은 postgres 접속 형식을 기준으로 한다.

`.env.local`의 `DATABASE_URL`이 `edunote_app.<ref>` 사용자이면 일반 앱 전용 계정이다. 이 계정은 백업/복원에 사용하지 않는다. `COPY_PROD_DB_URL`, `COPY_DEV_DB_URL`에는 각각 postgres 관리자 연결을 별도로 입력한다. Vercel의 Secret 타입 DB URL은 다시 읽을 수 없으므로 Supabase Connect와 기존에 보관한 DB 비밀번호를 사용한다. 복사를 위해 운영 비밀번호를 임의로 재설정하지 않는다.

2026-10-29 개발에는 `20261029085913_align_dev_access_for_production_copy.sql`을 적용했다. 이 파일은 기본 실행에서는 변경 없이 건너뛰며, 개발에서만 세션 설정 `edunote.target_project_ref=otlyfjciikngdoazjusq`로 명시적으로 활성화한다. **운영에는 이 설정을 주지 않는다.** 운영의 public/Storage 정책을 맞추고 함수 2개와 vector 확장을 추가한 뒤 개발에만 익명 테이블/뷰/RPC 차단을 덧붙였다. 원래 권한 메타데이터는 `.local-data-copies/access-alignment-20261029/`에 보관한다.

## 실행

프로젝트 루트 PowerShell에서:

```powershell
# DB 구조와 Storage 전체 목록 조회만 수행
node scripts/copy-production-to-dev.mjs

# 출력된 개발 ref를 확인한 뒤 실제 복사
node scripts/copy-production-to-dev.mjs --apply --confirm=개발ref
```

운영 쓰기가 적은 시간에 실행한다. DB dump 자체는 일관된 스냅샷이지만 DB와 Storage 전체를 묶는 트랜잭션은 없다. 실행 중 운영 데이터/파일이 바뀌면 최종 행 수 검사나 다운로드가 실패할 수 있으며, 그 경우 조용한 시간에 다시 실행한다.

실행 순서:

1. 운영/개발이 서로 다른지, 개발 ref가 `.env.local` 및 개발 DB 접속 URL과 일치하는지 확인한다.
2. 테이블/컬럼 타입과 기존 버킷 설정을 검사한다. 파티션 테이블은 안전을 위해 지원하지 않는다.
3. `.local-data-copies/<시각>/`에 기존 개발 `public`/`auth` 전체 데이터를 백업하고, 개발 Storage의 모든 실제 파일과 SHA-256/원래 경로 목록을 저장한다. 백업 실패 시 복사를 진행하지 않는다.
4. 운영 `public` 테이블/시퀀스와 `auth.users`, `auth.identities`를 dump한다. 운영 기본 프로젝트 URL을 개발 URL로 치환한다.
5. 같은 버킷/경로로 실제 파일을 복사하고 개발에서 다시 다운로드해 SHA-256을 비교한다. 개발 전용 파일은 남기고 같은 경로의 파일은 덮어쓴다. 없는 버킷은 만들며 기존 버킷의 설정은 변경하지 않는다.
6. 하나의 개발 DB 트랜잭션에서 `public` 전체, 사용자/identity와 그 외래키 종속 테이블을 비우고 데이터를 넣는다. 개발 전용 테이블도 비워진다. 자동 트리거/웹훅을 막기 위해 복원 중 `session_replication_role=replica`를 사용한다. 다른 스키마로 교체 영향이 확장되면 중단한다.
7. 외래키와 복사한 테이블의 행 수를 검증한 뒤 commit한다. 실패하면 DB는 롤백된다. 시퀀스 값은 PostgreSQL 특성상 일부 변경이 남을 수 있으므로 실패 시 백업 복구 또는 재실행한다.

운영 사용자 UUID와 비밀번호 해시는 유지된다. 기존 개발 로그인 세션은 사라지고 다시 로그인해야 한다. 운영 세션/refresh token/MFA/OAuth 설정은 복사하지 않는다. MFA 계정이나 외부 로그인은 개발용 Auth 설정/계정 조정이 필요할 수 있다. Storage 객체의 소유자/생성일/ID는 보존하지 않으며 소유자 기반 RLS가 있다면 개발에서 따로 조정해야 한다. 경로 기반 접근은 동일 경로를 유지한다. 기존 signed URL은 재발급해야 한다. DB 이외에 하드코딩된 운영 URL은 변경하지 않는다.

## 실패 시 복구

**DB와 Storage를 동시에 되돌리는 트랜잭션은 없다.** 파일 복사 중 실패하면 개발 Storage에 일부 변경이 남을 수 있다. 개발 앱/워커를 중지한 상태에서 아래를 수행한다. 스크립트는 개인정보 유출 방지를 위해 PostgreSQL/Storage 오류 원문을 출력하지 않으므로 접속, 권한, migration, 버킷 제한, 디스크 여유를 확인한다.

Storage에서 덮어쓴 기존 파일 복구:

```powershell
node scripts/restore-dev-storage.mjs .local-data-copies/백업폴더 --confirm=개발ref
```

백업 파일 전체의 SHA-256을 확인한 후 업로드한다. 새로 생긴 버킷/파일은 삭제하지 않는다. 완전히 이전 상태로 돌리려면 manifest와 비교해 새 항목을 개발 대시보드에서 제거한다. 백업 파일 내용은 원래대로 복원되지만 Storage의 객체 ID/소유권/생성시각은 복원되지 않는다.

DB 복구는 `psql`의 PGHOST/PGPORT/PGUSER/PGPASSWORD/PGDATABASE/PGSSLMODE 환경변수를 **개발 접속 정보로** 설정한 전용 PowerShell에서 수행한다. 비밀번호는 명령 이력에 남기지 않도록 보안 입력을 사용한다. `restore-dev.sql`은 스키마를 유지하면서 개발의 public/auth 데이터를 백업 시점으로 교체한다.

```powershell
# 개발 접속 환경변수 설정 및 대상 확인 후 실행(운영 접속에서는 절대 실행하지 않음)
psql -X -v ON_ERROR_STOP=1 --file .local-data-copies/백업폴더/restore-dev.sql
```

백업에는 실제 학생 데이터/비밀번호 해시/원본 파일이 있으므로 외부 공유하지 않는다. Git에서 제외되지만 접근 권한은 운영체제 ACL도 확인한다(Windows에서는 mode가 ACL을 대신하지 않음). 테스트/복구가 끝나면 보존 필요성을 검토해 백업을 정리한다. 운영 egress와 개발 Storage 용량은 사용량에 반영될 수 있다.

공식 참고: [DB 및 Storage 이전](https://supabase.com/docs/guides/platform/migrating-within-supabase/backup-restore).
