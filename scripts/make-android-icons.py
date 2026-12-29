# public/icons -> android/app/src/main/res 의 앱 아이콘과 시작 화면 그림 (필요: Pillow)
from pathlib import Path
from PIL import Image, ImageDraw
root = Path(__file__).resolve().parent.parent
res = root / 'android/app/src/main/res'
full = Image.open(root / 'public/icons/teacher-maskable-512.png').convert('RGBA')
logo = Image.open(root / 'public/icons/teacher-512.png').convert('RGBA')
bg = full.getpixel((3, 3))
# 안드로이드는 108 중 가운데 72만 보여 주므로 설치형 웹앱과 같은 크기로 보이게 줄여 넣는다
fg = Image.new('RGBA', (1080, 1080), bg)
fg.paste(full.resize((970, 970), Image.LANCZOS), (55, 55))
seen = fg.crop((180, 180, 900, 900))
def cut(kind):
    m = Image.new('L', seen.size, 0); d = ImageDraw.Draw(m)
    d.ellipse((0, 0, 719, 719), fill=255) if kind == 'round' else d.rounded_rectangle((0, 0, 719, 719), 130, fill=255)
    im = seen.copy(); im.putalpha(m); return im
for name, k in dict(mdpi=1, hdpi=1.5, xhdpi=2, xxhdpi=3, xxxhdpi=4).items():
    out = res / f'mipmap-{name}'
    def save(im, dp, file): im.resize((round(dp * k),) * 2, Image.LANCZOS).save(out / file)
    save(fg, 108, 'ic_launcher_foreground.png')
    save(cut('square'), 48, 'ic_launcher.png')
    save(cut('round'), 48, 'ic_launcher_round.png')
(res / 'values/ic_launcher_background.xml').write_text('<?xml version="1.0" encoding="utf-8"?>\n<resources>\n    <color name="ic_launcher_background">#%02X%02X%02X</color>\n</resources>\n' % bg[:3], encoding='utf-8')
# 시작 화면: 288dp 중 가운데 지름 192dp 원만 보인다
sp = Image.new('RGBA', (1152, 1152), (0, 0, 0, 0))
sp.alpha_composite(logo.resize((520, 520), Image.LANCZOS), (316, 316))
(res / 'drawable-xxxhdpi').mkdir(exist_ok=True)
sp.save(res / 'drawable-xxxhdpi/splash_logo.png')
