"""
photos.py: the photographs a subject is measured on. They are never committed: git holds fitdata/<id>/ref/list.json (title,
author, licence, page), the pictures lie in FIT_HOME/<id>/ref.

  photos.py <id> fetch [photo …] [--width 3840]   those of ref/list.json, or the ones named; the width wanted is SIZE's in clicks.py if it is there
  photos.py <id> exif  [photo …]                  size of the original, camera, focal length → f in pixels (a start for F0 in clicks.py)
  photos.py <id> sheet <out.jpg> [photo …] [--cols 4]          all of them on one sheet, with their keys
  photos.py <id> tile  <out.jpg> <photo> x0,y0,w,h [zoom] [--step 20] [--gamma 1.6]    a part with a pixel grid, to read points off (native pixels)
  photos.py find "<words>" | "Category:<name>" [--limit 50]    looks on Wikimedia Commons: title, size, licence (the search by words is often busy: categories always answer)
  photos.py <id> add <prefix> "File:…" ["File:…" …]            puts them into ref/list.json as <prefix>01, <prefix>02 …

Entries of list.json need `file` ("n07.jpg": the photo's key) and `title` ("File:… .jpg" on Commons); the list may also be
{"photos": […]}, and an entry may have `id` instead of `file`. A photo from elsewhere has `url` and no title.
Commons asks for patience: one file every few seconds, and after a 429 the wait it names.
"""
import argparse
import json
import re
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

AGENT, API = 'reference-photo-fetch/1.0', 'https://commons.wikimedia.org/w/api.php'  # no name, no address: nobody's business
FULL = 43.27                                                                         # mm, the diagonal of the format focal lengths are compared in


def get(url, tries=8):
    for k in range(tries):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers={'User-Agent': AGENT}), timeout=90) as r:
                return r.read()
        except urllib.error.HTTPError as e:
            if e.code in (400, 403, 404, 410):
                raise
            named = e.headers.get('Retry-After') or ''
            wait = max(int(named) if named.isdigit() else 0, 45 * (k + 1) if e.code == 429 else 10 * (k + 1))
            print(f'  answer {e.code}, waiting {wait} s', file=sys.stderr, flush=True)
        except (urllib.error.URLError, TimeoutError, ConnectionError) as e:
            wait = 10 * (k + 1)
            print(f'  {e}, waiting {wait} s', file=sys.stderr, flush=True)
        time.sleep(wait)
    sys.exit(f'no answer from {urllib.parse.urlparse(url).netloc}')


def ask(tries=4, **q):
    for k in range(tries):
        d = json.loads(get(API + '?' + urllib.parse.urlencode({'format': 'json', 'formatversion': '2', 'action': 'query', **q})))
        if 'error' not in d:
            return d
        said = f"{d['error'].get('code')}: {d['error'].get('info', '')[:120]}"
        if not re.search('busy|maxlag|ratelimit', said):
            break
        print(f'  {said} waiting {15 * (k + 1)} s', file=sys.stderr, flush=True)
        time.sleep(15 * (k + 1))
    sys.exit(f'Commons says {said}')


def about(titles, props, **more):
    """{title as asked: its page's imageinfo}"""
    out = {}
    for i in range(0, len(titles), 20):
        part = titles[i:i + 20]
        d = ask(prop='imageinfo', iiprop=props, titles='|'.join(part), **more)['query']
        to = {n['from']: n['to'] for k in ('normalized', 'redirects') for n in d.get(k, [])}
        pages = {p['title']: p['imageinfo'][0] for p in d['pages'] if p.get('imageinfo')}
        for t in part:
            u = to.get(t, t)
            out[t] = pages.get(to.get(u, u))
    return out


def listed(s):
    """[{key, title, url, …}] whatever the shape of the list"""
    path = s.data / 'ref' / 'list.json'
    if not path.exists():
        sys.exit(f'{path} is missing: photos.py find …, then photos.py {s.id} add …')
    L = json.loads(path.read_text())
    out = []
    for e in L if isinstance(L, list) else L['photos']:
        title = e.get('title') or ''
        out.append({**e, 'key': Path(e.get('file') or e['id']).stem, 'title': title if title.startswith('File:') or not title else 'File:' + title})
    return out


def chosen(s, keys):
    L = listed(s)
    missing = set(keys) - {e['key'] for e in L}
    if missing:
        sys.exit(f'not in ref/list.json: {" ".join(sorted(missing))}')
    return [e for e in L if not keys or e['key'] in keys]


def fetch(s, keys, width):
    size = s.option('SIZE', {})
    s.ref.mkdir(parents=True, exist_ok=True)
    todo = [e for e in chosen(s, keys) if s.photo(e['key']) is None]
    print(f'{len(todo)} to fetch into {s.ref}')
    for e in todo:
        w, url = width or size.get(e['key'], [3840])[0], e.get('url')
        if e['title']:
            i = about([e['title']], 'url|size', iiurlwidth=w)[e['title']]
            if i is None:
                print(e['key'], 'is not on Commons any more:', e['title'])
                continue
            url = i['url'] if w >= i['width'] else i['thumburl']                     # Commons draws nothing larger than the original
        try:
            data = get(url)
        except urllib.error.HTTPError as err:
            print(e['key'], 'gone:', err.code)
            continue
        path = s.ref / (e['key'] + ('.png' if data[:4] == b'\x89PNG' else '.jpg'))
        path.write_bytes(data)
        import cv2
        im = cv2.imread(str(path))
        if im is None:
            path.unlink()
            print(e['key'], 'is no picture')
            continue
        print(e['key'], f'{im.shape[1]}x{im.shape[0]}', f'{len(data) // 1024} kB', '' if e['key'] not in size or abs(im.shape[1] / im.shape[0] / (size[e['key']][0] / size[e['key']][1]) - 1) < 0.004 else f'NOT the proportions of SIZE {size[e["key"]]}: another version of the file', flush=True)
        time.sleep(4)


def exif(s, keys):
    def number(v):
        a, _, b = str(v).partition('/')
        try:
            return float(a) / float(b or 1)
        except (ValueError, ZeroDivisionError):
            return None

    size, L = s.option('SIZE', {}), [e for e in chosen(s, keys) if e['title']]
    info = about([e['title'] for e in L], 'metadata|size')
    for e in L:
        i = info[e['title']]
        if i is None:
            print(e['key'], 'is not on Commons any more')
            continue
        m = {x['name']: x['value'] for x in i.get('metadata') or []}
        W = size.get(e['key'], [min(3840, i['width'])])[0]
        f35, f, dots, unit = number(m.get('FocalLengthIn35mmFilm')), number(m.get('FocalLength')), number(m.get('FocalPlaneXResolution')), {3: 10.0, 4: 1.0}.get(int(number(m.get('FocalPlaneResolutionUnit')) or 2), 25.4)
        wide = number(m.get('ExifImageWidth') or m.get('PixelXDimension')) or i['width']
        est = [f"{f35 / FULL * W * (1 + (i['height'] / i['width']) ** 2) ** .5:.0f} (35 mm figure)"] if f35 else []
        est += [f'{f * dots / unit * W / wide:.0f} (sensor)'] if f and dots else []
        print(f"{e['key']} original {i['width']}x{i['height']} {m.get('Model', '?')} f {f or '?'} mm, 35 mm: {f35 or '?'} → f in px at width {W}: {', '.join(est) or 'unknown'}")
    print('Right only for a whole frame: a cropped picture shows less than its figure says, f grows by (width of the frame / width of the crop).')


def find(words, limit):
    if words.startswith('Category:'):
        d = ask(list='categorymembers', cmtitle=words, cmlimit=str(limit), cmtype='file|subcat')['query']['categorymembers']
    else:
        d = ask(list='search', srsearch=words, srnamespace='6', srlimit=str(min(limit, 50)))['query']['search']
    titles = [p['title'] for p in d]
    if not titles:
        print('nothing there' + (': no such category, or an empty one' if words.startswith('Category:') else ''))
    for t in titles:
        if not t.startswith('File:'):
            print(t)
    files = [t for t in titles if t.startswith('File:')]
    for t, i in about(files, 'size|extmetadata').items():
        if i:
            print(f"{i['width']}x{i['height']}  {i['extmetadata'].get('LicenseShortName', {}).get('value', '?')}  {t}")


def add(s, prefix, titles):
    path = s.data / 'ref' / 'list.json'
    whole = json.loads(path.read_text()) if path.exists() else []
    L = whole if isinstance(whole, list) else whole['photos']
    have, n = {e.get('title') for e in L}, max([int(m[1]) for e in L if (m := re.fullmatch(re.escape(prefix) + r'(\d+)', Path(e.get('file') or e['id']).stem))] or [0])
    plain = lambda v: re.sub(r'\s+', ' ', re.sub(r'<[^>]+>', '', v)).strip()
    for t, i in about(titles, 'url|size|extmetadata').items():
        if i is None or t in have:
            print('already there' if t in have else 'not on Commons:', t)
            continue
        n += 1
        g = lambda k: plain(i['extmetadata'].get(k, {}).get('value', ''))
        L.append({'file': f'{prefix}{n:02d}.jpg', 'title': t, 'url': i['descriptionurl'], 'author': g('Artist'), 'license': g('LicenseShortName'), 'original_size': [i['width'], i['height']]})
        print(L[-1]['file'], t)
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(whole, ensure_ascii=False, indent=1) + '\n')


def sheet(s, out, keys, cols, cell=(640, 460)):
    import cv2
    import numpy as np
    ims = []
    for key in keys or sorted(p.stem for p in s.ref.iterdir() if p.suffix in ('.jpg', '.png', '.jpeg')):
        im = cv2.imread(str(s.photo(key)))
        k = min(cell[0] / im.shape[1], cell[1] / im.shape[0])
        im, o = cv2.resize(im, None, fx=k, fy=k, interpolation=cv2.INTER_AREA), np.full((cell[1], cell[0], 3), 255, np.uint8)
        o[:im.shape[0], :im.shape[1]] = im
        cv2.putText(o, key, (8, 26), 0, .9, (0, 0, 255), 2, cv2.LINE_AA)
        ims.append(o)
    ims += [np.full_like(ims[0], 255)] * (-len(ims) % cols)
    cv2.imwrite(out, np.vstack([np.hstack(ims[i:i + cols]) for i in range(0, len(ims), cols)]), [1, 90])
    print(out)


def tile(s, out, key, box, zoom, step, gamma):
    import cv2
    import numpy as np
    im = cv2.imread(str(s.photo(key)))
    size = s.option('SIZE', {}).get(key)
    if size and im.shape[1] != size[0]:                                              # read in the pixels clicks.py counts in
        im = cv2.resize(im, tuple(size), interpolation=cv2.INTER_AREA)
    x0, y0, w, h = box
    X, Y = lambda x: int((x - x0) * zoom), lambda y: int((y - y0) * zoom)
    o = cv2.warpAffine(im, np.array([[zoom, 0, -x0 * zoom], [0, zoom, -y0 * zoom]]), (int(w * zoom), int(h * zoom)), flags=cv2.INTER_CUBIC, borderValue=(60, 60, 60))
    if gamma != 1:
        o = (np.clip(o / 255.0, 0, 1) ** (1 / gamma) * 255).astype(np.uint8)
    g = o.copy()
    xs, ys = range(int(np.ceil(x0 / step)) * step, int(x0 + w), step), range(int(np.ceil(y0 / step)) * step, int(y0 + h), step)
    ink = lambda v: (0, 255, 255) if v % (5 * step) == 0 else (0, 200, 0)
    for x in xs:
        cv2.line(g, (X(x), 0), (X(x), g.shape[0]), ink(x), 1)
    for y in ys:
        cv2.line(g, (0, Y(y)), (g.shape[1], Y(y)), ink(y), 1)
    o = cv2.addWeighted(g, .38, o, .62, 0)

    def label(t, p):
        cv2.putText(o, str(t), p, 0, .45, (0, 0, 0), 3, cv2.LINE_AA)
        cv2.putText(o, str(t), p, 0, .45, (80, 255, 255), 1, cv2.LINE_AA)

    for x in xs:
        if x % (5 * step) == 0:
            label(x, (X(x) + 2, 13))
            label(x, (X(x) + 2, o.shape[0] - 5))
    for y in ys:
        if y % (5 * step) == 0:
            label(y, (2, Y(y) - 3))
            label(y, (o.shape[1] - 42, Y(y) - 3))
    cv2.imwrite(out, o, [1, 93])
    print(out, o.shape)


if __name__ == '__main__':
    a = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    a.add_argument('id', help='the subject, or "find"')
    a.add_argument('what', nargs='+')
    a.add_argument('--width', type=int)
    a.add_argument('--cols', type=int, default=4)
    a.add_argument('--step', type=int, default=20)
    a.add_argument('--gamma', type=float, default=1.0)
    a.add_argument('--limit', type=int, default=50)
    a = a.parse_intermixed_args()
    if a.id == 'find':
        find(' '.join(a.what), a.limit)
        sys.exit()
    from subject import Subject
    s, (what, *rest) = Subject(a.id), a.what
    if what == 'fetch':
        fetch(s, rest, a.width)
    elif what == 'exif':
        exif(s, rest)
    elif what == 'sheet':
        sheet(s, str(s.out(rest[0])), rest[1:], a.cols)
    elif what == 'tile':
        tile(s, str(s.out(rest[0])), rest[1], tuple(map(float, rest[2].split(','))), float(rest[3]) if len(rest) > 3 else 1.0, a.step, a.gamma)
    elif what == 'add':
        add(s, rest[0], rest[1:])
    else:
        sys.exit(__doc__)
