// 파일 없이 WebAudio로 합성하는 효과음
// 기물 소리: 설정에서 고른 5종 (이동·잡기·캐슬링·체크)
// 잡기·체크 효과: 기물 소리 위에 얹는 이벤트 음 (설정에서 고른다)
// 알림음: 코칭할 것이 있으면 호루라기, 대국 종료는 마림바, 체크메이트는 전용 효과음
const VOLUME = 0.5;   // 앱 전체 음량 (모든 소리에 똑같이 곱한다)
let ctx, out, noise;

function setup(c = null) {
  if (c) { ctx = c; out = null; noise = null; }
  ctx ??= new (window.AudioContext || window.webkitAudioContext)();
  if (ctx.state === 'suspended') ctx.resume?.().catch(() => {});
  if (!out) {
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass'; lp.frequency.value = 2600; lp.Q.value = 0.5;
    const master = ctx.createGain();
    master.gain.value = 0.9 * VOLUME;
    lp.connect(master).connect(ctx.destination);
    out = lp;
  }
  if (!noise) {
    const len = Math.floor(ctx.sampleRate * 0.08);
    noise = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = noise.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
  }
  return ctx.currentTime;
}

function env(g, t, peak, decay, attack = 0.002) {
  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(peak, t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
}

function sine(t, freq, peak, decay, drop = 1) {
  const o = ctx.createOscillator(), g = ctx.createGain();
  o.type = 'sine';
  o.frequency.setValueAtTime(freq, t);
  if (drop !== 1) o.frequency.exponentialRampToValueAtTime(freq * drop, t + decay);
  env(g, t, peak, decay);
  o.connect(g).connect(out);
  o.start(t); o.stop(t + decay + 0.05);
}

export const SOUND_TYPES = [
  ['wood', '원목', '나무 판에 놓는 ‘톡’ 소리'],
  ['marble', '대리석', '돌이 부딪히는 또렷한 ‘딱’ 소리'],
  ['felt', '펠트', '낮고 조용한 ‘툭’ 소리'],
  ['pop', '팝', '게임처럼 통통 튀는 ‘뽁’ 소리'],
  ['xylophone', '실로폰', '맑게 울리는 ‘딩’ 소리'],
];

// 기물이 판에 닿는 소리 한 번 (f=음높이 배율, v=크기)
function hit(o, type, t, f, v) {
  const tone = (h, g, d, to) => {
    const x = ctx.createOscillator(), a = ctx.createGain();
    x.frequency.setValueAtTime(h * f, t);
    if (to) x.frequency.exponentialRampToValueAtTime(to * f, t + d * 0.7);
    a.gain.setValueAtTime(0.0001, t);
    a.gain.exponentialRampToValueAtTime(g * v, t + 0.002);
    a.gain.exponentialRampToValueAtTime(0.0001, t + d);
    x.connect(a).connect(o); x.start(t); x.stop(t + d + 0.01);
  };
  const burst = (ty, h, g, d) => {
    const n = Math.ceil(ctx.sampleRate * d), b = ctx.createBuffer(1, n, ctx.sampleRate), q = b.getChannelData(0);
    for (let k = 0; k < n; k++) q[k] = (Math.random() * 2 - 1) * Math.pow(1 - k / n, 3);
    const x = ctx.createBufferSource(), l = ctx.createBiquadFilter(), a = ctx.createGain();
    x.buffer = b; l.type = ty; l.frequency.value = h * f; a.gain.value = g * v;
    x.connect(l).connect(a).connect(o); x.start(t);
  };
  ({
    wood() { tone(430, .5, .09); tone(1010, .25, .055); tone(1760, .12, .03); burst('lowpass', 2600, .5, .025); },
    marble() { tone(1850, .28, .1); tone(3120, .2, .07); tone(4700, .1, .04); burst('highpass', 3000, .45, .012); },
    felt() { tone(190, .75, .14, 115); burst('lowpass', 480, .9, .05); },
    pop() { tone(360, .55, .1, 820); },
    xylophone() { tone(784, .42, .5); tone(3136, .12, .16); burst('highpass', 2500, .12, .01); },
  })[type]();
}

// ── 이벤트 효과음 재료 ──
let white = null;   // 1초짜리 백색 잡음
function whiteNoise() {
  if (white?.ctx !== ctx) {
    const b = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate), q = b.getChannelData(0);
    for (let k = 0; k < q.length; k++) q[k] = Math.random() * 2 - 1;
    white = { ctx, b };
  }
  return white.b;
}
function shape(a, t, g, at, d) {
  a.gain.setValueAtTime(0.0001, t);
  a.gain.exponentialRampToValueAtTime(g, t + at);
  a.gain.exponentialRampToValueAtTime(0.0001, t + at + d);
}
// 음 하나: f→to로 미끄러지고, at초 만에 커졌다가 d초 동안 사라진다. lp를 주면 부드럽게 깎는다
function note(o, t, f, g, d, { to, at = 0.004, type = 'sine', lp } = {}) {
  const x = ctx.createOscillator(), a = ctx.createGain();
  x.type = type;
  x.frequency.setValueAtTime(f, t);
  if (to) x.frequency.exponentialRampToValueAtTime(to, t + at + d * 0.7);
  shape(a, t, g, at, d);
  if (lp) { const l = ctx.createBiquadFilter(); l.type = 'lowpass'; l.frequency.value = lp; x.connect(l).connect(a); } else x.connect(a);
  a.connect(o); x.start(t); x.stop(t + at + d + 0.02);
}
// 바람·폭발·금속 마찰음: 잡음을 걸러서 만든다
function rush(o, t, kind, f, g, d, { to, at = 0.003, q = 1 } = {}) {
  const x = ctx.createBufferSource(), l = ctx.createBiquadFilter(), a = ctx.createGain();
  x.buffer = whiteNoise(); x.loop = true;
  l.type = kind; l.Q.value = q; l.frequency.setValueAtTime(f, t);
  if (to) l.frequency.exponentialRampToValueAtTime(to, t + at + d);
  shape(a, t, g, at, d);
  x.connect(l).connect(a).connect(o); x.start(t); x.stop(t + at + d + 0.02);
}
const boom = (o, t, g = 1, f = 150) => { note(o, t, f, g, .5, { to: f * .3 }); note(o, t, f * 2.1, g * .35, .16, { to: f * .8 }); rush(o, t, 'lowpass', 1800, g * .5, .2, { to: 200 }); };
const clang = (o, t, g = 1, f = 1) => [1250, 1873, 2710, 3642, 5120].forEach((h, k) => note(o, t, h * f, g * [.2, .17, .13, .09, .05][k], .75 - k * .11, { at: .002 }));
const brass = (o, t, fs, g, d) => fs.forEach((f) => { note(o, t, f, g, d, { type: 'sawtooth', at: .025, lp: 2400 }); note(o, t, f * 1.006, g * .6, d, { type: 'sawtooth', at: .03, lp: 1800 }); });

/** 잡기·체크 효과 5종: [키, 이름, 설명] */
export const FX_TYPES = [
  ['impact', '임팩트', '쿵! 내려찍는 잡기, 둥둥 울리는 체크'],
  ['sword', '검투', '챙! 칼이 부딪히는 잡기, 칼을 뽑는 체크'],
  ['brass', '오케스트라', '빰! 금관과 북의 잡기, 빠밤 울리는 체크'],
  ['arcade', '오락실', '펑! 터지는 잡기, 삐용삐용 경고 체크'],
  ['basic', '기본', '효과 없이 기물 소리만'],
];
const FX = {
  impact: {
    x(o, t) { boom(o, t, .95); rush(o, t, 'highpass', 2600, .35, .05); rush(o, t + .05, 'bandpass', 900, .3, .3, { to: 260, q: .8 }); },
    c(o, t) { boom(o, t, .75, 120); boom(o, t + .2, .95, 160); note(o, t + .2, 466, .16, .7, { type: 'triangle' }); note(o, t + .2, 659, .16, .7, { type: 'triangle' }); },
  },
  sword: {
    x(o, t) { rush(o, t, 'bandpass', 900, .5, .07, { to: 5200, at: .07, q: 1.6 }); clang(o, t + .13); rush(o, t + .13, 'highpass', 4200, .3, .06); boom(o, t + .13, .4, 130); },
    c(o, t) { rush(o, t, 'bandpass', 1800, .45, .12, { to: 7000, at: .2, q: 5 }); clang(o, t + .26, 1, 1.26); clang(o, t + .42, .8, 1.5); },
  },
  brass: {
    x(o, t) { boom(o, t, .7, 110); brass(o, t, [196, 247, 294, 392], .17, .5); },
    c(o, t) { brass(o, t, [220, 262], .2, .13); boom(o, t + .18, .7, 120); brass(o, t + .18, [220, 311, 440], .19, .75); },
  },
  arcade: {
    x(o, t) { note(o, t, 880, .22, .14, { to: 180, type: 'square', lp: 4000 }); rush(o, t + .08, 'lowpass', 3200, .7, .32, { to: 180 }); [523, 784, 1047].forEach((f, k) => note(o, t + .26 + k * .06, f, .16, .1, { type: 'square', lp: 4500 })); },
    c(o, t) { [0, 1, 2].forEach((k) => { note(o, t + k * .2, 620, .2, .16, { to: 1240, at: .01, type: 'square', lp: 3600 }); }); },
  },
};
// 여러 음이 겹쳐도 찢어지지 않게 눌러 준다
function limiter(o) {
  const c = ctx.createDynamicsCompressor();
  c.threshold.value = -12; c.ratio.value = 12; c.attack.value = .002; c.release.value = .12;
  const g = ctx.createGain(); g.gain.value = .68;   // 순간적으로 튀는 첫 타격까지 1.0을 넘지 않게
  c.connect(g).connect(o);
  return c;
}

function strike(o, type, san, t, fx, fo) {
  const E = FX[fx];
  if (E) {
    const x = san.includes('x');
    if (x) { hit(o, type, t, .8, .9); hit(o, type, t + .07, 1, 1); E.x(fo, t + .06); }
    else if (san.startsWith('O')) { hit(o, type, t, 1, .9); hit(o, type, t + .12, .95, .9); }
    else hit(o, type, t, 1, .9);
    if (/[+#]/.test(san)) E.c(fo, t + (x ? .42 : .12));
    return;
  }
  if (san.includes('x')) { hit(o, type, t, .8, .9); hit(o, type, t + .07, 1, 1); }
  else if (san.startsWith('O')) { hit(o, type, t, 1, .9); hit(o, type, t + .12, .95, .9); }
  else hit(o, type, t, 1, .9);
  if (/[+#]/.test(san)) { hit(o, type, t + .13, 1.26, .8); hit(o, type, t + .24, 1.5, .8); }
}

let bus = null;
export function stopMoveSound() { if (bus) { bus.disconnect(); bus = null; } }

/** 기보(예: Nxe5+)에 맞는 기물 소리. 목록이면 간격을 두고 차례로. delay(초) 뒤에 난다 */
export function moveSound(sans, { sound: on, soundType, fx = 'impact' }, delay = 0) {
  if (!on) return;
  try {
    stopMoveSound();
    const due = performance.now() + delay * 1000;
    setup();
    const b = bus = ctx.createGain();
    b.gain.value = 0.8 * VOLUME; b.connect(ctx.destination);
    const type = SOUND_TYPES.some(([k]) => k === soundType) ? soundType : 'wood';
    const start = () => {
      if (bus !== b) return;   // 그 사이 다른 수로 넘어감
      const w = Math.max(0, (due - performance.now()) / 1000);
      const fo = FX[fx] && limiter(b);
      let at = ctx.currentTime + 0.005 + w;
      for (const san of [].concat(sans)) { strike(b, type, san, at, fx, fo); at += fo && /[x+#]/.test(san) ? 1.15 : 0.6; }
    };
    if (ctx.state === 'running') start(); else ctx.resume().then(start, () => {});
  } catch { /* 오디오 미지원 */ }
}

// 첫 소리가 늦지 않도록 미리 만들어 두고, 화면에 손을 대는 순간 깨운다
export function primeAudio() {
  const wake = () => { try { setup(); } catch { /* 오디오 미지원 */ } };
  wake();
  for (const ev of ['pointerdown', 'keydown']) addEventListener(ev, wake, { capture: true, passive: true });
}

// 마림바 느낌의 둥근 음
function mallet(t, freq, gain = 0.22, decay = 0.45) {
  sine(t, freq, gain, decay);
  sine(t, freq * 4, gain * 0.12, decay * 0.25);
  sine(t, freq * 2, gain * 0.15, decay * 0.4);
}

// 심판 호루라기: 안에서 구슬이 구르며 떨리는 높은 소리
function blow(o, t, d, g = 1) {
  const a = ctx.createGain(), trem = ctx.createGain(), lfo = ctx.createOscillator(), am = ctx.createGain(), fm = ctx.createGain();
  a.gain.setValueAtTime(0.0001, t);
  a.gain.exponentialRampToValueAtTime(g, t + .018);
  a.gain.setValueAtTime(g, t + d - .05);
  a.gain.exponentialRampToValueAtTime(0.0001, t + d);
  trem.gain.value = .62; lfo.frequency.value = 38; am.gain.value = .36; fm.gain.value = 110;
  lfo.connect(am).connect(trem.gain); lfo.connect(fm);
  for (const [f, v] of [[2780, .2], [3190, .1], [5560, .025]]) {
    const x = ctx.createOscillator(), y = ctx.createGain();
    x.frequency.setValueAtTime(f * .93, t); x.frequency.exponentialRampToValueAtTime(f, t + .03);
    fm.connect(x.frequency); y.gain.value = v;
    x.connect(y).connect(trem); x.start(t); x.stop(t + d + .02);
  }
  rush(trem, t, 'bandpass', 3000, .16, d, { at: .01, q: 2 });
  trem.connect(a).connect(o); lfo.start(t); lfo.stop(t + d + .02);
}

let mateBus = null;
export function stopMateSound() { if (mateBus) { mateBus.disconnect(); mateBus = null; } }

/** 체크메이트: 왕이 휘청 → 쓰러지며 바람 소리 → land초 뒤 바닥에 쿵 → 승리 팡파르 / 패배의 낮은 울림 */
export function mateSound(won, enabled = true, land = 0.9) {
  if (!enabled) return;
  try {
    stopMateSound();
    setup();
    const m = mateBus = ctx.createGain();
    m.gain.value = .8 * VOLUME; m.connect(ctx.destination);
    const start = () => {
      if (mateBus !== m) return;
      const o = limiter(m), t = ctx.currentTime + 0.01, L = t + land;
      if (land >= .6) {
        note(o, L - .85, 92, .5, .3, { to: 70 }); note(o, L - .6, 98, .5, .3, { to: 72 });   // 심장 박동처럼 휘청
        rush(o, L - .42, 'bandpass', 2400, .5, .06, { to: 320, at: .36, q: 1.2 });
        note(o, L - .42, 620, .14, .08, { to: 150, at: .34, type: 'triangle' });
      }
      boom(o, L, 1, 130); note(o, L, 58, .9, 1.3, { to: 38 }); rush(o, L, 'highpass', 2200, .4, .07);
      boom(o, L + .2, .4, 170);                                                             // 한 번 튀었다 떨어짐
      if (won) {
        brass(o, L + .42, [262, 330, 392], .15, .16); brass(o, L + .6, [262, 330, 392], .15, .16);
        brass(o, L + .78, [349, 440, 523], .15, .3); brass(o, L + 1.1, [392, 494, 587], .15, .26);
        boom(o, L + 1.42, .7, 120); brass(o, L + 1.42, [262, 392, 523, 659], .15, 1.5);
        rush(o, L + 1.42, 'highpass', 5000, .22, 1.3);
      } else {
        brass(o, L + .45, [147, 175, 220], .17, .55); brass(o, L + 1.0, [131, 156, 208], .17, .55);
        boom(o, L + 1.6, .7, 90); brass(o, L + 1.6, [98, 147, 156], .18, 1.7);
      }
    };
    if (ctx.state === 'running') start(); else ctx.resume().then(start, () => {});
  } catch { /* 오디오 미지원 */ }
}

/** 알림음: 코칭 호루라기, 대국 종료 */
export function sound(kind, enabled = true, offlineCtx = null) {
  if (!enabled) return;
  try {
    const t = setup(offlineCtx) + 0.01;
    switch (kind) {
      case 'warn': case 'blunder': blow(ctx.destination, t, .18, .5 * VOLUME); break;   // 짧게 한 번, 절반 크기
      case 'win': [262, 330, 392, 523].forEach((f, i) => mallet(t + i * 0.11, f, 0.18)); break;
      case 'end': mallet(t, 294); mallet(t + 0.2, 220, 0.22, 0.6); break;
    }
  } catch { /* 오디오 미지원 */ }
}
