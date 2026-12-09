#!/usr/bin/env python3
"""Build building-stories.js from 中大校舍興建與翻新核實表.xlsx.

Usage: python3 -I tools/build-building-stories.py <核實表.xlsx> [building-stories.js]

Standard library only. Every story line on the map is assembled from the rows of
this table: no text is added beyond the table's own event summaries. Values in
the table's 核實 (human-verified) columns take precedence and are flagged as such.
"""
import json
import re
import sys
import zipfile
import xml.etree.ElementTree as ET
from datetime import date

NS = '{http://schemas.openxmlformats.org/spreadsheetml/2006/main}'
# Event types that are context rows, not building history.
CONTEXT_KINDS = {'現況名錄／專項', '現行名稱／原編號'}
MAP_KIND = '校圖可辨'
NODE_KIND = '圖誌節點'


def read_sheets(path):
    book = zipfile.ZipFile(path)
    strings = []
    if 'xl/sharedStrings.xml' in book.namelist():
        root = ET.fromstring(book.read('xl/sharedStrings.xml'))
        for si in root.iter(NS + 'si'):
            strings.append(''.join(t.text or '' for t in si.iter(NS + 't')))

    def column(ref):
        n = 0
        for ch in re.match(r'[A-Z]+', ref).group():
            n = n * 26 + ord(ch) - 64
        return n - 1

    sheets = []
    for name in sorted((n for n in book.namelist() if re.match(r'xl/worksheets/sheet\d+\.xml$', n)),
                       key=lambda n: int(re.search(r'(\d+)\.xml$', n).group(1))):
        rows = []
        for row in ET.fromstring(book.read(name)).iter(NS + 'row'):
            cells = {}
            for c in row.findall(NS + 'c'):
                kind, v = c.get('t'), c.find(NS + 'v')
                if kind == 'inlineStr':
                    value = ''.join(t.text or '' for t in c.iter(NS + 't'))
                elif v is None:
                    continue
                elif kind == 's':
                    value = strings[int(v.text)]
                else:
                    value = v.text or ''
                    if re.fullmatch(r'\d+\.0', value):
                        value = value[:-2]
                cells[column(c.get('r'))] = value.strip()
            if cells:
                rows.append([cells.get(i, '') for i in range(max(cells) + 1)])
        sheets.append(rows)
    return sheets


def table(rows, first_header):
    """Return dict rows below the header row whose first cell is first_header."""
    for i, row in enumerate(rows):
        if row and row[0] == first_header:
            header = row
            return [{h: (r[j] if j < len(r) else '') for j, h in enumerate(header)} for r in rows[i + 1:] if any(r)]
    raise SystemExit('header row not found: ' + first_header)


def years(text):
    return [int(y) for y in re.findall(r'(?<!\d)(1[89]\d\d|20\d\d)(?!\d)', text or '')]


def first_year(text):
    found = years(text)
    return found[0] if found else None


def main():
    if len(sys.argv) < 2:
        raise SystemExit(__doc__)
    source, target = sys.argv[1], (sys.argv[2] if len(sys.argv) > 2 else 'building-stories.js')
    buildings_sheet, events_sheet = read_sheets(source)[:2]
    buildings = table(buildings_sheet, '記錄 ID')
    events = table(events_sheet, '記錄 ID')

    by_id = {}
    for row in events:
        by_id.setdefault(row['記錄 ID'], []).append(row)

    out = {}
    counts = {'documented': 0, 'partial': 0, 'seen': 0, 'unknown': 0, 'verified': 0}
    for b in buildings:
        rid = b['記錄 ID']
        verified = {k: b.get('核實' + k, '') for k in ('開工年', '落成年', '啟用年', '翻新／擴建')}
        is_verified = bool(b.get('核實狀態') or any(verified.values()))
        story = []
        first_map = None
        for e in by_id.get(rid, []):
            kind, note, url = e['事件或證據類型'], e['證據摘要'], e['來源網址']
            year = first_year(e['紀錄年']) or first_year(e['原載日期／期別'])
            if kind in CONTEXT_KINDS:
                continue
            if kind == MAP_KIND:
                if year and (first_map is None or year < first_map[0]):
                    first_map = [year, url]
                continue
            item = [year, kind, note, url]
            stamp = e['原載日期／期別']
            if stamp and stamp != str(year) and re.match(r'\d{4}', stamp):
                item.append(stamp)
            story.append(item)
        story.sort(key=lambda e: (e[0] or 9999))
        built = [e for e in story if e[1] != NODE_KIND]
        record = {
            'code': b['樓宇編號'],
            'name': b['校舍／地標'],
            'kind': b['單位類型'],
            'start': verified['開工年'] or b['開工年'],
            'done': verified['落成年'] or b['落成年'],
            'open': verified['啟用年'] or b['啟用年'],
            'works': verified['翻新／擴建'] or b['翻新／擴建'],
            'seen': first_year(b['已見紀錄年']),
            'events': built,
            'nodes': [e for e in story if e[1] == NODE_KIND],
        }
        if first_map:
            record['map'] = first_map
        if b.get('定位及名稱備註'):
            record['note'] = b['定位及名稱備註']
        if is_verified:
            record['verified'] = b.get('核實來源／備註') or True
            counts['verified'] += 1
        if record['start'] or record['done'] or record['open']:
            record['basis'] = 'documented'
        elif built:
            record['basis'] = 'partial'
        elif record['seen'] or first_map:
            record['basis'] = 'seen'
        else:
            record['basis'] = 'unknown'
        counts[record['basis']] += 1
        out[rid] = {k: v for k, v in record.items() if v not in ('', None, [])}

    meta = {
        'source': '中大校舍興建與翻新核實表.xlsx',
        'built': date.today().isoformat(),
        'units': len(out),
        'events': sum(len(r.get('events', [])) for r in out.values()),
        'counts': counts,
    }
    with open(target, 'w', encoding='utf-8') as f:
        f.write('// Generated by tools/build-building-stories.py from ' + meta['source'] + '. Do not edit by hand.\n')
        f.write('// Every date and story line comes from a row of that table, with its source URL.\n')
        f.write('const buildingStories=' + json.dumps({'meta': meta, 'records': out}, ensure_ascii=False, separators=(',', ':')) + ';\n')
    print(json.dumps(meta, ensure_ascii=False))


if __name__ == '__main__':
    main()
