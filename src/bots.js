// ELO 등급별 상대
import { Chess } from 'chess.js';

// 사람처럼 두는 상대 (Maia-3, src/maia.js)
export const HUMAN_RANGE = [600, 2600];
export const HUMANS = [
  { elo: 600,  name: '첫걸음',     desc: '이제 막 두기 시작한 사람. 공짜 기물을 자주 놓칩니다.' },
  { elo: 900,  name: '취미 시작',  desc: '기본 전개는 하지만 상대의 위협을 자주 놓칩니다.' },
  { elo: 1200, name: '동네 친구',  desc: '간단한 전술을 노리고, 가끔 크게 실수합니다.' },
  { elo: 1500, name: '동호회원',   desc: '익숙한 오프닝대로 기물을 전개합니다.' },
  { elo: 1800, name: '동호회 강자', desc: '계획을 세워 두고 전술에 밝습니다.' },
  { elo: 2000, name: '대회 참가자', desc: '실수가 적고 약점을 파고듭니다.' },
  { elo: 2300, name: '실력자',     desc: '오프닝부터 엔드게임까지 고르게 강합니다.' },
  { elo: 2600, name: '사람 최강',  desc: '온라인 최상위권 사람처럼 둡니다.' },
];
export function opponent(elo) {
  const best = HUMANS.reduce((a, b) => (Math.abs(b.elo - elo) < Math.abs(a.elo - elo) ? b : a));
  return best.elo === elo ? best : { elo, name: `사람 ${elo}`, desc: `실력은 ${best.name}(${best.elo}) 정도입니다.` };
}

// 1320 미만은 Stockfish 자체 제한이 없으므로, 다중 후보 중 확률적으로 약한 수를 고른다
const LOW = [
  // elo, 깊이, 최선수 확률, 무작위수 확률, 허용 손실(cp)
  [400, 1, 0.30, 0.20, Infinity],
  [600, 2, 0.40, 0.10, 700],
  [800, 3, 0.50, 0.05, 450],
  [1000, 4, 0.60, 0.025, 300],
  [1200, 6, 0.70, 0.01, 200],
  [1320, 8, 0.80, 0.0, 120],
];

function lerpLow(elo) {
  for (let i = 0; i < LOW.length - 1; i++) {
    const a = LOW[i], b = LOW[i + 1];
    if (elo <= b[0]) {
      const t = Math.max(0, (elo - a[0]) / (b[0] - a[0]));
      return { depth: Math.round(a[1] + (b[1] - a[1]) * t), pBest: a[2] + (b[2] - a[2]) * t, pRandom: a[3] + (b[3] - a[3]) * t, maxLoss: t < 0.5 ? a[4] : b[4] };
    }
  }
  return { depth: 8, pBest: 0.8, pRandom: 0, maxLoss: 120 };
}

const toCp = (l) => (l.mate != null ? (l.mate > 0 ? 10000 - l.mate : -10000 - l.mate) : l.cp);

/** 엔진이 둘 수(uci). 예전에 엔진과 두던 대국을 이어 둘 때와 Maia를 불러오지 못했을 때만 쓴다 */
export async function botMove(engine, fen, elo) {
  await engine.ready;
  const { min, max } = engine.eloRange;
  if (elo >= min) {
    const unlimited = elo >= Math.min(3000, max);
    await engine.setOptions({ UCI_LimitStrength: unlimited ? 'false' : 'true', ...(unlimited ? {} : { UCI_Elo: Math.min(elo, max) }) });
    const movetime = unlimited ? 1500 : 300 + Math.round((elo - min) / 3);
    const r = await engine.analyze(fen, { movetime, depth: null, multipv: 1 });
    return r.bestmove;
  }
  await engine.setOptions({ UCI_LimitStrength: 'false' });
  const cfg = lerpLow(elo);
  const legal = new Chess(fen).moves({ verbose: true });
  if (Math.random() < cfg.pRandom) {
    const m = legal[Math.floor(Math.random() * legal.length)];
    return m.from + m.to + (m.promotion || '');
  }
  const r = await engine.analyze(fen, { depth: cfg.depth, multipv: Math.min(5, legal.length) });
  const lines = r.lines.filter((l) => l.pv?.length);
  if (!lines.length) return r.bestmove;
  if (Math.random() < cfg.pBest) return lines[0].pv[0];
  const top = toCp(lines[0]);
  const cands = lines.slice(1).filter((l) => top - toCp(l) <= cfg.maxLoss);
  if (!cands.length) return lines[0].pv[0];
  return cands[Math.floor(Math.random() * cands.length)].pv[0];
}
