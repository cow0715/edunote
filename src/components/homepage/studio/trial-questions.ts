import type { DemoQuestion } from "./demo-types"
export const trialQuestions: DemoQuestion[] = [
  {
    "id": "qa-level",
    "category": "수업",
    "title": "[예시] 긴 문장을 거의 못 읽는데 수업을 따라갈 수 있을까요?",
    "body": "단어는 아는데 한 문장이 세 줄만 넘어가도 앞에서 읽은 걸 잊어버려요. 구문 공부를 따로 하고 들어가야 할까요?",
    "answer": null,
    "photo": null,
    "photo_expires_at": null,
    "created_at": "2026-12-14T00:00:00.000Z",
    "requested_public": true,
    "published": false
  },
  {
    "id": "qa-classes",
    "category": "수업",
    "title": "[예시] 대치 월요반이랑 목동 토요반 진도가 같나요?",
    "body": "평일에는 대치에서, 주말에는 목동에서 들을 수 있어서 어느 반으로 갈지 고민이에요.",
    "answer": null,
    "photo": null,
    "photo_expires_at": null,
    "created_at": "2026-12-13T00:00:00.000Z",
    "requested_public": false,
    "published": false
  },
  {
    "id": "qa-book",
    "category": "교재",
    "title": "[예시] 겨울반 교재는 세 권 다 사야 하나요?",
    "body": "커리큘럼에 Syntax, Reading, Final이 있던데 처음부터 다 필요한가요?",
    "answer": "1월부터 3월까지는 Syntax 한 권만 써요. Reading과 Final은 해당 수업이 시작할 때 안내합니다.",
    "photo": null,
    "photo_expires_at": null,
    "created_at": "2026-12-12T00:00:00.000Z",
    "requested_public": true,
    "published": true
  },
  {
    "id": "qa-blank",
    "category": "학습",
    "title": "[예시] 빈칸 문제에서 보기 두 개가 다 맞아 보여요",
    "body": "둘 다 지문에 나온 단어가 들어 있어서 자꾸 헷갈려요. 마지막엔 뭘 보고 골라야 하나요?",
    "answer": "두 보기가 어디서 달라지는지 표시해 보세요. 글에는 some students라고 했는데 한쪽 보기만 all students라면, 글에 없던 ‘전부’라는 뜻이 들어갔죠. 이렇게 범위를 바꾼 단어가 있는지 확인해 보세요.",
    "photo": null,
    "photo_expires_at": null,
    "created_at": "2026-12-11T00:00:00.000Z",
    "requested_public": true,
    "published": true
  },
  {
    "id": "qa-order",
    "category": "학습",
    "title": "[예시] However 앞에는 어떤 문단이 와야 해요?",
    "body": "순서 문제에서 However를 찾아도 나머지 두 문단 중에 뭐가 앞에 와야 할지 모르겠어요.",
    "answer": "However 뒤에 “실제로는 시간이 더 걸렸다”가 나온다고 해 볼게요. 그럼 앞에 “시간이 줄어들 거라고 예상했다”가 오면 자연스럽겠죠? 이렇게 앞뒤에서 무엇이 달라졌는지 짝을 지어 보세요.",
    "photo": null,
    "photo_expires_at": null,
    "created_at": "2026-12-10T00:00:00.000Z",
    "requested_public": true,
    "published": true
  },
  {
    "id": "qa-work",
    "category": "수업",
    "title": "[예시] 내신 기간에도 수능 진도가 계속 나가나요?",
    "body": "학교마다 시험 범위가 다른데 시험 기간에는 어떤 수업을 하는지 궁금해요.",
    "answer": "시험 기간에도 같은 진도로 수능 기출을 풉니다. 학교별 시험 범위는 따로 다루지 않아요.",
    "photo": null,
    "photo_expires_at": null,
    "created_at": "2026-12-09T00:00:00.000Z",
    "requested_public": true,
    "published": true
  },
  {
    "id": "qa-material",
    "category": "기타",
    "title": "[예시] 연습지에서 문제만 인쇄할 수 있나요?",
    "body": "정답이랑 해설은 나중에 보고 싶어요.",
    "answer": "인쇄할 때 페이지 범위에 1만 입력하세요. 미리보기에서 문제만 나오는지 확인하고 인쇄하면 돼요.",
    "photo": null,
    "photo_expires_at": null,
    "created_at": "2026-12-08T00:00:00.000Z",
    "requested_public": true,
    "published": true
  },
  {
    "id": "qa-reading",
    "category": "교재",
    "title": "[예시] 독해 교재에는 어떤 문제가 실려 있나요?",
    "body": "한 회씩 시간을 재고 푸는 모의고사인지, 유형별로 묶인 문제집인지 궁금합니다.",
    "answer": "Reading은 빈칸, 순서, 삽입처럼 유형별로 기출을 묶은 교재예요. 한 회씩 시간을 재는 연습은 Final에서 합니다.",
    "photo": null,
    "photo_expires_at": null,
    "created_at": "2026-12-07T00:00:00.000Z",
    "requested_public": true,
    "published": true
  },
  {
    "id": "qa-timing",
    "category": "학습",
    "title": "[예시] 지금부터 시간을 재고 풀어야 할까요?",
    "body": "시간을 재기 시작하니까 지문도 다 못 읽고 답부터 골라요.",
    "answer": "우선 시간제한 없이 한 문제를 풀어 보세요. 지문을 다 읽었을 때와 답을 골랐을 때 시간을 각각 적으면, 읽는 데 오래 걸리는지 보기를 비교하는 데 오래 걸리는지 알 수 있어요.",
    "photo": null,
    "photo_expires_at": null,
    "created_at": "2026-12-06T00:00:00.000Z",
    "requested_public": true,
    "published": true
  }
]
