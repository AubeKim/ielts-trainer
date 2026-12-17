#!/usr/bin/env python3
"""Build the learner's Listening banks from local PDFs, OCR and checked layout rules."""
from __future__ import annotations

import argparse
import base64
import collections
import hashlib
import io
import json
import re
from pathlib import Path
from string import ascii_uppercase

import pymupdf
from PIL import Image

HERE = Path(__file__).resolve().parent
RULES = HERE / 'rules'


def check(ok, *message):
    if not ok:
        raise ValueError(' '.join(map(str, message)))


def digest(s):
    if isinstance(s, str):
        s = s.encode('utf-8')
    return hashlib.sha256(s).hexdigest()


def file_digest(path):
    with Path(path).open('rb') as stream:
        h = hashlib.sha256()
        for chunk in iter(lambda: stream.read(1024 * 1024), b''):
            h.update(chunk)
    return h.hexdigest()


def read_source(pdf, cache, book, pages, engine):
    """Use native text for C20 and locally cached Vision or Tesseract lines for scans."""
    all_text = []
    for p in pages:
        check(1 <= p <= len(pdf), 'Missing PDF page', book, p)
        if book == 20:
            raw = pdf[p - 1].get_text()
        else:
            suffix = {'vision': 'ocr', 'tesseract': 'tess'}[engine]
            doc = cache / str(book) / f'{p:03}.{suffix}.json'
            if not doc.is_file():
                raise FileNotFoundError(f'Missing local OCR page {doc}')
            raw = ' '.join(v['text'] for v in json.loads(doc.read_text(encoding='utf-8')))
        all_text.append(' '.join(raw.split()))
    return ' '.join(all_text)


def compile_patch(source: str, target: str) -> list:
    """Encode proofread layout as ranges into local source plus short literal edits."""
    # A k-gram index makes transposed columns and separately printed answer keys cheap.
    k = 4
    index = collections.defaultdict(list)
    for i in range(len(source) - k + 1):
        index[source[i:i + k]].append(i)
    output = []
    literal = []
    i = 0
    prev = 0
    while i < len(target):
        best_x, best_length = -1, 0
        for x in index.get(target[i:i + k], []):
            l = k
            while x+l < len(source) and i+l < len(target) and source[x+l] == target[i+l]:
                l += 1
            if (l, -abs(x-prev)) > (best_length, -abs(best_x-prev)):
                best_x, best_length = x, l
        if best_length >= k:
            if literal:
                output.append(''.join(literal))
                literal.clear()
            output.append([best_x, best_length])
            i += best_length
            prev = best_x + best_length
        else:
            literal.append(target[i])
            i += 1
    if literal:
        output.append(''.join(literal))
    return output


def apply_patch(source, patch):
    return ''.join(v if isinstance(v, str) else source[v[0]:v[0]+v[1]] for v in patch)


def make_image(pdf, raw):
    """Crop a map / diagram only. Coordinates relative to the physical PDF page."""
    header, description = raw.split('|', 1)
    p, box, display = header.split()
    page = pdf[int(p) - 1]
    x, y, x1, y1 = [float(v) for v in box.split(',')]
    check(0 <= x < x1 <= 1 and 0 <= y < y1 <= 1, 'Invalid crop bounds', raw)
    region = pymupdf.Rect(x * page.rect.width, y * page.rect.height,
                          x1 * page.rect.width, y1 * page.rect.height)
    scale = min(4.5, max(2.4, int(display) * 2 / region.width))
    pix = page.get_pixmap(matrix=pymupdf.Matrix(scale, scale), clip=region,
                         alpha=False, colorspace=pymupdf.csRGB)
    img = Image.frombytes('RGB', (pix.width, pix.height), pix.samples)
    bio = io.BytesIO()
    img.save(bio, format='WEBP', quality=92, method=5)
    check(len(bio.getvalue()) > 1200, 'Blank map?', raw)
    src = 'data:image/webp;base64,' + base64.b64encode(bio.getvalue()).decode('ascii')
    return dict(type='image', src=src, alt=description, width=int(display))


def options(texts):
    check(2 <= len(texts) <= len(ascii_uppercase), 'Wrong option count')
    return [dict(key=k, text=v.strip()) for k, v in zip(ascii_uppercase, texts)]


NUMBERS = ('ZERO ONE TWO THREE FOUR FIVE SIX SEVEN EIGHT NINE TEN ELEVEN TWELVE'.split())


def instruction(g):
    k = g['kind']
    if k == 'choice':
        return 'Choose the correct letter, A, B or C.'
    if k == 'multiple':
        return f'Choose {NUMBERS[len(g["questions"])]} letters, A–{g["options"][-1]["key"]}.'
    if k in ('matching', 'map', 'diagram'):
        return f'Choose the correct letter, A–{g["options"][-1]["key"]}, for each answer.'
    noun = {'note': 'notes', 'form': 'form', 'table': 'table', 'flow': 'flow-chart',
            'sentence': 'sentences', 'summary': 'summary'}[k]
    limit = 'ONE WORD' if g['maxWords'] == 1 else 'NO MORE THAN ' + NUMBERS[g['maxWords']] + ' WORDS'
    if g.get('allowNumber'):
        limit += ' AND/OR A NUMBER'
    elif g['maxWords'] == 1:
        limit += ' ONLY'
    return f'Complete the {noun} below.\nWrite {limit} for each answer.'


def parse_recipe(recipe, pdf):
    raw, *transcripts = recipe.strip().split('\n@@')
    parts, answers = [], []
    for text in raw.splitlines():
        if not text.strip() or text.startswith('//'):
            continue
        lead, body = text[0], text[1:].strip().replace('\\n', '\n')
        if lead == '!':
            uid, key_page = body.split()
        elif lead == '+':
            values = body.split()
            check(len(values) == 10, uid, 'Expected 10 keys per block', values)
            answers.extend([v.replace('_', ' ').split('/') for v in values])
        elif lead == '=':
            check(len(answers) == 40, uid, 'Expected exactly 40 keys')
            number, pages, title = body.split(' ', 2)
            part = dict(n=int(number), pages=list(map(int, pages.split(','))), title=title, groups=[])
            parts.append(part)
        elif lead == ':':
            kind, span, start_page, *extra = body.split()
            n1, n2 = map(int, span.split('-'))
            page = int(start_page)
            overrides = {int(q): int(p) for q, p in (v.split('=') for v in extra if '=' in v)}
            questions = []
            for n in range(n1, n2 + 1):
                page = overrides.get(n, page)
                questions.append(dict(id=f'{uid}-L-S{number}-Q{n:02}', n=n,
                                      answers=answers[n-1], page=page, keyPage=int(key_page)))
            g = dict(kind=kind, instructions='', questions=questions, blocks=[])
            part['groups'].append(g)
            for item in extra:
                if '=' in item:
                    continue
                if item in ('match', 'select', 'radio', 'text', 'multiple'):
                    g['control'] = item
                elif item == 'reuse':
                    g['reusable'] = True
                else:
                    g['maxWords'] = int(item.rstrip('+'))
                    if item.endswith('+'):
                        g['allowNumber'] = True
            question_index = 0
        elif lead == '%':
            g['instructions'] = body
        elif lead == '&':
            g['options'] = options(body.split('|'))
        elif lead == '>':
            target = g if g['kind'] == 'multiple' else g['questions'][question_index]
            prompt, *opts = body.split('|')
            target['prompt'] = prompt.strip()
            if opts:
                target['options'] = options(opts)
            question_index += 1
        elif lead == '|':
            cells = [s.strip() for s in body.split('|')]
            if not g['blocks'] or g['blocks'][-1]['type'] != 'table':
                g['blocks'].append(dict(type='table', headers=cells, rows=[]))
            else:
                g['blocks'][-1]['rows'].append(cells)
        elif lead == '@':
            g['blocks'].append(make_image(pdf, body))
        elif lead == '$':
            label, x, y, size = body.split()
            image = g['blocks'][-1]
            check(image['type'] == 'image', 'Annotation needs preceding raster')
            image.setdefault('labels', []).append(dict(text=label, x=float(x), y=float(y), size=float(size)))
        elif lead == '~':
            g['blocks'].append(dict(type='flow', steps=body.split('|')))
        elif lead in '#^*-.?':
            style = {'#':'title', '^':'subtitle', '*':'bullet', '-':'text',
                     '.':'text', '?':'footnote'}[lead]
            g['blocks'].append(dict(type=style, text=('– ' if lead == '-' else '') + body))
        else:
            raise ValueError(f'Unsupported instruction {text!r}')
    for p in parts:
        for g in p['groups']:
            g['instructions'] = g['instructions'] or instruction(g)
            if not g['blocks']:
                del g['blocks']
    check([t.split('\n')[0] for t in transcripts] == list('1234'), uid, 'Expected scripts 1–4')
    for row in transcripts:
        ident, transcript = row.split('\n', 1)
        parts[int(ident)-1]['transcript'] = transcript.strip()
    validate(uid, parts)
    return uid, parts


def validate(uid, parts):
    """Check all numbered slots, controls, answer membership, references and word limits."""
    check([p['n'] for p in parts] == [1,2,3,4], uid, 'Incorrect part order')
    count = 0
    for p in parts:
        check(len(p.get('transcript', '').split()) >= 200, uid, p['n'], 'Missing or short script')
        for g in p['groups']:
            k = g['kind']
            check(g['instructions'], uid, 'Missing instructions', k)
            raw = json.dumps([b for b in g.get('blocks', []) if b['type'] != 'image'], ensure_ascii=False)
            slots = [int(x) for x in re.findall(r'\{\{(\d+)\}\}', raw)]
            check(raw.count('{{') == len(slots) == raw.count('}}'), uid, 'Malformed gap')
            if slots:
                check(slots == [q['n'] for q in g['questions']], uid, 'Mismatch gap numbers', slots)
            if k in ('note','table','form','sentence','summary','flow'):
                check(slots and (g.get('options') or g.get('maxWords',0) >= 1), uid, 'Missing text fields or limits')
            if k == 'multiple':
                check(g.get('prompt') and len(g['questions']) == 2 and len(g.get('options', [])) == 5,
                      uid, 'Expected two answers with shared stem and five options')
            if k == 'map':
                check(sum(b['type']=='image' for b in g.get('blocks', [])) == 1, uid, 'Missing map')
            for b in g.get('blocks', []):
                if b['type'] == 'table':
                    check(b['rows'] and all(len(r) == len(b['headers']) for r in b['rows']), uid, 'Table layout')
                if b['type'] == 'image':
                    for label in b.get('labels', []):
                        check(label['text'] in [o['key'] for o in g['options']] and
                              all(0 < label[key] < 100 for key in ('x','y','size')), uid, 'Invalid map label')
                    image_bytes = base64.b64decode(b['src'].split(',', 1)[1], validate=True)
                    with Image.open(io.BytesIO(image_bytes)) as img:
                        img.load()
                        check(img.width >= b['width'] and img.height > 100, uid, 'Map resolution too low')
            for q in g['questions']:
                count += 1
                check(q['n'] == count and p['n'] == (count-1)//10 + 1, uid, 'Wrong order', count, q)
                check(q['page'] in p['pages'] and q['keyPage'] > 0, q['id'], 'Page error')
                check((q.get('prompt') or g.get('prompt') or count in slots), q['id'], 'Missing question')
                check(q['answers'] and all(q['answers']), q['id'], 'Missing answer')
                opts = q.get('options') or g.get('options')
                if opts:
                    check(len(opts) >= 2 and set(q['answers']).issubset({o['key'] for o in opts}), q, 'Key outside options')
                    check(k == 'map' or all(o['text'].strip() for o in opts), q['id'], 'Empty option')
                    if k == 'choice':
                        check(len(opts) == 3, q, 'Expected A–C')
                else:
                    check(g.get('maxWords'), q, 'No options or word limit')
                    for a in q['answers']:
                        if not g.get('allowNumber'):
                            check(len(a.split()) <= g['maxWords'], q, 'Answer exceeds word limit')
            if k in ('matching', 'map', 'diagram', 'multiple') and not g.get('reusable'):
                check(len(set(q['answers'][0] for q in g['questions'])) == len(g['questions']),
                      uid, 'Unexpected duplicate answer', k)
    check(count == 40, uid, 'Question count', count)


def dump(path, value):
    path.parent.mkdir(parents=True, exist_ok=True)
    data = json.dumps(value, ensure_ascii=False, indent=2) + '\n'
    tmp = path.with_suffix(path.suffix + '.tmp')
    tmp.write_text(data, encoding='utf-8')
    tmp.replace(path)


def build_one(pdf, pdf_sha, cache, out, book, rule, engine, input_recipe=None, export=None):
    candidates = ['native'] if book == 20 else (['vision', 'tesseract'] if engine == 'auto' else [engine])
    if input_recipe:
        recipe = input_recipe.read_text(encoding='utf-8').strip()
        meta, recipe = recipe.split('\n', 1)
        check(meta.startswith('SOURCE '), 'Expected physical page list')
        pages = [int(v) for v in meta[7:].split(',')]
        layout = {'pages': pages, 'pdfSHA256': pdf_sha, 'targetSHA256': digest(recipe), 'sources': {}}
        for name in candidates:
            data = read_source(pdf, cache, book, pages, name)
            edits = compile_patch(data, recipe)
            check(apply_patch(data, edits) == recipe, 'Bad roundtrip for', rule.stem, name)
            layout['sources'][name] = {'sourceSHA256': digest(data), 'edits': edits}
        used = '+'.join(candidates)
    else:
        layout = json.loads(rule.read_text(encoding='utf-8'))
        check(layout['pdfSHA256'] == pdf_sha, rule.stem, 'Wrong PDF edition or source file changed')
        pages = layout['pages']
        issues = []
        for name in candidates:
            patch = layout['sources'].get(name)
            if not patch:
                issues.append(f'No rule for {name}')
                continue
            try:
                data = read_source(pdf, cache, book, pages, name)
            except (FileNotFoundError, json.JSONDecodeError, KeyError) as err:
                issues.append(str(err))
                continue
            if digest(data) != patch['sourceSHA256']:
                issues.append(f'{name} page text differs')
                continue
            recipe = apply_patch(data, patch['edits'])
            used = name
            break
        else:
            raise ValueError(f"{rule.stem} cannot apply proofread layout. {' / '.join(issues)}")
    check(digest(recipe) == layout['targetSHA256'], rule.stem, 'Invalid rule data')
    uid, result = parse_recipe(recipe, pdf)
    check(uid == rule.stem, 'Mismatched rule', uid, rule)
    check(all(q['page'] in pages and q['keyPage'] in pages for p in result for g in p['groups']
              for q in g['questions']), uid, 'Page outside source range')
    if input_recipe:
        rule.parent.mkdir(parents=True, exist_ok=True)
        rule.write_text(json.dumps(layout, ensure_ascii=False, separators=(',',':'))+'\n',encoding='utf-8')
    if export:
        export.mkdir(exist_ok=True, parents=True)
        header = 'SOURCE ' + ','.join(map(str, pages))
        (export / (uid + '.txt')).write_text(header+'\n'+recipe+'\n', encoding='utf-8')
    dump(out / uid / 'listening.json', result)
    print(f'{uid} · {used} · {sum(len(p["groups"]) for p in result)} groups · 40 keys · 4 transcripts')
    return result


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--cache', type=Path, default=Path('work/pdf'), help='Page data from local OCR')
    parser.add_argument('--sources', type=Path, help='JSON map of book numbers to PDF paths')
    parser.add_argument('--out', type=Path, default=Path('work/content'))
    parser.add_argument('--only', nargs='*', help='Example C20-T1 C21-T2')
    parser.add_argument('--ocr', choices=['auto','vision','tesseract'], default='auto',
                        help='Use one cache or fall back from Vision to Tesseract. C20 always uses native text.')
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument('--export-layout', type=Path, help='Also export local private text for proofreading')
    mode.add_argument('--compile', type=Path, help='Maintainers only. Replace rules from checked local layout files')
    args = parser.parse_args()
    sources = json.loads((args.sources or args.cache/'sources.json').read_text(encoding='utf-8'))
    ids = args.only or [x.stem for x in sorted((args.compile or RULES).glob('C*-T*.' + ('txt' if args.compile else 'json')))]
    check(ids, 'No layout rules found')
    check(all(re.fullmatch(r'C\d{2}-T[1-9]\d*', x) for x in ids), 'Invalid book/test id')
    for book in sorted({int(x[1:3]) for x in ids}):
        source = sources[str(book)]
        pdf_sha = file_digest(source)
        with pymupdf.open(source) as pdf:
            for uid in ids:
                if not uid.startswith(f'C{book}-'):
                    continue
                build_one(pdf, pdf_sha, args.cache, args.out, book, RULES/(uid+'.json'), args.ocr,
                          args.compile/(uid+'.txt') if args.compile else None, args.export_layout)


if __name__ == '__main__':
    main()
