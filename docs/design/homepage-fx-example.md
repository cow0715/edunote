# f(x) 독해 예시 문항 원본

2026년 6월 평가원 24번 예시를 공개 화면에서 내리기 전의 원문입니다.

```tsx
        <h3><span>예시 문항</span> 2026 6월 평가원 24번 제목 <span>일관된 독해 도구와 선지 판단</span></h3>
        <div className="steps">
          <div>
            <small>STEP 1 · 본질 · 저자의 의도를 읽는다</small>
            <h4>지문에서 x·a·b를 찾는다</h4>
            <strong>f(x) = ax + b</strong>
            <dl>
              {[
                ['x','소재','무엇에 대한 글인가?', '관광 산업'],
                ['a','방향','그래서 x가 어떻다는 것인가?', '개별 사업에서 통합된 활동으로 바뀌었다'],
                ['b','핵심 세부','ax가 왜(어떻게) 그렇다는 것인가?', '여행 기획사가 성장해서, 고객이 여러 서비스를 원해서'],
              ].map(([key,label,question,answer])=><div key={key}>
                <dt><b>{key}</b>{label} : {question}</dt><dd>→ {answer}</dd>
              </div>)}
            </dl>
            <p>지문은 달라도 일관된 방법으로 읽습니다.</p>
          </div>
          <div>
            <small>STEP 2 · 실전 · 문항의 의도를 읽는다</small>
            <h4>선지를 x·a·b로 판단한다</h4>
            <p>24. 다음 글의 제목으로 가장 적절한 것은? <span className="translation">(한글 번역)</span></p>
            <ol>{[
              ['무너지는 관광 자원의 명과 암','오답 ∵ x·a 틀림'],
              ['분리에서 결합으로: 관광 사업의 변화','정답 ∵ x·a 맞음\nx(관광 사업), a(개별 → 통합) 모두 포함'],
              ['관광 산업에서 줄어든 여행 기획사의 역할','오답 ∵ a·b 틀림'],
              ['통합의 실패: 고객의 다양한 요구를 채우지 못하다','오답 ∵ x 없음, a·b 틀림'],
              ['현대 관광에서 서비스 제공자가 마주한 새로운 도전','오답 ∵ a 틀림'],
            ].map(([choice,reason],i)=><li key={choice} className={i===1?'correct':undefined}><b>{'①②③④⑤'[i]} {choice}</b><p>{reason}</p></li>)}</ol>
            <p>감이 아닌, 일관된 도구와 근거로 정답을 선택합니다.</p>
          </div>
        </div>
```
