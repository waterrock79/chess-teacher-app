// 사람처럼 두는 상대 (Maia-2, CSSLab, MIT). 정한 레이팅의 사람이 그 자리에서 둘 확률대로 수를 고른다.
// 입력 만들기와 수 번호는 maia2-onnx(Antoine Tamano, MIT)를 따랐다. 라이선스 원문: public/human/LICENSE.txt
import { Chess } from 'chess.js';
import { MOVES } from './human-moves.js';

const INDEX = new Map(MOVES.map((m, i) => [m, i]));
const flip = (uci) => uci.replace(/[1-8]/g, (r) => 9 - r);

/** 판을 18장의 8x8 표로. 흑 차례면 위아래와 색을 뒤집어 늘 '두는 쪽'이 백인 것처럼 본다 */
export function encode(fen) {
  const [place, turn, castle, ep] = fen.split(' ');
  const black = turn === 'b', t = new Float32Array(18 * 64);
  place.split('/').forEach((row, i) => {
    let f = 0;
    for (const ch of row) {
      if (ch >= '1' && ch <= '8') { f += Number(ch); continue; }
      const mine = (ch < 'a') !== black;   // 대문자가 백
      const rank = black ? i : 7 - i;
      t[('pnbrqk'.indexOf(ch.toLowerCase()) + (mine ? 0 : 6)) * 64 + rank * 8 + f] = 1;
      f++;
    }
  });
  t.fill(1, 12 * 64, 13 * 64);
  [...(black ? 'kqKQ' : 'KQkq')].forEach((c, i) => { if (castle.includes(c)) t.fill(1, (13 + i) * 64, (14 + i) * 64); });
  if (ep !== '-') t[17 * 64 + (black ? 8 - ep[1] : ep[1] - 1) * 8 + ep.charCodeAt(0) - 97] = 1;
  return t;
}

/** 신경망이 아는 실력 단계: 1100 미만 0, 100점마다 하나씩, 2000 이상 10 */
export const level = (elo) => Math.min(10, Math.max(0, Math.floor(elo / 100) - 10));

/** 둘 수 있는 수마다 사람이 둘 확률 (높은 순). heat가 클수록 덜 신중하게 고른다 */
export function policy(fen, logits, heat = 1) {
  const c = new Chess(fen), black = c.turn() === 'b';
  const ms = c.moves({ verbose: true }).map((m) => {
    const uci = m.from + m.to + (m.promotion || '');
    return { uci, l: logits[INDEX.get(black ? flip(uci) : uci)] / heat };
  });
  const top = Math.max(...ms.map((m) => m.l));
  let sum = 0;
  for (const m of ms) sum += (m.p = Math.exp(m.l - top));
  for (const m of ms) m.p /= sum;
  return ms.sort((x, y) => y.p - x.p);
}

/** 확률대로 하나를 고른다. floor보다 드문 엉뚱한 수는 뺀다 */
export function pick(ms, floor = 0.02, rnd = Math.random()) {
  const pool = ms.filter((m, i) => !i || m.p >= floor);
  let r = rnd * pool.reduce((s, m) => s + m.p, 0);
  for (const m of pool) if ((r -= m.p) <= 0) return m.uci;
  return pool[0].uci;
}

export class Human {
  constructor() {
    this.jobs = new Map(); this.next = 0;
    this.worker = new Worker(new URL('human/worker.js', document.baseURI).href);
    this.ready = new Promise((ok, no) => {
      this.worker.onmessage = ({ data }) => {
        if (data.type === 'ready') return ok();
        if (data.type === 'failed') return no(new Error(data.message));
        const j = this.jobs.get(data.id); this.jobs.delete(data.id);
        if (data.error) j.no(new Error(data.error)); else j.ok(data.logits);
      };
      this.worker.onerror = (e) => {
        const err = new Error(e.message || 'human worker'); no(err);
        for (const j of this.jobs.values()) j.no(err);
        this.jobs.clear();
      };
    });
    this.ready.catch(() => {});
    this.book = fetch('human/book.json').then((r) => r.json()).catch(() => ({}));
  }

  async logits(fen, elo) {
    await this.ready;
    const id = this.next++;
    return new Promise((ok, no) => { this.jobs.set(id, { ok, no }); this.worker.postMessage({ id, boards: encode(fen), level: level(elo) }); });
  }
}

// ───── 실력 맞추기 ─────
// 신경망은 1100 미만과 2000 이상을 한 단계씩으로만 안다. 예전 상대(Maia-3)와 단계마다 60~100판씩 두게 해서 맞춘 값이다.
// heat: 1보다 크면 덜 신중하게, 작으면 더 신중하게 고른다. floor: 이보다 드문 수는 두지 않는다
// strict: 사람이 둘 만한 수들 가운데 엔진이 보기에 나쁜 수를 덜 고르는 정도
export const STEPS = [
  // elo, heat, floor, strict
  [600, 1.42, 0.010, 0],
  [750, 1.15, 0.016, 0],
  [900, 1, 0.02, 0],
  [1300, 1, 0.02, 0],
  [1500, 0.85, 0.02, 0],
  [1700, 0.8, 0.02, 0],
  [1900, 0.6, 0.02, 0],
  [2000, 0.6, 0.02, 0.015],
  [2300, 0.7, 0.02, 0.1],
  [2600, 0.7, 0.02, 0.12],
];
export function skill(elo) {
  const e = Math.min(2600, Math.max(600, elo)), i = Math.max(1, STEPS.findIndex((r) => r[0] >= e)), a = STEPS[i - 1], b = STEPS[i];
  const t = (e - a[0]) / (b[0] - a[0]), at = (k) => a[k] + (b[k] - a[k]) * t;
  return { heat: at(1), floor: at(2), strict: at(3) };
}
const win = (l) => (l.mate != null ? (l.mate > 0 ? 1 : 0) : 1 / (1 + Math.exp(-0.00368 * l.cp)));
export function reweigh(ms, lines, s) {
  const w = new Map(lines.filter((l) => l.pv?.length).map((l) => [l.pv[0], win(l)]));
  const best = Math.max(...w.values());
  const kept = ms.filter((m) => w.has(m.uci)).map((m) => ({ uci: m.uci, p: m.p * Math.exp(-(best - w.get(m.uci)) * 60 * s) }));
  return kept.length ? kept.sort((a, b) => b.p - a.p) : ms;
}

/** 초반 수순표: 그 레이팅대 사람들이 실제로 둔 비율. 신경망은 첫 10수를 배우지 않아 초반이 어색하다 (scripts/make-book.mjs) */
export function bookMoves(book, fen, elo) {
  const row = book[fen.split(' ').slice(0, 2).join(' ')];
  if (!row) return null;
  const legal = new Set(new Chess(fen).moves({ verbose: true }).map((m) => m.from + m.to + (m.promotion || '')));
  const all = row.split(',').map((s) => s.split(' ')).filter(([u]) => legal.has(u)).map(([uci, ...c]) => ({ uci, c: c.map(Number) }));
  const band = elo < 1400 ? 0 : elo < 1800 ? 1 : 2;
  const count = (f) => { const ms = all.map((m) => ({ uci: m.uci, p: f(m.c) })), n = ms.reduce((s, m) => s + m.p, 0); return { n, ms }; };
  let { n, ms } = count((c) => c[band]);
  if (n < 10) ({ n, ms } = count((c) => c[0] + c[1] + c[2]));   // 그 레이팅대 자료가 적으면 모두 합친다
  if (n < 10) return null;
  return ms.map((m) => ({ uci: m.uci, p: m.p / n })).sort((a, b) => b.p - a.p);
}

/** 상대가 둘 수 (uci) */
export async function humanMove(human, engine, fen, elo) {
  const { heat, floor, strict: s } = skill(elo);
  const known = bookMoves(await human.book, fen, elo);
  if (known) return pick(known, elo < 1400 ? 0.01 : elo <= 2000 ? 0.03 : 0.08);
  const ms = policy(fen, await human.logits(fen, elo), heat);
  if (!s || ms.length < 2) return pick(ms, floor);
  const only = ms.filter((m, i) => i < 3 || m.p >= 0.02).slice(0, 8).map((m) => m.uci);
  const r = await engine.analyze(fen, { depth: 10, multipv: only.length, only }).catch(() => null);
  if (!r) return pick(ms, floor);   // 엔진이 멈췄으면 사람이 둘 확률로만 고른다
  return pick(reweigh(ms, r.lines, s), floor);
}
