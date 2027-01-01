# assets/icon-source.webp -> public/icons/*.png  (필요: Pillow)
# 그림 속 둥근 틀 모양대로 오려 내고, 아래로 튀어나온 이름표는 살린다.
from pathlib import Path
from PIL import Image, ImageDraw
root = Path(__file__).resolve().parent.parent
src = Image.open(root / 'assets/icon-source.webp').convert('RGB')
print('source', src.size)
K = 3; k = src.width / 1024 * K
m = Image.new('L', (src.width * K, src.height * K)); d = ImageDraw.Draw(m)
d.rounded_rectangle([102 * k, 102 * k, 922 * k, 922 * k], 152 * k, fill=255)
d.polygon([(x * k, y * k) for x, y in [(290, 890), (300, 913), (366, 917), (380, 936), (392, 940), (634, 940), (646, 936), (660, 917), (726, 913), (736, 890)]], fill=255)
m = m.resize(src.size, Image.LANCZOS)
art = src.copy(); art.putalpha(m)
def crop(im, cx, cy, half):
    s = src.width / 1024
    return im.crop([round(v * s) for v in (cx - half, cy - half, cx + half, cy + half)])
out = root / 'public/icons'
icon = crop(art, 512, 521, 422)
for n in (192, 512): icon.resize((n, n), Image.LANCZOS).save(out / f'teacher-{n}.png')
# 안드로이드가 모양대로 자르는 아이콘: 바탕을 꽉 채운다
bg = Image.new('RGBA', src.size, (*src.getpixel((round(src.width * .5), round(src.height * .97))), 255))
bg.alpha_composite(art)
full = crop(bg, 512, 517, 500)  # 안드로이드는 바깥 약 13%를 잘라 낸다
full.resize((512, 512), Image.LANCZOS).save(out / 'teacher-maskable-512.png')
full.convert('RGB').resize((180, 180), Image.LANCZOS).save(out / 'apple-touch-icon.png')
# 상대·코치 얼굴
crop(src, 618, 268, 140).resize((192, 192), Image.LANCZOS).save(out / 'coach.png')
# 안드로이드 앱 아이콘 앞그림: 108dp 가운데 72dp만 보이므로 둥근 틀과 이름표가 모두 그 안에 들게 여백을 둔다
res = root / 'android/app/src/main/res'
for name, n in (('mdpi', 108), ('hdpi', 162), ('xhdpi', 216), ('xxhdpi', 324), ('xxxhdpi', 432)):
    d = res / f'mipmap-{name}'
    if not d.is_dir(): continue
    crop(art, 512, 521, 665).resize((n, n), Image.LANCZOS).save(d / 'ic_launcher_foreground.png')
    # 안드로이드 7용: 모양이 이미 정해진 그림
    old = n * 4 // 9
    icon.resize((old, old), Image.LANCZOS).save(d / 'ic_launcher.png')
    disc = Image.new('L', (old * 4, old * 4)); ImageDraw.Draw(disc).ellipse([0, 0, old * 4 - 1, old * 4 - 1], fill=255)
    rnd = Image.new('RGBA', src.size, (0x17, 0x40, 0x59, 255)); rnd.alpha_composite(art)
    rnd = crop(rnd, 512, 521, 443).resize((old, old), Image.LANCZOS); rnd.putalpha(disc.resize((old, old), Image.LANCZOS))
    rnd.save(d / 'ic_launcher_round.png')
