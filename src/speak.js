// 쉬운 설명을 소리로 들려준다. 미리 녹음해 앱에 넣어 둔 음성(scripts/make-voice.py)을 쓰고,
// 녹음이 없는 문장이 있으면 기기의 한국어 음성으로, 그것도 없으면 글을 읽을 시간만큼 기다린다
import { lineKey } from './phrases.js';

const GAP = 0.5;          // 문장 사이 쉬는 시간(초)
const SCENE_GAP = 1100;   // 한 장면을 다 읽고 다음 장면으로 넘어가기 전에 쉬는 시간(ms)
let ctx, clips, turn = 0, timer = 0, sources = [], keep = null;
const synth = window.speechSynthesis;
synth?.getVoices();                     // 음성 목록을 미리 불러 둔다

/** 녹음 묶음(모든 문장을 이어 붙인 파일 하나)과 문장별 위치를 읽는다 */
function loadClips() {
  clips ??= Promise.all([
    fetch('voice/voice.json').then((r) => r.json()),
    fetch('voice/voice.bin').then((r) => (r.ok ? r.arrayBuffer() : Promise.reject())),
  ]).catch(() => { clips = null; return null; });
  return clips;
}
const korean = () => synth?.getVoices().find((v) => /^ko/i.test(v.lang));

export function stopSpeak() {
  turn++; clearTimeout(timer);
  if (keep) { keep = null; synth.cancel(); }   // 기기 음성을 쓸 때만 멈춘다 (녹음의 끝소리를 건드리지 않게)
  for (const s of sources) { s.onended = null; try { s.stop(); } catch { /* 아직 시작 전 */ } }
  sources = [];
}

/** 버튼을 누른 순간에 불러야 휴대폰에서 소리가 허용된다 */
export function wakeSpeak() {
  ctx ??= new (window.AudioContext || window.webkitAudioContext)();
  ctx.resume?.().catch(() => {});
}

export async function speak(lines, done) {
  stopSpeak();
  const my = turn, text = lines.join(' ');
  const end = () => { if (my === turn) { turn++; clearTimeout(timer); done(); } };
  const wait = (ms) => { clearTimeout(timer); timer = setTimeout(end, ms); };
  const pack = await loadClips();
  if (my !== turn) return;
  const at = pack && lines.map((l) => pack[0][lineKey(l)]);
  if (ctx && at?.every(Boolean)) {
    try {
      const bufs = await Promise.all(at.map(([from, size]) => ctx.decodeAudioData(pack[1].slice(from, from + size))));
      if (my !== turn) return;
      let t = ctx.currentTime + 0.05;
      sources = bufs.map((b) => {
        const s = ctx.createBufferSource();
        s.buffer = b; s.connect(ctx.destination); s.start(t); t += b.duration + GAP;
        return s;
      });
      // 끝났다는 신호는 소리가 스피커(특히 블루투스)로 다 나오기 전에 온다. 그만큼 더 기다려 끝말이 잘리지 않게 한다
      sources.at(-1).onended = () => { sources = []; if (my === turn) wait(SCENE_GAP + Math.min(1, ctx.outputLatency || 0.2) * 1000); };
      return wait((t - ctx.currentTime) * 1000 + 5000);   // 끝났다는 신호가 안 와도 멈추지 않게
    } catch { if (my !== turn) return; }
  }
  const reading = 1500 + text.length * 130;
  if (!synth || (synth.getVoices().length > 0 && !korean())) return wait(reading);
  const u = keep = new SpeechSynthesisUtterance(text);   // keep: 읽는 도중에 사라지지 않게 붙잡아 둔다
  u.lang = 'ko-KR'; u.rate = 0.95;
  const v = korean(); if (v) u.voice = v;
  u.onstart = () => { if (my === turn) wait(6000 + text.length * 350); };
  u.onend = end;
  u.onerror = () => { if (my === turn) wait(reading); };
  wait(3000 + reading);
  setTimeout(() => { if (my === turn) synth.speak(u); }, 80);   // 멈춘 직후에는 바로 읽지 못하는 기기가 있다
}
