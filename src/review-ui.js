// 게임 리뷰 화면: 코칭 설명 > 체스판 > 그래프와 쉬운 설명 > 이동 버튼 (하단 탭은 앱 공용)
import { Chess } from 'chess.js';
import { art } from './pieces3d.js';
import { CLASSES, PIECE_KO, josa, fmtScore, winPct, forkTargets } from './coach.js';
import { moveSound, stopMoveSound, mateSound, stopMateSound } from './sound.js';
import { mateHtml, matePose } from './mate.js';
import { easyStory } from './story.js';
import { speak, stopSpeak, wakeSpeak } from './speak.js';

const $ = (s) => document.querySelector(s);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
// 흰 바탕에서 읽히는 색
const COLOR = { book: '#a67c52', best: '#58a700', excellent: '#1583bd', good: '#6b9560', inaccuracy: '#b98500', mistake: '#d9820b', blunder: '#d93a2b' };
const ICON = { book: '≡', best: '★', excellent: '!', good: '✓', inaccuracy: '?!', mistake: '?', blunder: '??' };
const TEXT = { book: '이론에 나오는 수예요.', best: '최선의 수예요!', excellent: '최선과 거의 차이가 없는 훌륭한 수예요.', good: '무난하고 괜찮은 수예요.' };
export const BAD = ['inaccuracy', 'mistake', 'blunder'];
const badge = (k) => `<span class="rv-badge" style="background:${COLOR[k]}">${ICON[k]}</span>`;
const DURATION = 480, LAND = 0.82;   // 전체 시간(ms), 기물이 판에 닿는 시점
const still = () => matchMedia('(prefers-reduced-motion:reduce)').matches;

let S, settings, builtFor = null, raf = 0;
const V = { best: false, rep: false, hint: false, tell: null };   // tell: 쉬운 설명 { scenes, i, on(읽는 중) }
export function initReview(state, opts) { S = state; settings = opts; }
const reset = () => { V.best = V.rep = V.hint = false; endReviewTell(); };

// ── 데이터 ──
const game = () => S.game;
const ply = () => S.viewPly ?? game().moves.length;
const rvAt = (n) => (n > 0 ? S.rev.moves[n - 1] : null);
const atEnd = () => ply() === game().moves.length;
const isMine = (n) => game().moves[n - 1].color === game().userColor;
const hasBest = (n) => { const r = rvAt(n); return !!r && !['best', 'book'].includes(r.cls) && !!r.bestUci && r.bestUci !== game().moves[n - 1].uci; };
/** 쉬운 설명은 내가 실수한 수에만 있다 */
const hasTell = (n) => n > 0 && isMine(n) && BAD.includes(rvAt(n).cls);
const obj = (u) => ({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] });
const run = (fen, uci) => { const c = new Chess(fen); const mv = c.move(obj(uci)); return { mv, fen: c.fen(), chess: c }; };

/** 상대 대응: 내 수면 엔진의 최선 응수, 최선수 보기면 최선 수순의 두 번째 수 */
function reply(n) {
  if (V.best) {
    const pv = S.rev.results[n - 1]?.lines[0]?.pv;
    return pv?.[0] === rvAt(n).bestUci ? pv[1] ?? null : null;
  }
  return rvAt(n).replyUci;
}

/** 지금 보여줄 장면: 수를 두기 전 포지션과 그 수 */
function scene() {
  const n = ply();
  if (!n) return { fen: game().startFen };
  if (V.tell) { const { fen, last, shapes } = V.tell.scenes[V.tell.i]; return { fen, last, shapes }; }
  const m = game().moves[n - 1], r = rvAt(n);
  if (V.hint) return { fen: m.fenBefore, ring: r.bestUci.slice(0, 2) };
  const u = V.best ? r.bestUci : m.uci;
  if (V.rep) return { fen: run(m.fenBefore, u).fen, uci: reply(n), rep: true };
  const sc = { fen: m.fenBefore, uci: u, cls: V.best ? 'best' : r.cls, arrow: !V.best && hasBest(n) ? r.bestUci : null };
  if (atEnd() && !V.best) { const c = new Chess(m.fen); if (c.isCheckmate()) sc.mate = matePose(c, !flipped()); }
  return sc;
}

/** 수가 하는 일을 사실대로 한 문장씩 */
function describe(fen, uci) {
  const { mv, fen: after, chess } = run(fen, uci);
  const ko = PIECE_KO[mv.piece];
  let s;
  if (/[kq]/.test(mv.flags)) s = '캐슬링으로 킹을 옮기고 룩을 중앙 쪽으로 꺼내요.';
  else if (mv.captured) s = `${josa(ko, '으로', '로')} ${mv.to}의 ${josa(PIECE_KO[mv.captured], '을', '를')} 잡아요.`;
  else s = `${mv.from}의 ${josa(ko, '을', '를')} ${josa(mv.to, '으로', '로')} 옮겨요.`;
  if (mv.promotion) s += ` 폰이 ${josa(PIECE_KO[mv.promotion], '으로', '로')} 승격해요.`;
  if (chess.isCheckmate()) return s + ' 체크메이트예요.';
  if (new Chess(fen).inCheck()) s += ' 체크에서 벗어나요.';
  if (chess.inCheck()) s += ' 체크를 걸어요.';
  const hit = forkTargets(after, mv.to, mv.color).filter((p) => p.type !== 'k');
  if (hit.length) s += ` ${josa(hit.map((p) => `${p.square}의 ${PIECE_KO[p.type]}`).join(', '), '을', '를')} 위협해요.`;
  return s;
}
// 설명은 "둔 사람" 기준으로 만들어지므로 상대 수에서는 주어를 바꿔 준다
const forOpponent = (t) => t.replaceAll('상대가', '내가').replaceAll('상대의', '나의').replaceAll('상대에게', '나에게').replace('내 기준', '상대 기준');

// ── 체스판 ──
const flipped = () => (game().userColor === 'b') !== S.flipped;
const xy = (s) => { const x = s.charCodeAt(0) - 97, y = 8 - s[1]; return flipped() ? [7 - x, 7 - y] : [x, y]; };
const at = ([x, y]) => `left:${x * 12.5}%;top:${y * 12.5}%`;

const SHAPE = { red: '#d93a2b', green: '#58a700', blue: '#1583bd' };
function arrows(list) {
  return `<svg class="rv-arrow" viewBox="0 0 8 8">${list.map(({ orig, dest, brush }) => {
    const [a, g] = xy(orig), [d, e] = xy(dest), c = SHAPE[brush];
    return `<g opacity=".8" fill="${c}"><path d="M${a + .5} ${g + .5}L${d + .5} ${e + .5}" stroke="${c}" stroke-width=".17" stroke-linecap="round"/><path transform="translate(${d + .5} ${e + .5}) rotate(${Math.atan2(e - g, d - a) * 180 / Math.PI})" d="M-.1-.32V.32L.38 0z"/></g>`;
  }).join('')}</svg>`;
}
function paint(fen, sc, done) {
  const hl = sc.uci ? [sc.uci.slice(0, 2), sc.uci.slice(2, 4)] : sc.last ?? [];
  let h = '';
  for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) {
    const s = flipped() ? String.fromCharCode(104 - x) + (y + 1) : String.fromCharCode(97 + x) + (8 - y);
    const dark = (x + y) % 2;
    const bg = hl.includes(s) ? (sc.rep ? (dark ? '#ffd9a8' : '#ffe8c9') : dark ? '#b9e6fb' : '#d3f1ff') : dark ? 'var(--dark)' : 'var(--light)';
    h += `<div class="rv-sq" style="${at([x, y])};background:${bg}">${x ? '' : `<span class="r">${s[1]}</span>`}${y < 7 ? '' : `<span class="f">${s[0]}</span>`}</div>`;
  }
  const pos = new Chess(fen);
  if (done && pos.inCheck()) h += `<div class="rv-sq rv-check" style="${at(xy(pos.findPiece({ type: 'k', color: pos.turn() })[0]))}"></div>`;
  if (sc.ring) h += `<div class="rv-ring" style="${at(xy(sc.ring))}"></div>`;
  for (const row of pos.board()) for (const p of row) {
    if (!p) continue;
    const q = xy(p.square);
    h += `<div class="rv-pc ${p.type === 'p' ? 'pawn' : ''} ${done && sc.mate?.king === p.square ? 'fallen' : ''}" data-s="${p.square}" style="${at(q)};z-index:${10 + q[1]}"><div class="sh"></div><div class="sz">${art(p.type, p.color)}</div></div>`;
  }
  if (done && sc.uci) {
    const [x, y] = xy(sc.uci.slice(2, 4));
    // 가장자리에서도 등급 표시가 잘리지 않게
    if (sc.cls) h += `<span class="rv-badge rv-mark" style="left:${Math.min(97, (x + 1) * 12.5)}%;top:${Math.max(3, y * 12.5)}%;background:${COLOR[sc.cls]}">${ICON[sc.cls]}</span>`;
    if (sc.arrow) h += arrows([{ orig: sc.arrow.slice(0, 2), dest: sc.arrow.slice(2, 4), brush: 'green' }]);
  }
  if (sc.shapes) {
    for (const { orig, brush } of sc.shapes.filter((x) => !x.dest)) h += `<div class="rv-ring tell" style="${at(xy(orig))};color:${SHAPE[brush]}"></div>`;
    h += arrows(sc.shapes.filter((x) => x.dest));
  }
  $('#rvBoard').innerHTML = h;
  $('#rvBoard').classList.toggle('fall-l', !!(done && sc.mate?.left));
}
/** 움직임이 끝난 장면 */
const settle = (sc) => paint(sc.uci ? run(sc.fen, sc.uci).fen : sc.fen, sc, true);

/** 기물을 들어 옮겨 내려놓고 done을 부른다. 움직이는 기물의 스타일만 매 프레임 갱신한다.
 *  back: 그 수를 되돌린다. 기물은 도착 칸에서 출발 칸으로 가고, 잡혔던 기물이 다시 나타난다 */
function animate(fen, uci, sc, done, back = false) {
  const { mv } = run(fen, uci);
  paint(fen, sc, false);
  const el = (s) => $(`#rvBoard .rv-pc[data-s="${s}"]`);
  const rank = mv.from[1];
  const movers = [[mv.from, mv.to]];
  if (mv.flags.includes('k')) movers.push(['h' + rank, 'f' + rank]);
  if (mv.flags.includes('q')) movers.push(['a' + rank, 'd' + rank]);
  const items = movers.map(([f, t]) => ({ e: el(f), o: xy(f), p: xy(back ? t : f), q: xy(back ? f : t) }));
  const cap = mv.captured && el(mv.flags.includes('e') ? mv.to[0] + mv.from[1] : mv.to);
  const t0 = performance.now();
  const frame = (now) => {
    const t = Math.max(0, (now - t0) / DURATION);
    if (t >= 1) return done();
    const q = Math.min(1, t / LAND), e = q < .5 ? 4 * q * q * q : 1 - Math.pow(-2 * q + 2, 3) / 2;
    const l = Math.sin(Math.PI * q), k = t > LAND ? Math.sin((t - LAND) / (1 - LAND) * Math.PI) : 0;
    for (const { e: n, o, p, q: to } of items) {   // o: 화면에 그려 둔 칸
      const dx = to[0] - p[0], dy = to[1] - p[1];
      n.style.zIndex = 50;
      n.style.transform = `translate(${(p[0] - o[0] + dx * e) * 100}%,${(p[1] - o[1] + dy * e) * 100}%)`;
      n.querySelector('svg').style.transform = `translateY(${-l * 34}%) rotate(${dx * l * 2.5}deg) scale(${1 + l * .12 + k * .1},${1 + l * .12 - k * .13})`;
      const sh = n.querySelector('.sh').style;
      sh.transform = `scale(${1 - l * .25})`; sh.opacity = .2 - l * .07;
    }
    if (cap) {
      const c = back ? Math.min(1, Math.max(0, (t - .2) / .3)) : 1 - Math.min(1, Math.max(0, (t - .55) / .3));   // 1이면 보임
      cap.querySelector('svg').style.transform = `scale(${c})`;
      cap.querySelector('.sh').style.opacity = c * .2;
    }
    raf = requestAnimationFrame(frame);
  };
  frame(t0);   // 첫 프레임을 바로 그려, 되돌릴 때 기물이 출발 칸에서 번쩍이지 않게
}

// ── 리뷰 끝: 체크메이트 연출 ──
const LAND_MS = 1060;   // 연출을 시작해 왕이 바닥에 닿기까지 (style.css의 .rv-board 지연과 같게)
let endTimer = 0;
export function endReviewShow() {
  clearTimeout(endTimer);
  stopMateSound();
  $('#rvBoard')?.classList.remove('mate-now');
  $('#rvBoard .mate-msg')?.remove();
}
function mateShow(sc) {
  const won = new Chess(game().moves.at(-1).fen).turn() !== game().userColor, b = $('#rvBoard');
  b.insertAdjacentHTML('beforeend', `<div class="mate-msg ${won ? '' : 'loss'} ${sc.mate.low ? 'low' : ''}" role="status">${mateHtml(won)}</div>`);
  b.classList.add('mate-now');
  const land = still() ? 0 : LAND_MS;
  mateSound(won, settings.sound, land / 1000 + .05);
  endTimer = setTimeout(endReviewShow, land + 4300);
}

// ── 설명 칸 ──
function info() {
  const n = ply(), g = game(), R = S.rev;
  let head, say, acts = '', ev = '';
  let wp = R.wp[n];
  if (!n) {
    head = '게임 복습하기';
    say = `${g.resultText ? esc(g.resultText) + ' · ' : ''}▶를 눌러 한 수씩 되짚어 보세요. 그래프의 점은 내가 실수한 곳이에요. 누르면 그 수로 바로 이동해요.`;
  } else {
    const m = g.moves[n - 1], r = rvAt(n), mine = isMine(n), alt = hasBest(n), rep = reply(n);
    if (V.tell) {
      const { scenes, i } = V.tell;
      head = `${badge(r.cls)}쉬운 설명<small>${i + 1} / ${scenes.length}</small>`;
      say = esc(scenes[i].text);
    } else if (V.hint) {
      const p = new Chess(m.fenBefore).get(r.bestUci.slice(0, 2));
      head = '<span class="rv-badge" style="background:#b98500">?</span>힌트';
      say = `표시된 ${josa(PIECE_KO[p.type], '을', '를')} 움직여 보세요. 어디로 가면 가장 좋을까요?<br>답은 ‘최선수’를 누르면 볼 수 있어요.`;
    } else if (V.rep) {
      const base = run(m.fenBefore, V.best ? r.bestUci : m.uci);
      head = `<span class="rv-badge" style="background:#d9820b">↩</span>${esc(run(base.fen, rep).mv.san)} <span style="color:#a95f00">${mine ? '상대' : '내'} 대응</span><small>${esc(base.mv.san)} 다음</small>`;
      say = esc(describe(base.fen, rep));
    } else {
      const k = V.best ? 'best' : r.cls;
      head = `${badge(k)}${esc(V.best ? r.bestSan : m.san)} <span style="color:${COLOR[k]}">${CLASSES[k].ko}</span><small>${mine ? "It's Me" : '상대'}</small>`;
      if (V.best) say = `${esc(describe(m.fenBefore, r.bestUci))}<div class="best">${esc(r.bestLine)}</div>`;
      else if (r.reasons.length) say = r.reasons.map((t) => `<p>${esc(mine ? t : forOpponent(t))}</p>`).join('');
      else say = `${TEXT[k]} ${esc(describe(m.fenBefore, m.uci))}`;
      const sc = V.best ? R.scores[n - 1] : R.scores[n];
      ev = `<span class="ev">${sc ? fmtScore(sc) : new Chess(m.fen).isCheckmate() ? '#' : '0.0'}</span>`;
    }
    if (V.best || V.hint) wp = R.scores[n - 1] ? winPct(R.scores[n - 1]) : R.wp[n - 1];
    const b = (a, label, on, ok = true, c = '') => `<button data-rv="${a}" class="${c} ${on ? 'on' : ''}" aria-pressed="${!!on}" ${ok ? '' : 'disabled'}>${label}</button>`;
    acts = `<div class="rv-seg">${b('me', mine ? '내 수' : '상대 수', !V.best && !V.hint && !V.tell)}${b('best', '최선수', V.best && !V.hint, alt)}</div>${b('rep', `${mine ? '상대' : '내'} 대응`, V.rep, !!rep)}${b('hint', '힌트', V.hint, alt, 'h')}`;
  }
  $('#rvHead').innerHTML = head + ev;
  const box = $('#rvSay');
  box.innerHTML = say; box.scrollTop = 0; more();
  $('#rvActs').innerHTML = acts;
  $('#rv').classList.toggle('telling', !!V.tell?.on);
  const can = hasTell(n), tb = $('#rvTell');
  tb.disabled = !can;
  tb.classList.toggle('on', !!V.tell?.on);
  tb.textContent = !can ? '내가 실수한 수에서 설명을 들어요' : !V.tell ? '🔊 쉬운 설명 듣기' : V.tell.on ? '■ 그만 듣기' : '🔊 다시 듣기';
  // 끝 화면에는 결과 줄이 끼어 자리가 좁다. 설명이 있으면 그래프를, 없으면 설명 버튼을 접는다 (review.css)
  $('#rvMid').classList.toggle('at-end', atEnd()); $('#rvMid').classList.toggle('no-tell', !can);
  $('#rvEv').style.width = `${wp}%`;
  $('#rvEnd').classList.toggle('hidden', !atEnd());
  document.querySelectorAll('#rvMid .rv-mv').forEach((e) => e.classList.toggle('on', Number(e.dataset.ply) === n));
  const x = (n / (R.wp.length - 1 || 1)) * 100;
  $('#rvLine').setAttribute('d', `M${x} 0V30`);
}
function more() { const b = $('#rvSay'); b.classList.toggle('more', b.scrollHeight - b.clientHeight - b.scrollTop > 2); }

// ── 틀 만들기(대국마다 한 번) ──
const svg = (d) => `<svg viewBox="0 0 20 20"><path d="${d}"/></svg>`;
function build(openingHtml) {
  const g = game(), R = S.rev, me = g.userColor, op = me === 'w' ? 'b' : 'w', n = R.wp.length - 1 || 1;
  const path = R.wp.map((v, i) => `L${(i / n) * 100} ${30 - v * .3}`).join('');
  let list = '';
  g.moves.forEach((m, i) => {
    if (m.color === 'w' || !i) list += `<div class="rv-row"><span>${Math.floor(i / 2) + 1}.</span>`;
    list += `<button class="rv-mv" data-ply="${i + 1}">${badge(R.moves[i].cls)}${esc(m.san)}</button>`;
    if (m.color === 'b' || i === g.moves.length - 1) list += '</div>';
  });
  const dots = R.moves.map((r, i) => (g.moves[i].color === me && ['mistake', 'blunder'].includes(r.cls)
    ? `<i data-dot="${i + 1}" style="left:${((i + 1) / n) * 100}%;top:${100 - Math.min(88, Math.max(12, R.wp[i + 1]))}%;background:${COLOR[r.cls]}"></i>` : '')).join('');
  const cnt = (c, k) => R.moves.filter((r, i) => r.cls === k && g.moves[i].color === c).length;
  $('#rv').innerHTML = `
    <section class="rv-coach"><div class="rv-head" id="rvHead"></div><div class="rv-say" id="rvSay" tabindex="0"></div><div class="rv-acts" id="rvActs"></div></section>
    <section class="rv-boardwrap"><div class="rv-evbar"><i id="rvEv"></i></div><div class="rv-board" id="rvBoard"></div></section>
    <section class="rv-mid" id="rvMid">
      <div class="rv-sum">It's Me <b>${R.accuracy[me].toFixed(1)}</b><div class="rv-graph"><svg class="graph" data-n="${n}" viewBox="0 0 100 30" preserveAspectRatio="none"><path d="M0 30${path}L100 30Z" fill="#fff"/><path id="rvLine" stroke="#58b800" stroke-width="2" vector-effect="non-scaling-stroke"/></svg>${dots}</div><b class="o">${R.accuracy[op].toFixed(1)}</b> 상대</div>
      <div class="rv-tellrow"><button id="rvTell" data-rv="tell"></button><button class="more" data-rv="sheet">더보기</button></div>
      <div class="rv-sheet" id="rvSheet">
      <div class="rv-sheethead"><b>더보기</b><button data-rv="sheet">닫기</button></div>
      <div class="rv-tools"><button data-act="flip">뒤집기</button><button data-act="new">새 게임</button></div>
      <div class="rv-extra">${openingHtml}<table><tr><th>It's Me</th><th>등급별 개수</th><th>상대</th></tr>${Object.keys(COLOR).map((k) => `<tr><td>${cnt(me, k)}</td><td>${badge(k)}${CLASSES[k].ko}</td><td>${cnt(op, k)}</td></tr>`).join('')}</table></div>
      <div id="rvList">${list}</div>
      </div>
    </section>
    <div class="rv-end hidden" id="rvEnd"><b>${esc(g.resultText || '대국 종료')}</b><button class="more" data-rv="sheet">더보기</button><button data-act="new">새 게임</button></div>
    <nav class="rv-nav"><button aria-label="처음" data-nav="first">${svg('M2 3h3v14H2zM18 3v14L6 10z')}</button><button aria-label="이전" data-nav="prev">${svg('M16 2v16L3 10z')}</button><button class="go" aria-label="다음" data-nav="next">${svg('M4 2v16l13-8z')}</button><button class="ms" data-act="keymoves">다음 실수</button><button aria-label="마지막" data-nav="last">${svg('M15 3h3v14h-3zM2 3v14l12-7z')}</button></nav>`;
  $('#rvSay').addEventListener('scroll', more, { passive: true });
}

/** 화면 갱신. play=true면 움직임과 소리를 함께, back=true면 방금 떠난 수를 되돌리는 움직임을, end=true면 끝에 막 도착했을 때의 연출을 */
export function renderReview(openingHtml, play = false, { back = false, end = false } = {}) {
  cancelAnimationFrame(raf);
  endReviewShow();
  stopMoveSound();
  const R = S.rev;
  if (!R.done) {
    builtFor = null; reset();
    $('#rv').innerHTML = `<div class="rv-loading"><b>게임 리뷰</b><p>엔진이 모든 수를 분석하는 중… ${R.progress}/${R.total}</p><div><i style="width:${Math.round(R.progress / R.total * 100)}%"></i></div></div>`;
    return;
  }
  if (builtFor !== R) { reset(); build(openingHtml()); builtFor = R; }
  info();
  const sc = scene();
  const show = end && !!sc.mate;
  const finish = () => { settle(sc); if (show) mateShow(sc); };
  if (back && !still()) { const m = game().moves[ply()]; return animate(m.fenBefore, m.uci, sc, finish, true); }
  if (!sc.uci || !play) return finish();
  const { san } = run(sc.fen, sc.uci).mv;
  // 체크메이트 연출이 이어지면 전용 효과음이 나므로 체크 소리는 뺀다
  moveSound(show ? san.replace('#', '') : san, settings, still() ? 0 : (DURATION * LAND - 20) / 1000);
  if (still()) finish(); else animate(sc.fen, sc.uci, sc, finish);
}

export function reviewGo(n, play, back = false) {
  const from = ply();
  $('#rvSheet')?.classList.remove('open');
  if (n === from && !V.best && !V.rep && !V.hint && !V.tell) return;   // 처음·끝에서 더 눌러도 진행 중인 연출을 끊지 않는다
  reset(); S.viewPly = n;
  renderReview(null, play && n > 0, { back: back && n === from - 1, end: n !== from && atEnd() });
}

// ── 쉬운 설명 듣기: 한 장면씩 읽어 주고, 다 읽으면 다음 장면으로 넘어간다 ──
function tellScene(i) {
  const t = V.tell;
  t.i = i; t.on = true;
  renderReview();
  speak(t.scenes[i].lines, () => {
    if (V.tell !== t) return;
    if (i + 1 < t.scenes.length) return tellScene(i + 1);
    t.on = false; renderReview();
  });
}
/** 읽기를 멈추고 보던 수로 돌아간다 (화면은 부르는 쪽에서 다시 그린다) */
export function endReviewTell() { if (V.tell) { V.tell = null; stopSpeak(); } }

export function reviewAct(a) {
  const n = ply();
  if (a === 'sheet') { $('#rvSheet')?.classList.toggle('open'); return; }
  if (!S.rev?.done || !n) return;
  if (a === 'tell') {
    if (!hasTell(n)) return;
    const on = V.tell?.on;
    reset();
    if (on) return renderReview();
    wakeSpeak();
    V.tell = { scenes: easyStory(rvAt(n), false), i: 0, on: true };
    return tellScene(0);
  }
  if (a === 'swap') a = V.best ? 'me' : 'best';
  if ((a === 'best' || a === 'hint') && !hasBest(n)) return;
  if (a === 'rep' && !reply(n)) return;
  endReviewTell();
  if (a === 'me' || a === 'best') { V.best = a === 'best'; V.rep = V.hint = false; }
  if (a === 'rep') { V.rep = !V.rep; V.hint = false; }
  if (a === 'hint') { V.hint = !V.hint; V.best = V.rep = false; }
  renderReview(null, !V.hint);
}
