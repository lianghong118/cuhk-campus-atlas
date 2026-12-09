#!/usr/bin/env python3
"""Keep every building label in step with building-names.js, the one name record.

  python3 tools/building_names.py           # check only; exits 1 if any copy has drifted
  python3 tools/building_names.py --write   # copy the record into the generated data files

Copies kept in step: atlas-data.js (buildings[].name/en), isometric/map-data.js (places[].name/en and
the Simplified search name), campus-inventory.csv (中文名稱/英文名稱). The pages also apply the record at
load time, so a stale copy cannot reach the screen, but the files should still match for downloads and rebuilds.
The check also looks for old spellings of names inside walk directions (translations.js and the walk scripts).
"""
import csv, io, json, re, sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent

# Spellings that once differed from the record. Each pair is (old, record form).
OLD_SPELLINGS = [
    ('William M. W. Mong', 'William M.W. Mong'),
    ('Madam S. H. Ho Hall', 'Madam S.H. Ho Hall'),
    ('合一亭・天人合一', '合一亭'),
    ('崇基教職員宿舍 E 座', '崇基教職員宿舍E座'),
    ('BENJAMIN FRANKLIN CENTRE', 'Benjamin Franklin Centre'),
    ('PAVILION OF HARMONY', 'Pavilion of Harmony'),
    ('(C.I.P.)', '(under construction)'),
]
PROSE_FILES = ['translations.js', 'walk-planner.js', 'walk-guidance.js', 'walk-search.js', 'walk-for-green.js',
               'shortcut-data.js', 'engineering-link.js', 'route-playback.js', 'drawn-network.js', 'index.html']


def load_record():
    text = (ROOT / 'building-names.js').read_text(encoding='utf-8')
    body = text[text.index('const buildingNames=[') + len('const buildingNames=['):text.index('\n];')]
    rows = [json.loads(line.strip().rstrip(',')) for line in body.splitlines() if line.strip()]
    ids = [r['id'] for r in rows]
    if len(ids) != len(set(ids)):
        sys.exit('building-names.js: duplicate id')
    return rows


def iso_key(r, count):
    if r['id'].startswith('iso:'):
        return r['id'][4:]
    return r['code'] + '-' + r['id'] if count[r['code']] > 1 else r['code']


def js_object(path, var):
    s = (ROOT / path).read_text(encoding='utf-8')
    i = s.index('{', s.index(var))
    obj, end = json.JSONDecoder().raw_decode(s[i:])
    return s[:i], obj, s[i + end:]


def dump(path, pre, obj, post):
    (ROOT / path).write_text(pre + json.dumps(obj, ensure_ascii=False, separators=(',', ':')) + post, encoding='utf-8')


def main(write):
    rows = load_record()
    by_id = {r['id']: r for r in rows}
    count = {}
    for r in rows:
        if not r['id'].startswith('iso:'):
            count[r['code']] = count.get(r['code'], 0) + 1
    by_iso = {iso_key(r, count): r for r in rows}
    hans = lambda r: r.get('hans', r['zh'])
    drift = []

    pre, atlas, post = js_object('atlas-data.js', 'atlasData')
    seen = set()
    for b in atlas['buildings']:
        r = by_id.get(b['id'])
        if not r:
            drift.append(f"atlas-data.js {b['id']} {b['code']} has no record")
            continue
        seen.add(b['id'])
        if r['code'] != b['code']:
            drift.append(f"atlas-data.js {b['id']} code {b['code']} != record {r['code']}")
        for field, want in (('name', r['zh']), ('en', r['en'])):
            if b[field] != want:
                drift.append(f"atlas-data.js {b['id']} {field}: {b[field]!r} -> {want!r}")
                b[field] = want
    for r in rows:
        if not r['id'].startswith('iso:') and r['id'] not in seen:
            drift.append(f"building-names.js {r['id']} is not in atlas-data.js")
    if write:
        dump('atlas-data.js', pre, atlas, post)

    pre, iso, post = js_object('isometric/map-data.js', 'ATLAS')
    for p in iso['places']:
        r = by_iso.get(p['key'])
        if not r:
            drift.append(f"isometric/map-data.js {p['key']} has no record")
            continue
        for field, want in (('name', r['zh']), ('en', r['en'])):
            if p[field] != want:
                drift.append(f"isometric/map-data.js {p['key']} {field}: {p[field]!r} -> {want!r}")
                p[field] = want
        search = p.get('search') or []
        if not search or search[0] != hans(r):
            drift.append(f"isometric/map-data.js {p['key']} search name -> {hans(r)!r}")
            p['search'] = [hans(r)] + [s for s in search[1:] if s != hans(r)]
    if write:
        dump('isometric/map-data.js', pre, iso, post)

    path = ROOT / 'campus-inventory.csv'
    raw = path.read_text(encoding='utf-8-sig')
    table = list(csv.reader(io.StringIO(raw)))
    head = table[0]
    ci, cc, cz, ce = (head.index(k) for k in ('ID', '樓宇編號', '中文名稱', '英文名稱'))
    for row in table[1:]:
        r = by_id.get(row[ci])
        if not r:
            drift.append(f"campus-inventory.csv {row[ci]} has no record")
            continue
        for col, want in ((cz, r['zh']), (ce, r['en'])):
            if row[col] != want:
                drift.append(f"campus-inventory.csv {row[ci]} {head[col]}: {row[col]!r} -> {want!r}")
                row[col] = want
    if write:
        out = io.StringIO()
        csv.writer(out, lineterminator='\n').writerows(table)
        path.write_text('﻿' + out.getvalue(), encoding='utf-8')

    # Building names must not carry their own Simplified form in translations.js: the record supplies it.
    tr = (ROOT / 'translations.js').read_text(encoding='utf-8')
    hans_block = tr[tr.index('"zh-Hans": {'):]
    for r in rows:
        if re.search(r'^\s*' + re.escape(json.dumps(r['zh'], ensure_ascii=False)) + r':', hans_block, re.M):
            drift.append(f"translations.js zh-Hans repeats building name {r['zh']!r}; remove it (building-names.js supplies it)")

    problems = list(drift)
    for f in PROSE_FILES:
        text = (ROOT / f).read_text(encoding='utf-8')
        for old, new in OLD_SPELLINGS:
            if old in text:
                problems.append(f"{f}: old spelling {old!r} (record: {new!r})")

    review = [r for r in rows if r.get('review')]
    print(f"{len(rows)} names in building-names.js, {len(review)} flagged for review.")
    if write:
        print(f"Wrote {len(drift)} name changes to the generated files.")
        problems = problems[len(drift):]
    for p in problems:
        print('  ' + p)
    if problems:
        print(f"{len(problems)} mismatch(es)." + ('' if write else ' Run with --write to copy the record into the data files.'))
        return 1
    print('All copies match the record.')
    return 0


if __name__ == '__main__':
    sys.exit(main('--write' in sys.argv[1:]))
