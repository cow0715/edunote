# 로드맵 / 알려진 한계

현재 운영 중인 상태와, 아직 붙이지 않은 작업을 정리한 문서입니다.

이 서비스는 사용자 1명(학원 원장) 환경에 맞춰 의도적으로 스코프를 좁힌 상태입니다.
아래 항목들은 지금 없어도 운영에 지장이 없지만, **사용자나 데이터가 늘어나면 반드시 필요한 작업**입니다.

## 우선순위

| 순위 | 항목 | 현재 상태 | 예상 공수 |
|---|---|---|---|
| 1 | **DB 백업 / 복구** | 앱 레벨 JSON 덤프 (부분 커버리지) | 0.5일 |
| 2 | 비밀번호 재설정 | 없음 | 0.5일 |
| 3 | 데모 환경 | 없음 | 1일 |
| 4 | 세션 정책 | Supabase 기본값 | 0.5일 |
| 5 | 권한 모델 점검 | 앱 레벨 검사 의존 | 1일 |
| 6 | 테스트 | 거의 없음 | 지속 |

---

## 1. DB 백업 / 복구 ← 최우선

### 현재 동작

- Vercel Cron이 매일 03:00(KST)에 `/api/cron/backup` 호출
- 앱에서 테이블을 조회해 JSON으로 직렬화 → Supabase Storage(`backup` 버킷) 저장
- 환경변수 설정 시 외부 S3/R2로 이중 업로드
- 복원은 `/api/backup/restore` 수동 호출 (호출하는 UI는 제거된 상태)

### 한계

1. **커버리지 부족** — 대상 테이블이 `RESTORE_ORDER` 배열에 하드코딩되어 있음. **전체 41개 중 14개만 포함**되며, 스키마가 커져도 자동 반영되지 않음. 모의고사·어휘·문항은행·성적표·클리닉 관련 테이블이 모두 빠져 있음
2. **일관성 미보장** — 테이블별로 순차 조회하므로 단일 시점 스냅샷이 아님. 덤프 도중 데이터가 변경되면 서로 다른 시점의 데이터가 섞임
3. **복원이 파괴적** — 전체 truncate 후 삽입하는 방식이며 롤백이 없음. 중간에 실패하면 **기존 데이터가 사라진 채로 중단됨**. 즉 복원 시도 자체가 현재 상태보다 나쁜 결과를 만들 수 있음
4. **스키마 미포함** — 제약·인덱스·시퀀스·함수·RLS 정책은 백업되지 않음. 스키마 복구는 마이그레이션 파일에 의존
5. **파일 미포함** — Storage에 저장된 답안지 이미지는 백업 대상이 아님

**결론: 백업은 애플리케이션이 아니라 DB 레이어에서 수행해야 한다.**

### 계획

#### 단기 — 현재 백업 비활성화

불완전한 백업이 "백업이 있다"는 오인을 만드는 상태가, 백업이 없다는 걸 아는 상태보다 위험합니다. DB 레벨 백업을 붙이기 전까지 내립니다.

- [ ] `vercel.json`의 cron 항목 제거
- [ ] `/api/backup`, `/api/backup/restore`, `/api/cron/backup` 제거
- [ ] `backup_log` 테이블 처리 결정 (유지 / 드롭)
- [ ] `src/lib/s3-backup.ts` 정리
- [ ] README의 백업 항목 수정

#### 본작업 A — Supabase 자동 백업 (권장)

- Free 티어는 자동 백업 없음. **Pro 플랜에서 일 1회 자동 백업 / 7일 보관** 제공
- PITR(Point-in-Time Recovery)은 별도 애드온
- 실제 학생 개인정보를 다루는 운영 서비스이므로 가장 정당한 선택
- 비용이 발생하므로 서비스 소유자와 협의 필요

#### 본작업 B — pg_dump 스케줄 백업 (무료)

GitHub Actions에서 일 1회 `pg_dump` 실행 → 암호화 후 오브젝트 스토리지 업로드.

```yaml
# .github/workflows/backup.yml
name: DB Backup

on:
  schedule:
    - cron: '0 18 * * *'   # 03:00 KST
  workflow_dispatch:

jobs:
  backup:
    runs-on: ubuntu-latest
    steps:
      - name: Install postgresql-client
        run: |
          sudo sh -c 'echo "deb http://apt.postgresql.org/pub/repos/apt $(lsb_release -cs)-pgdg main" > /etc/apt/sources.list.d/pgdg.list'
          curl -fsSL https://www.postgresql.org/media/keys/ACCC4CF8.asc | sudo gpg --dearmor -o /etc/apt/trusted.gpg.d/pgdg.gpg
          sudo apt-get update && sudo apt-get install -y postgresql-client-17

      - name: Dump
        env:
          DATABASE_URL: ${{ secrets.SUPABASE_DB_URL }}
        run: |
          pg_dump "$DATABASE_URL" \
            --format=custom \
            --no-owner --no-privileges \
            --file=backup.dump

      - name: Encrypt
        env:
          PASSPHRASE: ${{ secrets.BACKUP_PASSPHRASE }}
        run: |
          gpg --batch --yes --symmetric --cipher-algo AES256 \
            --passphrase "$PASSPHRASE" backup.dump

      - name: Upload
        env:
          AWS_ACCESS_KEY_ID: ${{ secrets.R2_ACCESS_KEY_ID }}
          AWS_SECRET_ACCESS_KEY: ${{ secrets.R2_SECRET_ACCESS_KEY }}
        run: |
          aws s3 cp backup.dump.gpg \
            "s3://edunote-backup/$(date +%Y%m%d).dump.gpg" \
            --endpoint-url "${{ secrets.R2_ENDPOINT }}"
```

**왜 Vercel이 아니라 GitHub Actions인가**

Vercel Functions에서는 `pg_dump`를 돌릴 수 없습니다.
- `pg_dump`는 시스템 바이너리인데 런타임에 `postgresql-client`가 없음. 번들에 포함하는 것은 함수 크기 제한과 버전 관리 때문에 비현실적
- 실행 시간 제한 (Hobby 최대 60초, Pro 최대 5분) — 데이터 증가 시 초과
- `/tmp` 512MB 제한

GitHub Actions는 원하는 버전의 클라이언트를 설치할 수 있고, 실행 시간이 6시간이며, Secrets 관리가 내장되어 있습니다.

**설계 근거**

- `--format=custom` — 압축되며, **단일 트랜잭션 스냅샷**으로 떠서 일관성이 보장됨. 앱 레벨 순차 조회의 근본 문제가 해결됨
- `--no-owner --no-privileges` — Supabase는 롤 구성이 다르므로 복원 시 권한 오류를 피하기 위해 필요
- 접속은 **Supavisor 세션 모드(5432) 커넥션 문자열** 사용. 트랜잭션 풀러(6543)로는 `pg_dump`가 동작하지 않음
- `pg_dump` 버전이 서버 Postgres 버전 이상이어야 함
- 암호화 필수 — 덤프에 학생 이름·연락처가 그대로 들어 있음
- 보관 주기는 버킷 lifecycle 규칙으로 관리 (예: 30일)

**운영상 주의**

- **저장소에 60일간 활동이 없으면 GitHub이 스케줄 워크플로를 자동 비활성화합니다.** 백업이 조용히 멈추므로, 실패·중단을 감지할 알림이 필요합니다
- Supabase 직접 연결은 IPv6가 기본이나 GitHub Actions 러너는 IPv4만 지원합니다. 반드시 풀러 주소를 사용해야 합니다
- Supabase Free 프로젝트는 비활성 기간이 길면 일시정지되어 백업도 함께 실패합니다

**복원**

```bash
gpg --decrypt backup.dump.gpg > backup.dump
pg_restore --clean --if-exists --no-owner --no-privileges \
  -d "$DATABASE_URL" backup.dump
```

#### Storage 파일 별도 백업

답안지 이미지 등 Storage 객체는 DB 덤프에 포함되지 않습니다. `rclone` 또는 S3 sync로 별도 주기 백업이 필요합니다.

#### 복원 리허설

**백업은 복원을 검증해야 백업입니다.** 분기 1회, 빈 Supabase 프로젝트에 실제로 복원해 성공 여부를 확인합니다. 검증하지 않은 백업은 있다고 볼 수 없습니다.

---

## 2. 비밀번호 재설정

### 현재
사용자가 1명이고 계정을 직접 발급해 전달하는 초대 방식이라, 셀프 가입 이후의 계정 관리 기능은 두지 않았습니다.
- 있음: 로그인 / 로그아웃 / 가입(관리자 승인제)
- 없음: 비밀번호 재설정, 비밀번호 변경, 이메일 변경

### 계획
Supabase Auth를 쓰고 있어 비용이 작습니다.
- [ ] `supabase.auth.resetPasswordForEmail()` — 재설정 메일 발송
- [ ] `/reset-password` 페이지 — 토큰 확인 후 `updateUser()`로 새 비밀번호 설정
- [ ] 설정 화면에 비밀번호 변경 추가
- [ ] Supabase 메일 템플릿 한글화

---

## 3. 데모 환경

### 현재
개발/운영 두 환경만 있습니다. 운영 DB에는 실제 학생 이름·연락처·답안지 이미지가 들어 있어 **외부에 공개할 수 없습니다.**

### 계획
- [ ] 데모 전용 Supabase 프로젝트 + Vercel 배포 추가
- [ ] 운영 데이터를 덤프해 개인정보 치환 후 적재 (아래 대상)
- [ ] 데모 계정 발급 및 README에 공개
- [ ] 공개 성적표 링크를 README에 직접 노출 (로그인 없이 결과물 확인 가능)
- [ ] 주기적 초기화 (데모 데이터 훼손 방지)

**익명화 대상**

| 테이블 | 컬럼 | 처리 |
|---|---|---|
| `student` | `name` | 가명 |
| `student` | `phone`, `father_phone`, `mother_phone` | NULL |
| `student` | `school`, `memo` | 일반화 / NULL |
| `student` | `share_token` | 재생성 |
| `teacher` | 이름, 이메일, `academy_phone` | 데모 값 |
| `teacher_memos` | 내용 | 삭제 |
| `message_log` | 전체 | 삭제 (문자 원문에 이름·연락처·링크 포함) |
| `report_card`, `mock_exam_report` | 저장된 리포트 본문 | 학생명 포함 여부 확인 후 치환 |
| Storage 답안지 이미지 | — | 제외 또는 샘플만 |

---

## 4. 세션 정책

### 현재
Supabase Auth 기본값. 액세스 토큰 1시간 만료 + 리프레시 토큰 자동 갱신으로, 명시적 로그아웃 전까지 세션이 유지됩니다.

사용자가 1명이고 개인 PC에서만 사용하는 환경이라 만료를 짧게 잡지 않았습니다.

### 계획 (사용자 확대 시)
- [ ] 유휴 만료(idle timeout) 도입 — 학원 공용 PC 사용 가능성 고려
- [ ] 절대 만료(absolute timeout) 도입
- [ ] 자동 로그아웃 전 경고 표시

---

## 5. 권한 모델 / RLS ← 우선순위 재조정 필요

### 현재
- `src/proxy.ts`에서 전역 인증 가드 (공개 경로 화이트리스트 방식)
- 서버 라우트 다수가 `createServiceClient`(service role)로 RLS를 우회하고 앱 레벨에서 권한 검사
- **마이그레이션 기준으로 42개 테이블 중 18개에 RLS enable이 없음**

RLS 미적용 테이블:
```
student, student_answer, student_vocab_answer, week_score, attendance,
teacher_memos, message_log, class, class_student, week,
exam_question, exam_question_choice, exam_question_tag,
concept_category, concept_tag, vocab_word, prompts, backup_log
```

### 위험

`NEXT_PUBLIC_SUPABASE_ANON_KEY`는 설계상 브라우저에 노출되며, Supabase는 `public` 스키마 테이블을 PostgREST로 자동 노출하고 `anon` 롤에 기본 권한을 부여합니다.

**RLS 비활성 + 기본 grant = anon key만으로 조회 가능**한 상태가 됩니다. 위 목록에는 `student`(이름·본인/부모 연락처·학교)와 `message_log`(학부모 발송 문자 원문)가 포함되어 있어, 미성년자 개인정보가 대상입니다.

추가로, 공개 페이지 대응을 위해 일부 테이블에 `for select using (true)` 정책이 부여되어 있습니다.

```sql
-- 20260325120000_class_public_read.sql
create policy "class_public_read" on class for select using (true);
-- 주석상 student, week, week_score 등도 동일 패턴
```

`using (true)`는 전체 공개와 같으므로, RLS가 켜져 있어도 실질적인 보호가 없습니다. 보호되는 것처럼 보이기 때문에 오히려 더 위험합니다.

### 원인

학부모 공개 페이지가 로그인 없이 데이터를 읽어야 하는 요구를, RLS 정책을 여는 방식으로 해결했습니다.
올바른 패턴은 이미 저장소 안에 있습니다.

| 경로 | 클라이언트 | 평가 |
|---|---|---|
| `/report-cards/[token]` | `createServiceClient()` | ✅ 서버에서 토큰 검증 후 조회 |
| `/share/[token]` | `createClient()` | ⚠️ anon 권한으로 동작 |

### 확인 (마이그레이션이 아니라 실제 DB 기준)

대시보드에서 수동으로 켰을 수 있으므로 운영 DB에서 직접 확인합니다.

```sql
select c.relname as table_name,
       c.relrowsecurity as rls_enabled,
       count(p.polname) as policies
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
left join pg_policy p on p.polrelid = c.oid
where n.nspname = 'public' and c.relkind = 'r'
group by 1,2 order by rls_enabled, table_name;

select tablename, policyname, cmd, qual from pg_policies
where schemaname = 'public' order by tablename;
```

실제 노출 여부 확인:

```bash
curl -s "https://<ref>.supabase.co/rest/v1/student?select=name,phone&limit=1" \
  -H "apikey: <anon key>"
```

### 계획 (순서 중요 — 정책부터 조이면 공개 페이지가 즉시 깨짐)

- [ ] 1. `/share/[token]`을 `createServiceClient()` 기반으로 전환 (`report-cards`와 동일 패턴)
- [ ] 2. 브라우저 직접 쿼리(`(admin)/exam-bank/page.tsx` 등)를 서버 라우트 경유로 정리
- [ ] 3. `using (true)` 정책 전면 제거
- [ ] 4. 18개 테이블 RLS enable
- [ ] 5. `authenticated` 대상 정책만 부여 (`teacher_id` 기준 격리)
- [ ] 6. `anon`은 기본 거부로 확정
- [ ] 7. service role 사용처를 배치·크론 등 꼭 필요한 곳으로 축소
- [ ] 8. 공개 토큰(`share_token`)의 추측 난이도 재검토

**영향 범위** — service role을 쓰는 서버 라우트(23곳)는 RLS를 우회하므로 영향 없음. 영향받는 것은 `createClient()` 사용처(28곳)와 브라우저 직접 쿼리뿐입니다.

---

## 6. 테스트

### 현재
파싱 검증용 스크립트 수준의 테스트만 있습니다.

### 계획
전면 도입보다, 깨졌을 때 피해가 큰 곳부터 우선 적용합니다.
- [ ] 채점 로직 — 정답 판정, 배치 분할 경계(30개), 부분 실패 처리
- [ ] LLM 응답 파서 — 코드펜스·주석 혼입, 잘린 JSON 복구
- [ ] 성적 집계 — 주차별 점수, 개념별 오답 집계
- [ ] OCR 레이아웃 판별 — 1단/2단 분기

---

## 7. 검토 항목

- 에러 모니터링 도구 도입 (현재 로그는 Vercel 콘솔에 의존)
- LLM 호출 비용·토큰 사용량 추적
- 대용량 PDF 업로드 시 처리 시간 및 타임아웃 대응
- 이미지 최적화 및 Storage 용량 관리
