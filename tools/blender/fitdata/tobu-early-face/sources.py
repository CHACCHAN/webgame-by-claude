"""Inspect private Commons originals and select whole- or cropped-frame working views.
No image is written in the source tree. In models from frontend, run with
python3 -I .../sources.py "$R/ref" a01 a02 ... or --crops a01:left,top,... (see below).
"""
from pathlib import Path
import argparse
import math
import re
from html import unescape
from PIL import Image, ImageDraw, ImageFont, ImageOps


def fields(path):
    page = unescape(path.with_suffix('.html').read_text())
    lic = re.findall(r'licensetpl_short".*?>([^<]+)<', page)
    credit = re.search('id="fileinfotpl_aut".*?</td>\\s*<td[^>]*>(.*?)</td>', page, re.S)
    author = re.sub(r'<[^>]*>', '', credit[1]).strip().split('\n')[0] if credit else '?'
    with Image.open(path) as im:
        exif = im.getexif().get_ifd(34665)
        mm, equiv = exif.get(37386), exif.get(41989)
        print(path.stem, *im.size, author[:45], lic, mm, equiv, 'f px',
              round(equiv*math.hypot(*im.size)/43.27) if equiv else '?')


def sheet(folder, name, keys, ncols=3):
    w, h = 472, 328
    out = Image.new('RGB', (ncols*w, (h+24)*math.ceil(len(keys)/ncols)), '#191919')
    for i, key in enumerate(keys):
        path = folder/(key+'.jpg')
        fields(path)
        with Image.open(path) as im:
            im.draft('RGB', (w*2,h*2))
            im = ImageOps.contain(im, (w,h), Image.Resampling.LANCZOS)
            x = i%ncols*w
            y = i//ncols*(h+24)
            out.paste(im, (x+(w-im.width)//2,y))
            ImageDraw.Draw(out).text((x+4,y+h), key, fill='#fff', font=ImageFont.load_default(size=18))
    out.save(folder.parent/(name+'.jpg'), quality=92)


def crop(folder, specs):
    for spec in specs:
        key, coords = spec.split(':')
        left, top, width, height, display = map(int, coords.split(','))
        with Image.open(folder/(key.lstrip('s')+'.jpg')) as im:
            assert 0 <= left <= im.width-width and 0 <= top <= im.height-height, spec
            part = im.crop((left,top,left+width,top+height))
            part.resize((display, round(display*height/width)), Image.Resampling.LANCZOS).save(
                folder.parent/('meas-'+key+'.png'))


if __name__ == '__main__':
    p = argparse.ArgumentParser()
    p.add_argument('folder', type=Path)
    p.add_argument('keys', nargs='+')
    p.add_argument('--crops', action='store_true', help='key:left,top,width,height,displayWidth (prefix s on side crops)')
    p.add_argument('--name', default='catalog')
    opt = p.parse_args()
    if opt.folder.resolve().parent.name != 'review' or '.devcontainer' not in opt.folder.resolve().parts:
        p.error('use the private review area')
    if opt.crops:
        crop(opt.folder, opt.keys)
    else:
        sheet(opt.folder, opt.name, opt.keys)
