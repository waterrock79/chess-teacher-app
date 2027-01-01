// 수 평가(분류)와 "왜 나쁜 수인지" 한국어 설명을 만드는 규칙 기반 코치
import { Chess } from 'chess.js';

export const VALUE = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
export const PIECE_KO = { p: '폰', n: '나이트', b: '비숍', r: '룩', q: '퀸', k: '킹' };

export const CLASSES = {
  book:       { ko: '이론수',   icon: '📖', color: '#a67c52' },
  best:       { ko: '최선',     icon: '★', color: '#58a700' },
  excellent:  { ko: '훌륭함',   icon: '👍', color: '#1583bd' },
  good:       { ko: '좋음',     icon: '✓', color: '#6b9560' },
  inaccuracy: { ko: '부정확',   icon: '?!', color: '#b98500' },
  mistake:    { ko: '실수',     icon: '?', color: '#d9820b' },
  blunder:    { ko: '블런더',   icon: '??', color: '#d93a2b' },
};

// 피드백 기준(설정) → 멈춰서 알려줄 최소 등급
export const THRESHOLDS = {
  off: null,
  blunder: ['blunder'],
  mistake: ['mistake', 'blunder'],
  inaccuracy: ['inaccuracy', 'mistake', 'blunder'],
};

/** 엔진 라인(두는 쪽 관점)을 지정 색 관점 점수로 */
export function povScore(line, sideToMove, pov) {
  if (!line) return { cp: 0 };
  const sign = sideToMove === pov ? 1 : -1;
  return line.mate != null ? { mate: line.mate * sign } : { cp: line.cp * sign };
}

export function scoreToCp(s) {
  if (s.mate != null) return s.mate > 0 ? 10000 - s.mate * 10 : -10000 - s.mate * 10;
  return s.cp;
}

export function winPct(s) {
  if (s.mate != null) return s.mate > 0 ? 100 : 0;
  return 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * s.cp)) - 1);
}

export function fmtScore(s) {
  if (s.mate != null) return (s.mate > 0 ? '+' : '-') + 'M' + Math.abs(s.mate);
  const v = s.cp / 100;
  return (v > 0 ? '+' : '') + v.toFixed(1);
}

function evalWord(s) {
  if (s.mate != null) return s.mate > 0 ? '메이트 가능' : '메이트 위기';
  const w = winPct(s);
  if (w >= 90) return '결정적 우세';
  if (w >= 70) return '유리';
  if (w >= 57) return '약간 유리';
  if (w > 43) return '비슷함';
  if (w > 30) return '약간 불리';
  if (w > 10) return '불리';
  return '결정적 열세';
}

/** 정확도(lichess 공식) */
export function moveAccuracy(drop) {
  return Math.max(0, Math.min(100, 103.1668 * Math.exp(-0.04354 * Math.max(0, drop)) - 3.1669));
}

export function classify({ drop, isBest, isBook }) {
  if (isBook) return 'book';
  if (isBest || drop <= 0.5) return 'best';
  if (drop < 2) return 'excellent';
  if (drop < 5) return 'good';
  if (drop < 10) return 'inaccuracy';
  if (drop < 20) return 'mistake';
  return 'blunder';
}

const uciObj = (u) => ({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] });

/** 수순을 둬보며 SAN/잡힌 기물을 기록 */
export function simulate(fen, ucis, max = 8) {
  const c = new Chess(fen);
  const steps = [];
  for (const u of ucis.slice(0, max)) {
    let mv;
    try { mv = c.move(uciObj(u)); } catch { break; }
    steps.push({ uci: u, san: mv.san, move: mv, fen: c.fen(), captured: mv.captured, color: mv.color });
  }
  return steps;
}

export function materialBalance(fen, color) {
  const c = new Chess(fen);
  let s = 0;
  for (const row of c.board()) for (const p of row) if (p) s += (p.color === color ? 1 : -1) * VALUE[p.type];
  return s;
}

/** 수순 중 교환이 끝난 시점의 물질 균형 (교환 도중에 끊지 않음) */
function settledBalance(startFen, steps, color, window = 6) {
  let n = Math.min(steps.length, window);
  while (n < steps.length && steps[n - 1]?.captured && steps[n]?.captured) n++;
  const fen = n > 0 ? steps[n - 1].fen : startFen;
  return materialBalance(fen, color);
}

export function pvToSan(fen, ucis, max = 6) {
  const c = new Chess(fen);
  let num = Number(fen.split(' ')[5]);
  let out = '';
  let first = true;
  for (const u of ucis.slice(0, max)) {
    let mv;
    const turn = c.turn();
    try { mv = c.move(uciObj(u)); } catch { break; }
    if (turn === 'w') out += `${num}. ${mv.san} `;
    else out += first ? `${num}... ${mv.san} ` : `${mv.san} `;
    if (turn === 'b') num++;
    first = false;
  }
  return out.trim();
}

/** 받침에 맞는 조사 붙이기. 기보(Nf3, e4 등)는 읽는 소리(삼, 사…) 기준 */
export function josa(word, a, b) {
  const w = String(word).replace(/[^0-9A-Za-z가-힣]+$/, '');
  const ch = w[w.length - 1] || '';
  const code = ch.charCodeAt(0);
  let batchim = false, rieul = false;
  if (code >= 0xac00 && code <= 0xd7a3) { const j = (code - 0xac00) % 28; batchim = j !== 0; rieul = j === 8; }
  else if (/\d/.test(ch)) { batchim = '013678'.includes(ch); rieul = '178'.includes(ch); }
  else if (/[a-z]/i.test(ch)) { batchim = 'lmnr'.includes(ch.toLowerCase()); rieul = 'lr'.includes(ch.toLowerCase()); }
  if (a === '으로') return word + (batchim && !rieul ? '으로' : '로');
  return word + (batchim ? a : b);
}

/** 기물 하나가 공격하는 상대 기물들 */
export function forkTargets(fen, square, attackerColor) {
  const c = new Chess(fen);
  const victim = attackerColor === 'w' ? 'b' : 'w';
  const piece = c.get(square);
  if (!piece) return [];
  const targets = [];
  for (const row of c.board()) for (const p of row) {
    if (!p || p.color !== victim) continue;
    if (p.type !== 'k' && VALUE[p.type] < 3) continue;
    if (c.attackers(p.square, attackerColor).includes(square)) {
      // 더 싼 기물로 공격하거나, 보호받지 않거나, 킹(체크)일 때만 위협
      const defended = c.isAttacked(p.square, victim);
      if (p.type === 'k' || !defended || VALUE[p.type] > VALUE[piece.type]) targets.push(p);
    }
  }
  return targets;
}

const sqName = (p) => `${p.square}의 ${PIECE_KO[p.type]}`;

/**
 * 한 수에 대한 코칭 결과.
 * @param fenBefore 두기 전 포지션
 * @param uci 실제로 둔 수
 * @param before 두기 전 포지션의 엔진 결과(두는 쪽 = 나)
 * @param after  둔 후 포지션의 엔진 결과(두는 쪽 = 상대)
 * @param isBook 오프닝 이론수인지
 * @param drawn  이 수로 같은 판이 세 번째 나와 무승부가 됐는지 (판 하나만 봐서는 알 수 없다)
 */
export function review({ fenBefore, uci, before, after, isBook = false, drawn = false }) {
  const me = fenBefore.split(' ')[1];
  const opp = me === 'w' ? 'b' : 'w';
  const best = before.lines[0];
  const bestUci = before.bestmove;
  const sBefore = povScore(best, me, me);
  const chess = new Chess(fenBefore);
  const played = chess.move(uciObj(uci));
  const fenAfter = chess.fen();
  const gameOver = drawn || chess.isGameOver();
  let sAfter;
  if (chess.isCheckmate()) sAfter = { mate: 1 };
  else if (gameOver) sAfter = { cp: 0 };
  else sAfter = povScore(after?.lines[0], opp, me);
  const isBest = uci === bestUci;
  if (isBest && !drawn) sAfter = sBefore.mate != null || sAfter.mate != null ? sAfter : { cp: Math.max(sAfter.cp, sBefore.cp) };
  const drop = Math.max(0, winPct(sBefore) - winPct(sAfter));
  const cls = classify({ drop, isBest, isBook });

  const bestSan = simulate(fenBefore, [bestUci], 1)[0]?.san ?? bestUci;
  const res = {
    cls, drop, sBefore, sAfter, uci, san: played.san, bestUci, bestSan,
    bestLine: pvToSan(fenBefore, best?.pv ?? [bestUci], 6),
    replyUci: after?.lines[0]?.pv?.[0] ?? null,
    reasons: [],
    why: null,       // 까닭의 종류와 관련 수순 ('설명 듣기'에서 쉬운 말로 풀 때 쓴다)
    fenBefore, fenAfter,
  };
  if (!['inaccuracy', 'mistake', 'blunder'].includes(cls)) return res;
  if (drawn) {
    res.reasons = ['같은 판이 세 번째 나와 무승부가 됩니다. 이기고 있을 때는 같은 수를 되풀이하지 말고 다른 수를 찾아야 합니다.',
      `평가: ${fmtScore(sBefore)}(${evalWord(sBefore)}) → 무승부 · 내 기준`];
    res.why = { kind: null, after: [] };
    return res;
  }
  Object.assign(res, explain({ fenBefore, fenAfter, played, me, opp, before, after, sBefore, sAfter, bestUci, bestSan }));
  return res;
}

function explain({ fenBefore, fenAfter, played, me, opp, before, after, sBefore, sAfter, bestUci, bestSan }) {
  const R = [];
  let why = null;
  const because = (kind, data = {}) => { why ??= { kind, ...data }; };
  const afterPv = after?.lines[0]?.pv ?? [];
  const bestPv = before.lines[0]?.pv ?? [bestUci];
  const afterSteps = simulate(fenAfter, afterPv, 10);
  const bestSteps = simulate(fenBefore, bestPv, 10);
  const pieceKo = PIECE_KO[played.piece];

  // 1) 메이트 허용
  if (sAfter.mate != null && sAfter.mate < 0) {
    const n = -sAfter.mate;
    because('mated', { n });
    R.push(`이 수 이후 상대가 ${n}수 만에 체크메이트할 수 있습니다: ${pvToSan(fenAfter, afterPv, n * 2)}.`);
  }
  // 2) 메이트 놓침
  if (sBefore.mate != null && sBefore.mate > 0 && !(sAfter.mate != null && sAfter.mate > 0)) {
    because('missMate', { n: sBefore.mate });
    R.push(`체크메이트 기회를 놓쳤습니다! ${josa(bestSan, '으로', '로')} 시작하면 ${sBefore.mate}수 만에 메이트입니다.`);
  } else if (sBefore.mate != null && sBefore.mate > 0 && sAfter.mate > sBefore.mate) {
    because('missMate', { n: sBefore.mate });
    R.push(`더 빠른 메이트(${sBefore.mate}수)가 있었습니다.`);
  }

  const balNow = materialBalance(fenBefore, me);
  const playedEnd = settledBalance(fenAfter, afterSteps, me);
  const bestEnd = settledBalance(fenBefore, bestSteps, me);
  const lost = balNow - playedEnd;            // 둔 수 이후 실제로 잃는 물질
  const missed = bestEnd - playedEnd;          // 최선수 대비 물질 차이

  // 3) 기물 손해의 원인 찾기
  if (R.length === 0 && lost >= 1) {
    const firstCap = afterSteps.find((s) => s.color === opp && s.captured);
    const reply = afterSteps[0];
    if (firstCap) {
      const capSq = firstCap.move.to;
      const capKo = PIECE_KO[firstCap.captured];
      const byKo = PIECE_KO[firstCap.move.piece];
      const before = new Chess(fenBefore);
      const wasThere = before.get(capSq);
      const fork = reply ? forkTargets(reply.fen, reply.move.to, opp) : [];
      const loss = { cap: firstCap, sq: capSq, lost };
      if (capSq === played.to && firstCap === reply) {
        const ca = new Chess(fenAfter);
        if (!ca.isAttacked(played.to, me)) {
          because('hang', loss);
          R.push(`방금 ${josa(played.to, '으로', '로')} 옮긴 ${josa(pieceKo, '이', '가')} 아무 보호도 받지 못합니다. 상대가 ${josa(firstCap.san, '으로', '로')} 공짜로 잡을 수 있습니다.`);
        } else {
          because('trade', loss);
          const cheap = firstCap.move.piece !== 'k' && VALUE[firstCap.move.piece] < VALUE[firstCap.captured];
          R.push(`${played.to}의 ${josa(pieceKo, '은', '는')} 보호받고 있지만, 상대가 ${cheap ? '더 싼 ' : ''}${josa(byKo, '으로', '로')} 잡으면(${firstCap.san}) ${cheap ? '교환에서 손해를 봅니다' : '서로 주고받는 동안 내가 더 많이 잃습니다'}.`);
        }
      } else if (fork.length >= 2) {
        because('fork', { ...loss, targets: fork });
        R.push(`상대가 ${josa(reply.san, '으로', '로')} ${josa(fork.map(sqName).join(', '), '을', '를')} 동시에 공격하는 포크를 걸 수 있습니다.`);
      } else if (wasThere && wasThere.color === me && before.attackers(capSq, me).includes(played.from) && played.piece !== 'k') {
        because('unguard', loss);
        R.push(`${played.from}의 ${josa(pieceKo, '이', '가')} 자리를 떠나면서 ${capSq}의 ${capKo} 보호가 사라졌습니다. 상대가 ${josa(firstCap.san, '으로', '로')} 잡습니다.`);
      } else if (wasThere && wasThere.color === me && before.isAttacked(capSq, opp) && firstCap === reply) {
        because('ignored', loss);
        R.push(`${capSq}의 ${josa(capKo, '이', '가')} 이미 공격받고 있었는데 대응하지 않았습니다. 상대가 ${josa(firstCap.san, '으로', '로')} 잡을 수 있습니다.`);
      } else if (reply && reply !== firstCap && reply.san.includes('+')) {
        because('check', loss);
        R.push(`상대가 ${reply.san} 체크로 시간을 번 뒤 ${josa(firstCap.san, '으로', '로')} ${capSq}의 ${josa(capKo, '을', '를')} 잡습니다.`);
      } else if (reply && reply !== firstCap) {
        because('later', loss);
        R.push(`상대의 ${reply.san} 이후 ${capSq}의 ${josa(capKo, '을', '를')} 지킬 수 없게 됩니다 (${firstCap.san}).`);
      } else {
        because('capture', loss);
        R.push(`상대가 ${josa(firstCap.san, '으로', '로')} ${capSq}의 ${josa(capKo, '을', '를')} 잡아 이득을 봅니다.`);
      }
      R.push(`이 수순대로라면 약 ${lost}점(폰=1 기준)의 기물 손해입니다.`);
    }
  }

  // 4) 기물을 딸 기회를 놓침
  if (R.length === 0 && missed >= 2) {
    const bestFirst = bestSteps[0];
    if (bestFirst?.captured) {
      const ca = new Chess(fenBefore);
      const free = !ca.isAttacked(bestFirst.move.to, opp);
      because('missCapture', { piece: bestFirst.captured, free });
      R.push(`${josa(bestSan, '으로', '로')} ${bestFirst.move.to}의 ${josa(PIECE_KO[bestFirst.captured], '을', '를')} ${free ? '공짜로 ' : ''}잡을 수 있었습니다.`);
    } else if (bestFirst) {
      const fork = forkTargets(bestFirst.fen, bestFirst.move.to, me);
      if (fork.length >= 2) because('missFork', { targets: fork }); else because('missLine', { points: missed });
      if (fork.length >= 2) R.push(`${josa(bestSan, '으로', '로')} ${josa(fork.map(sqName).join(', '), '을', '를')} 동시에 공격하는 포크가 가능했습니다.`);
      else R.push(`${josa(bestSan, '으로', '로')} 시작하는 수순으로 약 ${missed}점의 기물 이득을 볼 수 있었습니다.`);
    }
  }

  // 5) 포지션(전략)적 이유
  if (R.length === 0) {
    const fullmove = Number(fenBefore.split(' ')[5]);
    const castling = fenBefore.split(' ')[2];
    const canCastle = me === 'w' ? /[KQ]/.test(castling) : /[kq]/.test(castling);
    const bestMv = bestSteps[0]?.move;
    const r0 = afterSteps[0];
    const b0 = new Chess(fenBefore);
    if (r0?.captured && played.piece !== 'k' && b0.get(r0.move.to)?.color === me && b0.attackers(r0.move.to, me).includes(played.from)) {
      because('unguard', { cap: r0, sq: r0.move.to, lost: 0 });
      R.push(`${played.from}의 ${josa(pieceKo, '이', '가')} 자리를 떠나면서 ${r0.move.to}의 ${PIECE_KO[r0.captured]} 보호가 사라졌습니다. 상대가 ${josa(r0.san, '으로', '로')} 잡을 수 있습니다.`);
    } else if (played.piece === 'k' && !played.flags.includes('k') && !played.flags.includes('q') && canCastle && fullmove < 25) {
      because('kingMove');
      R.push('킹을 직접 움직여 캐슬링 권리를 잃었습니다. 킹이 중앙에 남아 공격받기 쉬워집니다.');
    } else if (bestMv && (bestMv.flags.includes('k') || bestMv.flags.includes('q'))) {
      because('castle');
      R.push('지금은 캐슬링으로 킹을 안전한 곳에 두고 룩을 연결하는 것이 더 시급했습니다.');
    } else if (played.piece === 'q' && fullmove <= 8 && bestMv?.piece !== 'q') {
      because('queenOut');
      R.push('오프닝 초반에 퀸을 일찍 꺼내면 상대가 기물을 전개하며 퀸을 쫓아 템포를 얻습니다.');
    } else if (played.piece === 'p' && ['f', 'g', 'h'].includes(played.from[0]) && isCastledShort(fenBefore, me)) {
      because('kingPawn');
      R.push('캐슬링한 킹 앞의 폰을 밀어 킹 주변이 약해졌습니다.');
    } else if (fullmove <= 12 && bestMv && ['n', 'b'].includes(bestMv.piece) && bestMv.from[1] === (me === 'w' ? '1' : '8')) {
      because('develop');
      R.push(`아직 전개되지 않은 기물이 있습니다. ${josa(bestSan, '으로', '로')} 기물을 전개하는 편이 좋았습니다.`);
    } else if (afterSteps[0]) {
      R.push(`이 수는 상대에게 ${josa(afterSteps[0].san, '이라는', '라는')} 강한 대응을 허용해 주도권을 내줍니다.`);
    }
  }

  R.push(`평가: ${fmtScore(sBefore)}(${evalWord(sBefore)}) → ${fmtScore(sAfter)}(${evalWord(sAfter)}) · 내 기준`);
  return { reasons: R, why: { kind: null, ...why, after: afterSteps } };
}

function isCastledShort(fen, me) {
  const c = new Chess(fen);
  const sq = me === 'w' ? ['g1', 'h1'] : ['g8', 'h8'];
  return sq.some((s) => { const p = c.get(s); return p && p.type === 'k' && p.color === me; });
}
