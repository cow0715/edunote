# EduNote LLM 및 PDF 운영 가이드

## 설정과 순서

- 운영 반영 전 개발 DB와 운영 DB에 각각 [OpenAI 정산](../supabase/migrations/20261215000100_openai_batch_cost.sql), [신규 묶음 예산 공유](../supabase/migrations/20261215000200_book_shared_budget.sql) 순서로 적용한다. 두 파일은 기존 작업을 재개하지 않는다. 기존에 중단된 교재와 지출 이력은 유지한다.
- 먼저 두 Cloud Run Job에 이 버전의 워커를 준비한다. 기존 웹에서 생성한 작업은 라우팅 정보가 없으므로 Anthropic으로 계속 처리한다. 진행 중인 작업이 있으면 해당 키와 재개 큐를 유지한다. 이전 워커는 새 작업에 저장된 설정을 해석하지 못한다.
- Vercel 서버와 두 워커에서 사용할 키를 각 환경의 서버 비밀값으로 관리한다. OpenAI는 `OPENAI_API_KEY`, Anthropic은 `ANTHROPIC_API_KEY`를 읽는다. 키를 PDF 작업, 브라우저, 저장소에 넣지 않는다. 웹은 `EDUNOTE_LLM_PROVIDER=openai` 또는 `anthropic`으로 새 작업의 공급자를 선택한다. 생략한 기존 환경의 기본값은 `anthropic`이다. 선택한 키가 없거나 요청이 실패해도 다른 공급자에 학생 자료를 재전송하지 않는다.
- 신규 작업은 웹이 `payload.llmRoute`에 업무별 모델과 묶음 처리 여부를 기록한다. 워커는 이 기록을 우선한다. 롤백할 때는 웹의 공급자를 이전 값으로 돌리고 이미 접수한 작업은 원래 워커와 공급자에서 마무리한다.
- 교재 전용 워커 설정 `BOOK_PDF_BATCH_ENABLED=false`는 신규 유료 배치 접수를 중지한다. 이미 접수된 응답 조회와 비용 정산은 가능하다. 예전 환경에서 이 값을 생략하면 기존 큐와 예산 검사가 적용된다. 유료 작업을 시작할 때는 재개 예약용 Cloud Tasks 큐와 권한, 비용 SQL, 대표 구간 승인을 확인한다. 기존 정지 큐를 자동으로 켜지 않는다.
- 비용 기록은 `COST_TRACKING_ENABLED=true`와 환경에 맞는 `COST_ENVIRONMENT`가 필요하다. 교재 배치 정산은 예약과 함께 별도로 수행한다. 화면은 크레딧 차감 전 모델별 추정치다. 잔액과 실제 청구액은 플랫폼에서 확인한다.

## 업무별 처리

[모델 목록](../src/lib/llm/models.ts)과 [업무 매핑](../src/lib/llm/tasks.ts)에서 선택한다. OpenAI 설정에서는 문자·예문·힌트·어휘 보완·교재 매핑과 보완은 Luna, 판독·채점·분석과 원본 대조는 Sol로 시작한다. 과거 이중 검증기는 독립 판독에 Astra를 사용한다. Terra와 기존 Claude 모델은 개발자 비교에 남긴다. 개발자 화면에서 직접 지정한 모델은 해당 실행에만 적용한다. CLOVA OCR과 SMS 발송은 독립 서비스다.

- 주차별 PDF는 텍스트 위치와 표지·발문·답란이 일치하면 무료로 목록을 구성한다. 유효한 모델 목록이 추출 텍스트와 충돌하면 기존 보정 1회를 원본 문제지만 사용한 독립 판독에 쓴다. 두 판독이 불일치하거나 인쇄된 총수나 실제 답란이 맞지 않으면 자동 확정을 중단한다. 근거를 찾지 못한 정답은 교사 검토 대상으로 유지한다.
- 기출 단건은 워커에서 일반 요청으로 처리한다. 18~45번은 문제 6묶음과 해설 8묶음이 기본이며, 각 요청에 전체 원본과 해당 번호를 전달한다. 별도 예열 없이 첫 요청 후 동시 실행은 최대 4개다. 잘린 출력은 쪼개고 누락·중복은 해당 번호만 보완한다. 장문 공통 부분이 불일치하면 그 세트를 재검사한다. 최초 포함 최대 3회이며 이미 저장된 처리 단계는 재사용한다. 어휘 보강은 별도다. 예전 `batch-v1` 작업은 기존 경로를 사용한다.
- 교재는 양쪽 열과 인쇄 근거를 확인하는 지원 교재 3종을 대상으로 한다. 줄바꿈, 전각 문자, 여러 괄호·정답 표기를 인식해도 원문 좌표와 정답 숫자는 추측하지 않는다. 지원 범위 밖의 이미지 스캔, 출처·정답이 누락된 자료, 식별자 불일치, 판독 범위를 넘는 지문은 보류할 수 있다. 동일한 파일을 다시 올려도 원본 해시가 같으면 기존 작업과 비용을 유지한다.
- 새 프로필 묶음은 연결이 모호한 지문이 기존 기준을 초과하면 해당 구간을 대표 검사에 포함한다. 문항 식별과 정답이 확인되고 별도 승인 절차가 있는 경우에만 허용한다. 대표 구간은 파일당 $0.50 이내다. 새 다권 묶음은 $5 × 파일 수를 공유하고, 단권 한도 $5와 파일당 1,000회 제한을 유지한다. 이미 사용한 비용과 미정산 예약액을 포함한다. 비용 초과와 품질 실패를 구분하고 접수 여부가 불분명한 경우 자동 재전송하지 않는다.

## 검증과 보관

`npm run check`와 `npm run build:worker`를 실행한다. 빈 체크아웃에서 Next 이미지 선언이 없으면 `npx next typegen`으로 생성한다. 모의 HTTP 검증은 `tests/unit/openai-routing.test.ts`, 배치와 비용은 `book-batch-transport.test.ts`, `openai-batch-sql.test.ts`, `book-shared-budget-sql.test.ts`를 사용한다. 운영 전에는 별도 승인을 받은 동일 기준 자료로 성공률·누락·정답 연결·첫 검토 가능 시간·완료 비용을 비교한다. `npm run test:parse`는 실제 비용이 발생한다.

OpenAI [Responses](https://developers.openai.com/api/reference/resources/responses/methods/create/)는 `store: false`를 사용한다. [캐시](https://developers.openai.com/api/docs/guides/prompt-caching)는 명시한 공통 부분만 사용하고, 입력에서 캐시 읽기와 쓰기를 각각 제외한 뒤 한 번씩 계산한다. 출력에는 추론 토큰이 포함된다. [Batch](https://developers.openai.com/api/docs/guides/batch)는 모델별 JSONL, 24시간 처리 창, 입력·결과 파일 생성 기준 각각 48시간 만료를 지정한다. 결과 보관 시간이 지나기 전에 회수해야 한다. 이 설정은 [전체 데이터 보관 정책](https://developers.openai.com/api/docs/guides/your-data)을 대체하지 않는다.

## 호출을 추가하거나 변경할 때

- 일반 서버 업무는 `src/lib/llm/client.ts`의 `callLlmTextDetailed({ task, content, maxTokens })`를 사용한다. 파일은 `buildFileBlock`으로 구성하고 결과의 `finishReason`을 확인한 후 업무별 파서에 전달한다. 비교 도구는 `createLlmExecution`의 재정의를 해당 실행에만 넘긴다.
- 모델을 바꾸려면 `models.ts`의 기능과 가격, `tasks.ts`의 업무 매핑, 배치 정산 SQL의 가격을 함께 확인한다. 진행 중인 모델은 카탈로그에 유지한다. 기존 교재 교차 검증의 두 번째 모델은 `bookVerificationModel`에서 선택한다.
- PDF는 접수 시 `newPdfRoute`로 저장하고 워커에서 `readPdfRoute`로 복원한다. 기존 종류에 필수 업무를 추가할 때는 기존 바인딩 목록을 구버전으로 유지하고 새 형식을 구분한다. 저장하지 않은 업무나 다른 모델은 워커가 차단한다.
- 공급자 추가 시 `types.ts`, `tasks.ts`, `models.ts`, `providers/`, 클라이언트의 PROVIDERS를 갱신한다. PDF에는 `routing.ts` 검증, `scripts/pdf-worker.ts`의 키 확인, `batch-provider.ts`의 어댑터 등록과 요청 형식, 모델별 분할 규칙, 결과 및 오류 정규화, 토큰 계산과 비용 예약·정산 및 사용량 집계를 함께 추가한다. 기존 공급자 분기로 암묵적으로 보내지 않는다.

워커는 저장된 경로의 공급자와 중단 신호를 `createPdfBatchProvider(provider, signal)`에 전달한다. 개별 생성 함수는 `createOpenAIPdfBatchProvider`, `createAnthropicPdfBatchProvider`다. SDK 생성은 각각 `createOpenAIClient`, `createAnthropicClient`가 맡는다. 배치 예약, 체크포인트, 중복 방지 및 정산 순서는 `batch-transport.ts`에 유지한다.

## OpenAI 검증 명령어

워크트리 루트에서 Node 24로 실행한다. 아래 명령은 모두 무료 미리보기다. 키 없이도 모델, 가정한 입력·출력 토큰, 예상 USD, HTTP 요청 한도를 표시한다.

| 명령 | 유료 실행 시 검사하는 항목 | 가정한 입력 / 출력 |
| --- | --- | --- |
| `npm run test:llm:smoke` | 문자 발송 없이 고정 문자열 응답 확인 | 100 / 32 |
| `npm run test:llm:vocab` | 기존 42개 사례를 업무 기본 모델로 채점하고 누락, 중복 및 잠정 기대값과의 차이 확인 | 5,000 / 3,000 |
| `npm run test:llm:pdf` | 메모리에서 만든 한 페이지 PDF의 식별 문자열 판독 | 2,000 / 256 |
| `npm run test:llm:grading` | 서술형 정답과 오답 각 한 건을 실제 채점 함수로 검사 | 4,000 / 1,000 |

환경 설정과 별도 유료 실행 승인 이후에만 명령 끝에 ` -- --live`를 붙인다. 예를 들어 `npm run test:llm:smoke -- --live`는 비용이 발생한다. 셸 환경변수가 워크트리의 `.env.local`보다 우선한다. `EDUNOTE_LLM_PROVIDER=openai`와 `OPENAI_API_KEY`가 모두 필요하다. 다른 공급자, 미등록 옵션, 단가 누락 또는 예상액 $0.10 초과 시 전송 전에 중단한다. 각 프로세스는 OpenAI Responses 요청을 최대 한 번 허용하고 DB 사용량 기록을 끈다. 학생 자료를 불러오거나 채점 결과를 저장하지 않는다.

예상액은 캐시가 없다고 가정한 참고값이다. 실제 청구 상한은 보장하지 않는다. 실행 후 `usageBasedUSD`는 응답 토큰 사용량과 저장소 단가로 계산한다. 사용량을 받지 못한 경우 null로 표시되며 과금 여부를 확인한 뒤 재실행한다. 단어 잠정 기대값 차이는 검토할 문항 번호로 보고하며 누락·중복은 실패 처리한다. 이 검사는 실제 시험지 전체 파싱, 워커 및 Batch 정산, 모델 간 비교를 포함하지 않는다. 기존 `compare-vocab-grading-models.ts`와 `npm run test:parse`는 별도의 유료 도구로 무료 미리보기가 적용되지 않는다.
