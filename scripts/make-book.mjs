// 초반 수순표 만들기: Lichess 실제 대국(CC0, https://database.lichess.org)에서 레이팅대별로 사람들이 실제로 둔 수를 센다
// 사용법: node scripts/make-book.mjs lichess_db_standard_rated_2013-01.pgn.zst
import { readFileSync, writeFileSync } from 'node:fs';
import { zstdDecompressSync } from 'node:zlib';
import { Chess } from 'chess.js';

const PLIES = 14, MIN = 12;                          // 14수(양쪽 합계)까지, 12번 넘게 나온 판만
const band = (e) => (e < 1400 ? 0 : e < 1800 ? 1 : 2);
// 조각마다 12바이트 머리(표지 4, 길이 4, 압축된 크기 4)가 붙은 pzstd 형식
const raw = readFileSync(process.argv[2]), parts = [];
for (let p = 0; p < raw.length;) {
  const size = raw.readUInt32LE(p + 8);
  parts.push(zstdDecompressSync(raw.subarray(p + 12, p + 12 + size)));
  p += 12 + size;
}
const text = Buffer.concat(parts).toString('latin1');
const root = { n: {}, c: {} };                       // n: 다음 수, c: 레이팅대별 횟수
let we = 0, be = 0, games = 0;
for (const line of text.split('\n')) {
  if (line.startsWith('[WhiteElo')) we = parseInt(line.slice(11)) || 0;
  else if (line.startsWith('[BlackElo')) be = parseInt(line.slice(11)) || 0;
  else if (line.startsWith('1. ')) {
    games++;
    const sans = line.replace(/\{[^}]*\}/g, '').split(/\s+/).filter((t) => /^[a-hKQRBNO]/.test(t)).slice(0, PLIES);
    let at = root;
    sans.forEach((mark, i) => {
      const san = mark.replace(/[?!]+$/, '');
      at = at.n[san] ??= { n: {}, c: [0, 0, 0] };
      const e = i % 2 ? be : we;
      if (e) at.c[band(e)]++;
    });
  }
}
const book = new Map();
const walk = (node, chess) => {
  const key = chess.fen().split(' ').slice(0, 2).join(' ');
  for (const [san, next] of Object.entries(node.n)) {
    const sum = next.c[0] + next.c[1] + next.c[2];
    if (sum < 2) continue;
    const m = chess.move(san), uci = m.from + m.to + (m.promotion || '');
    const row = book.get(key) ?? book.set(key, {}).get(key);
    row[uci] = (row[uci] ?? [0, 0, 0]).map((v, i) => v + next.c[i]);
    walk(next, chess);
    chess.undo();
  }
};
walk(root, new Chess());
const out = {};
for (const [key, row] of book) {
  const moves = Object.entries(row).filter(([, c]) => c[0] + c[1] + c[2] >= 3);
  if (moves.reduce((s, [, c]) => s + c[0] + c[1] + c[2], 0) < MIN) continue;
  out[key] = moves.map(([u, c]) => `${u} ${c.join(' ')}`).join(',');
}
writeFileSync('public/human/book.json', JSON.stringify(out));
console.log({ games, positions: Object.keys(out).length, kb: Math.round(JSON.stringify(out).length / 1024), start: out['rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w'] });
