"""Set a review sheet from the ten Cycles views. python3 service_sheet.py DIR FILE.jpg"""
from pathlib import Path
import sys
from PIL import Image, ImageDraw, ImageFont


def make_sheet(root, out):
    models = [
        ('Rescue', '空港用消防車', '放水銃、巻き上げ式の機材扉、後部はしご', '消防署前・滑走路監視所'),
        ('Tanker', '航空燃料給油車', '点検通路、給油操作盤、ホース収納部', '駐機場'),
        ('Escort', '先導車', '誘導用の市松模様、ルーフラック、橙色の警光灯', '管制塔側の駐機場'),
        ('Tug', '航空機牽引車', '牽引バー、連結器、格納時の支持脚', '航空機のそば'),
        ('Cart', '移動電源車', '折り畳み式の牽引枠、給電ケーブル、操作盤', '機体のそば'),
    ]
    w, mw, pad, gap, head = 2048, 970, 47, 14, 176
    mh = round(mw / 1.9)
    cell = mh + 73
    h = head + len(models)*cell + 84
    paper = Image.new("RGB", (w, h), "#101c29")
    draw = ImageDraw.Draw(paper)
    white, green, grey, honey = '#f0f5f7', '#85d5dd', '#b9c8d4', '#ffbe62'
    def font(size, family='Sans', weight='Medium'):
        return ImageFont.truetype('/usr/share/fonts/opentype/noto/Noto'+family+'CJK-'+weight+'.ttc', size, index=0)
    def label(x, y, text, face, color=white, anchor='lm'):
        draw.text((x,y), text, font=face, fill=color, anchor=anchor)
    small, body, title = font(24), font(26), font(34, weight='Bold')
    label(pad, 43, 'TOUGE  NOCTURNE     /     エドワーズ空軍基地', small, green)
    label(w-pad, 43, '地上支援車両     01', small, grey, 'rm')
    label(pad, 114, '空港で働く車両', font(57, 'Serif', 'Bold'))
    label(w-pad, 116, '左は前方、右は後方から撮影。車種ごとに縮尺が異なります。', body, grey, 'rm')
    draw.line((pad,head-6,w-pad,head-6),fill='#536173',width=1)
    for i,(key, name, details, location) in enumerate(models):
        top = head+i*cell
        label(pad, top+34, chr(65+i), title, honey)
        label(pad+56, top+34, name, title)
        label(pad+410, top+34, details, body, grey)
        label(w-pad, top+34, location, small, green,'rm')
        for k,side in enumerate(['front','rear']):
            with Image.open(root / (key+'_'+side+'.png')) as scene:
                paper.paste(scene.convert('RGB').resize((mw,mh),Image.Resampling.LANCZOS),(pad+k*(mw+gap), top+64))
    label(pad,h-43,'BLENDER    /    CYCLES     ·     CPU', small,green)
    label(w-pad,h-43,'既存の配置をもとにした自作モデル 5 車種。灯火は駐車時の消灯状態です。', small,grey,'rm')
    paper.save(out,quality=94,subsampling=0, optimize=True)


if __name__ == '__main__':
    make_sheet(Path(sys.argv[1]),sys.argv[2])
