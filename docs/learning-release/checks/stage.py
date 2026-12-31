"""Offline only. Build an isolated Supabase CLI workdir from A's first CSV."""
import csv
import hashlib
import re
import sys
from pathlib import Path

release = Path(__file__).resolve().parents[1]
root = release.parents[1]
if len(sys.argv) != 3:
    sys.exit("python3 checks/stage.py history.csv NEW_DIRECTORY")
with open(sys.argv[1], encoding='utf-8-sig', newline='') as source:
    rows = list(csv.reader(source))
if not rows or rows.pop(0) != ['version', 'name'] or len(rows) != 89:
    sys.exit("STOP expected dashboard_89 baseline CSV")
if any(len(r) != 2 or not re.fullmatch(r'\d{14}', r[0]) or
       not re.fullmatch(r'[a-zA-Z0-9_]+', r[1]) for r in rows):
    sys.exit("STOP invalid version or name")
digest = hashlib.sha256(','.join(':'.join(r) for r in rows).encode()).hexdigest()
if digest != 'eddcac57c0385b70241a2893ef82e14e49ffbe4a17894c4fdfc82f4918673cba':
    sys.exit("STOP history mismatch")
files = sorted((root / 'supabase/migrations').glob('2026123017*.sql'))
manifest = (release / 'SHA256SUMS').read_text().splitlines()
payloads = {p: p.read_bytes() for p in files}
if len(files) != 5 or manifest != [
        f'{hashlib.sha256(data).hexdigest()}  {p.relative_to(root).as_posix()}'
        for p, data in payloads.items()]:
    sys.exit("STOP release manifest mismatch")
target = Path(sys.argv[2]).resolve()
if target.is_relative_to(root):
    sys.exit("STOP use a new directory outside the repository")
target.mkdir(mode=0o700, exist_ok=False)
folder = target / 'supabase/migrations'
folder.mkdir(parents=True)
(folder.parent / 'config.toml').write_text('project_id = "learning-release"\n[db]\nmajor_version = 17\n')
# Existing versions must always be skipped. Never simulate successful history.
for version, name in rows:
    (folder / f'{version}_{name}.sql').write_text(
        "do $$ begin raise exception 'STOP missing dashboard baseline'; end $$;\n")
for path, data in payloads.items():
    (folder / path.name).write_bytes(data)
print('dashboard_89 + 5 verified files. No database connection made.')
