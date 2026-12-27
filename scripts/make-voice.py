# '쉬운 설명 듣기' 문장(src/phrases.js)을 모두 녹음해 public/voice 에 넣는다
# 이미 녹음한 문장은 그대로 두고 새 문장만 녹음한다. 목소리를 바꾸려면 public/voice를 지우고 실행
# 준비: pip install supertonic, ffmpeg  /  실행: python scripts/make-voice.py [목소리=F1] [모델 폴더]
import json, re, subprocess, sys
from pathlib import Path
from concurrent.futures import ThreadPoolExecutor
import numpy as np
from supertonic import TTS

root = Path(__file__).resolve().parent.parent
voice = sys.argv[1] if len(sys.argv) > 1 else 'F1'
model = sys.argv[2] if len(sys.argv) > 2 else None
js = "import {allLines,lineKey} from './src/phrases.js'; console.log(JSON.stringify(allLines().map(l=>[lineKey(l),l])))"
lines = json.loads(subprocess.run(['node', '--input-type=module', '-e', js], cwd=root, capture_output=True, check=True).stdout.decode('utf-8'))
assert len({k for k, _ in lines}) == len(lines), '문장 열쇠가 겹칩니다'

tts = TTS(model_dir=model, intra_op_num_threads=3, inter_op_num_threads=1)
style = tts.get_voice_style(voice_name=voice)

def trim(w, sr):
    """앞뒤의 빈 소리를 잘라 문장 사이 간격을 고르게 한다"""
    loud = np.flatnonzero(np.abs(w) > 0.004)
    a, b = max(0, loud[0] - int(sr * .03)), min(len(w), loud[-1] + int(sr * .25))
    return w[a:b]

def spoken(s):
    """띄어 쓰지만 한 덩어리로 읽어야 하는 말을 붙인다 (화면 글자는 그대로)"""
    s = re.sub(r'(지켜|꺼내) (주|줄)', r'\1\2', s)
    return re.sub(r'(는|한) 게 ', r'\1게 ', s).replace('되잡아 가', '되잡아가').replace('둬 볼까요', '둬볼까요').replace('끝나 버려요', '끝나버려요').replace(' 거나 마찬가지', '거나 마찬가지')

def pauses(w, sr):
    """말하는 도중 0.11초 이상 쉬는 구간들(초)"""
    n = sr // 100
    e = np.sqrt((w[:len(w) // n * n].reshape(-1, n) ** 2).mean(1))
    loud = np.flatnonzero(e >= .035 * e.max())
    return sorted((g - 1) / 100 for g in np.diff(loud) if g - 1 >= 11)

def ending(w, sr):
    """말끝: (소리가 줄어드는 시간 ms, 마지막 소리 덩어리 길이 ms). 짧으면 '~요'가 잘린 것처럼 들린다"""
    n = sr // 200
    e = np.convolve(np.sqrt((w[:len(w) // n * n].reshape(-1, n) ** 2).mean(1)), np.ones(3) / 3, 'same')
    d = 20 * np.log10(e / np.percentile(e, 95) + 1e-6)
    b = a = s = np.flatnonzero(d > -30)[-1]
    while a > 0 and d[a] < -8: a -= 1
    while s > 0 and (d[s] > -22 or b - s < 8): s -= 1
    return (b - a) * 5, (b - s) * 5

NEXT = '다시 한번 둬볼까요?'

def cut(w, sr, say):
    """뒤에 붙여 읽은 NEXT를 떼어 낸다. 글자 수로 어림한 자리 근처에서 가장 긴 쉼이 경계다. (소리, 경계 쉼 초)"""
    n = sr // 200
    i = np.flatnonzero(np.abs(w[:len(w) // n * n]).reshape(-1, n).max(1) > .004)
    g = np.diff(i)
    at = (i[:-1] - i[0]) / (i[-1] - i[0])
    k = np.where(abs(at - len(say) / (len(say) + len(NEXT))) < .2, g, 0).argmax()
    return w[:(i[k] + min(int(g[k] * .8), 50)) * n], g[k] / 200

def sentence(say):
    """한 문장을 녹음한다. 엉뚱한 데서 끊기거나 말끝이 짧으면 다시 하고, 가장 나은 것을 쓴다"""
    ok = len(re.findall(r', ', say))                       # '앗,' '자,' 뒤에서는 쉬어도 된다
    best = None
    for take in range(8):
        # 문장 하나만 읽히면 말끝을 급하게 맺는다. 뒤에 말이 이어지게 읽히고 그 앞에서 자르면 자연스럽게 잦아든다
        wav, _ = tts.synthesize(f'{say} {NEXT}', voice_style=style, lang='ko', total_steps=8,
                                speed=1.05 if take < 3 else 1.12)       # 자꾸 끊기면 조금 빠르게 읽혀 쉼을 줄인다
        sr = tts.sample_rate
        w, edge = cut(np.asarray(wav, dtype=np.float32).reshape(-1), sr, say)
        w = trim(w, sr)
        p = pauses(w, sr)
        bad = sum(p[:len(p) - ok]) if len(p) > ok else 0
        fall, tail = ending(w, sr)
        score = bad * 3 + max(0, 80 - fall) / 80 + max(0, 260 - tail) / 260 + max(0, .2 - edge) * 5
        if best is None or score < best[0]: best = (score, w, bad, fall, tail)
        if score == 0: break
    if best[0] > .15: print(f'확인 필요 {best[0]:.2f} (끊김 {best[2]:.2f}초, 말끝 {best[3]}/{best[4]}ms): {say}', flush=True)
    return np.concatenate([best[1], np.zeros(int(tts.sample_rate * .1), dtype=np.float32)])

def record(item):
    key, text = item
    sr = tts.sample_rate
    parts = [sentence(x) for x in re.split(r'(?<=[.!?]) ', spoken(text))]
    gap = np.zeros(int(sr * .4), dtype=np.float32)
    w = np.concatenate([x for p in parts for x in (p, gap)][:-1])
    mp3 = subprocess.run(['ffmpeg', '-v', 'error', '-f', 'f32le', '-ar', str(tts.sample_rate), '-ac', '1', '-i', '-',
        '-af', 'loudnorm=I=-17:TP=-2,aresample=24000', '-b:a', '40k', '-f', 'mp3', '-'], input=w.tobytes(), capture_output=True, check=True).stdout
    return key, mp3, len(w) / tts.sample_rate, text

out = root / 'public' / 'voice'
out.mkdir(parents=True, exist_ok=True)
index, blob, slow = {}, bytearray(), []
old, data = {}, b''
if (out / 'voice.json').exists():
    old, data = json.loads((out / 'voice.json').read_text(encoding='utf-8')), (out / 'voice.bin').read_bytes()
for key, _ in lines:
    if key in old:
        at, size = old[key]
        index[key] = [len(blob), size]
        blob += data[at:at + size]
lines = [l for l in lines if l[0] not in index]
def save():
    (out / 'voice.bin').write_bytes(blob)
    (out / 'voice.json').write_text(json.dumps(index), encoding='utf-8')

with ThreadPoolExecutor(4) as ex:
    for key, mp3, sec, text in ex.map(record, lines):
        index[key] = [len(blob), len(mp3)]
        blob += mp3
        slow.append((len(text) / sec, sec, text))
        if len(slow) % 40 == 0: save()                     # 중간에 멈춰도 이어서 할 수 있게
save()
slow.sort()
print(f'{len(index)}문장, {len(blob) / 1e6:.1f}MB, 목소리 {voice}')
print('초당 글자 수가 가장 적은/많은 문장 (이상하면 다시 들어 볼 것):')
for r in slow[:4] + slow[-4:]: print(f'  {r[0]:.1f} {r[1]:.1f}초 {r[2]}')
