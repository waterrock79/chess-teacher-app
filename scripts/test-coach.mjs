// 코치 설명 검증: node scripts/test-coach.mjs
import { readFileSync } from 'node:fs';
import '../public/coach/core.js';
import { review } from '../src/coach.js';
import { easyStory } from '../src/story.js';

const listeners = new Set();
const send = await createAkimbo(readFileSync(new URL('../public/coach/akimbo.wasm', import.meta.url)), (line) => { for (const f of [...listeners]) f(line); });
const wait = (pred) => new Promise((r) => { const f = (l) => { if (pred(l)) { listeners.delete(f); r(l); } }; listeners.add(f); });

async function analyze(fen, depth = 14) {
  const lines = [];
  const f = (line) => {
    if (line.startsWith('info') && line.includes(' pv ') && !/bound/.test(line)) {
      const t = line.split(' ');
      const i = t.indexOf('score');
      lines[0] = { depth: +t[t.indexOf('depth') + 1], pv: t.slice(t.indexOf('pv') + 1), ...(t[i + 1] === 'mate' ? { mate: +t[i + 2] } : { cp: +t[i + 2] }) };
    }
  };
  listeners.add(f);
  const done = wait((l) => l.startsWith('bestmove'));
  send(`position fen ${fen}`); send(`go depth ${depth}`);
  const b = await done; listeners.delete(f);
  return { bestmove: b.split(' ')[1], lines };
}

const ok = wait((l) => l === 'uciok'); send('uci'); await ok;
import { Chess } from 'chess.js';
const cases = [
  ['보호 없는 기물', 'rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2', 'f1a6'],
  ['공격받는 기물 방치', 'rnbqkbnr/pppp1ppp/8/8/4p3/2N2N2/PPPPPPPP/R1BQKB1R w KQkq - 0 3', 'h2h3'],
  ['포크 허용(흑)', 'r3kbnr/ppp2ppp/2n5/1N1qp3/8/8/PPPP1PPP/R1BQKBNR b KQkq - 0 1', 'h7h6'],
  ['메이트 허용(바보 메이트)', 'rnbqkbnr/pppp1ppp/8/4p3/8/5P2/PPPPP1PP/RNBQKBNR w KQkq - 0 2', 'g2g4'],
  ['퀸 잡을 기회 놓침', 'rnb1kbnr/pppp1ppp/8/4p1q1/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 2 3', 'b1c3'],
  ['킹 이동(캐슬링 권리)', 'r1bqkbnr/pppp1ppp/2n5/4p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 4 4', 'e1e2'],
  ['보호 해제', 'rnbqkb1r/pppp1ppp/5n2/4p3/3PP3/2N5/PPP2PPP/R1BQKBNR w KQkq - 1 3', 'c3b5'],
  ['교환 손해', 'rnbqkb1r/ppp1pppp/5n2/3p4/8/2N2N2/PPPPPPPP/R1BQKB1R w KQkq - 0 3', 'c3d5'],
  ['비싼 기물에 잡히는 손해', 'rnb1k1nr/ppp2ppp/4p3/3q4/1b1P4/2N5/PPP2PPP/R1BQKBNR w KQkq - 0 5', 'f1b5'],
  ['퀸 교환 손해', 'rnbqkb1r/pppp1ppp/5n2/4p3/4P3/5Q2/PPPP1PPP/RNB1KBNR w KQkq - 0 3', 'f3f6'],
  ['메이트 놓침', 'r1bqkb1r/pppp1ppp/2n2n2/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 4 4', 'h5e2'],
  ['초반 퀸', 'rnbqkbnr/ppp1pppp/8/3p4/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2', 'd1g4'],
  ['킹 앞 폰', 'r1bq1rk1/ppp2ppp/2np1n2/2b1p1B1/2B1P3/2NP1N2/PPP2PPP/R2Q1RK1 w - - 0 8', 'g2g4'],
  ['체크 뒤 손해', '4k3/8/8/8/7q/8/R5PP/6K1 w - - 0 1', 'a2a4'],
  ['느린 메이트', '6k1/5ppp/8/8/8/8/5PPP/R3R1K1 b - - 0 1', 'h7h6'],
];
for (const [name, fen, uci] of cases) {
  const before = await analyze(fen);
  const c = new Chess(fen); c.move({ from: uci.slice(0, 2), to: uci.slice(2, 4) });
  const after = c.isGameOver() ? null : await analyze(c.fen());
  const r = review({ fenBefore: fen, uci, before, after });
  console.log(`\n■ ${name}: ${r.san} → ${r.cls} (승률 -${r.drop.toFixed(1)}%), 최선 ${r.bestSan}`);
  for (const t of r.reasons) console.log('   - ' + t);
  if (r.reasons.length) for (const s of easyStory(r)) console.log('   🔊 ' + s.text);
}
process.exit(0);
