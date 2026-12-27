// 빌드 전 준비: Stockfish 엔진 파일 복사, 오프닝 데이터 생성
import { createRequire } from 'node:module';
import { copyFileSync, mkdirSync, writeFileSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const pub = join(root, 'public');
mkdirSync(join(pub, 'engine'), { recursive: true });

// 1) Stockfish (lite, single-threaded: 특수 헤더 없이 어디서나 동작)
const sfBin = join(root, 'node_modules', 'stockfish', 'bin');
copyFileSync(join(sfBin, 'stockfish-19-lite-single.js'), join(pub, 'engine', 'stockfish-19-lite-single.js'));
copyFileSync(join(sfBin, 'stockfish-19-lite-single.wasm'), join(pub, 'engine', 'stockfish-19-lite-single.wasm'));

// 2) 오프닝: "FEN 앞 4필드" -> "ECO 이름"
const { eco } = require('chess-openings/dist/chess/openings/eco.js');
const out = {};
for (const [epd, v] of Object.entries(eco)) out[epd.split(' ').slice(0, 4).join(' ')] = `${v.eco}|${v.name}`;
writeFileSync(join(pub, 'openings.json'), JSON.stringify(out));

// 3) 아이콘은 scripts/make-icons.py 로 미리 만들어 public/icons 에 둔다
console.log('prepare: engine, openings(' + Object.keys(out).length + ') OK', existsSync(join(pub, 'engine')) ? '' : '');
