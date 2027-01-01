// 빌드 전 준비: 오프닝 데이터 생성 (코치 엔진은 engine-src/build.sh 로 미리 만들어 public/coach 에 둔다)
import { createRequire } from 'node:module';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const pub = join(root, 'public');
mkdirSync(pub, { recursive: true });

// 1) 오프닝: "FEN 앞 4필드" -> "ECO 이름"
const { eco } = require('chess-openings/dist/chess/openings/eco.js');
const out = {};
for (const [epd, v] of Object.entries(eco)) out[epd.split(' ').slice(0, 4).join(' ')] = `${v.eco}|${v.name}`;
writeFileSync(join(pub, 'openings.json'), JSON.stringify(out));

// 2) 아이콘은 scripts/make-icons.py 로 미리 만들어 public/icons 에 둔다
console.log('prepare: openings(' + Object.keys(out).length + ') OK');
