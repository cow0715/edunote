"""Compare two B_snapshot.sql result CSVs offline. No database or network."""
import csv, re, sys
from pathlib import Path

def read(path):
    result = {}
    with open(path, encoding='utf-8-sig', newline='') as source:
        data = csv.DictReader(source)
        if data.fieldnames != ['table_name', 'row_count', 'fingerprint']:
            raise ValueError("CSV 헤더를 확인하세요.")
        for row in data:
            table = row['table_name']
            if table in result or not re.fullmatch('[0-9a-f]{64}', row['fingerprint'] or ''):
                raise ValueError("중복 또는 불완전한 행")
            count = int(row['row_count'])
            if count < 0:
                raise ValueError("행 수 오류")
            result[table] = count, row['fingerprint']
    return result

if len(sys.argv) != 3 and not (len(sys.argv) == 4 and sys.argv[3] == 'dashboard_89'):
    sys.exit("python3 checks/compare.py before.csv after.csv [dashboard_89]")
expected = set(re.findall(r"SELECT '([a-z0-9_]+)' AS table_name", Path(__file__).with_name('B_snapshot.sql').read_text(encoding='utf8')))
before, after = map(read, sys.argv[1:3])
if len(expected) != 96:
    sys.exit("STOP 잘못된 기준 목록")
if len(sys.argv) == 4 and sys.argv[3] == 'dashboard_89':
    expected -= {'exam_question_choice', 'mock_exam_question_tag'}
if set(before) != expected or set(after) != expected:
    sys.exit("STOP 대상 테이블 누락 또는 추가")
changed = sorted(t for t in expected if before[t] != after[t])
if changed:
    for t in changed:
        print(t, before[t][0], '->', after[t][0], '내용 변경' if before[t][1]!=after[t][1] else '')
    sys.exit("STOP 불일치 발생")
print(f"PASS {len(expected)}개 테이블 행 수 및 내용 요약값 일치")
