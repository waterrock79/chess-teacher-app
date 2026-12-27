// 사람처럼 두는 상대 (Maia-3). 정한 레이팅의 사람이 그 자리에서 둘 확률대로 수를 고른다
import { Chess } from 'chess.js';

const PIECES = 'PNBRQKpnbrqk';
const file = (s) => s.charCodeAt(0) - 97;
const flip = (s) => s[0] + (9 - Number(s[1]));
const sq = (s) => (Number(s[1]) - 1) * 8 + file(s);

/** 판을 (64칸, 기물 12종) 표로. 흑 차례면 위아래와 색을 뒤집어 늘 '두는 쪽' 눈으로 본다 */
export function encode(fen) {
  const [place, turn] = fen.split(' ');
  const t = new Float32Array(64 * 12);
  place.split('/').forEach((row, i) => {
    let f = 0;
    for (const ch of row) {
      if (ch >= '1' && ch <= '8') { f += Number(ch); continue; }
      const p = PIECES.indexOf(ch);
      if (turn === 'w') t[((7 - i) * 8 + f) * 12 + p] = 1;
      else t[(i * 8 + f) * 12 + (p + 6) % 12] = 1;
      f++;
    }
  });
  return t;
}

/** 신경망이 쓰는 수 번호 */
export function moveIndex(m, turn) {
  const a = turn === 'w' ? m.from : flip(m.from), b = turn === 'w' ? m.to : flip(m.to);
  return m.promotion ? 4096 + (file(a) * 8 + file(b)) * 4 + 'qrbn'.indexOf(m.promotion) : sq(a) * 64 + sq(b);
}

/** 둘 수 있는 수마다 사람이 둘 확률 (높은 순) */
export function policy(fen, logits) {
  const c = new Chess(fen), turn = c.turn();
  const ms = c.moves({ verbose: true }).map((m) => ({ uci: m.from + m.to + (m.promotion || ''), l: logits[moveIndex(m, turn)] }));
  const top = Math.max(...ms.map((m) => m.l));
  let sum = 0;
  for (const m of ms) sum += (m.p = Math.exp(m.l - top));
  for (const m of ms) m.p /= sum;
  return ms.sort((x, y) => y.p - x.p);
}

/** 확률대로 하나를 고른다. 2%도 안 되는 엉뚱한 수는 뺀다 */
export function pick(ms, rnd = Math.random()) {
  const pool = ms.filter((m, i) => !i || m.p >= 0.02);
  let r = rnd * pool.reduce((s, m) => s + m.p, 0);
  for (const m of pool) if ((r -= m.p) <= 0) return m.uci;
  return pool[0].uci;
}

export class Maia {
  constructor() {
    this.jobs = new Map(); this.next = 0;
    this.worker = new Worker(new URL('maia/worker.js', document.baseURI).href);
    this.ready = new Promise((ok, no) => {
      this.worker.onmessage = ({ data }) => {
        if (data.type === 'ready') return ok();
        if (data.type === 'failed') return no(new Error(data.message));
        const j = this.jobs.get(data.id); this.jobs.delete(data.id);
        if (data.error) j.no(new Error(data.error)); else j.ok(data.logits);
      };
      this.worker.onerror = (e) => {
        const err = new Error(e.message || 'maia worker'); no(err);
        for (const j of this.jobs.values()) j.no(err);
        this.jobs.clear();
      };
    });
    this.ready.catch(() => {});
  }

  async move(fen, elo) {
    await this.ready;
    const id = this.next++;
    const logits = await new Promise((ok, no) => { this.jobs.set(id, { ok, no }); this.worker.postMessage({ id, tokens: encode(fen), elo, oppo: elo }); });
    return pick(policy(fen, logits));
  }
}
