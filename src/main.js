import { Board } from './board.js';
import './board.css';
import './style.css';
import './review.css';
import { Chess } from 'chess.js';
import { Capacitor } from '@capacitor/core';
import { Share } from '@capacitor/share';
import { Engine } from './engine.js';
import { HUMANS, HUMAN_RANGE, opponent, botMove } from './bots.js';
import { Human, humanMove } from './human.js';
import { review, josa, CLASSES, THRESHOLDS, povScore, winPct, fmtScore, moveAccuracy, PIECE_KO, VALUE } from './coach.js';
import * as store from './storage.js';
import { sound, moveSound, stopMoveSound, mateSound, stopMateSound, primeAudio, SOUND_TYPES, FX_TYPES } from './sound.js';
import { easyStory } from './story.js';
import { speak, stopSpeak, wakeSpeak } from './speak.js';
import { me } from './avatars.js';
import { installPieces } from './pieces3d.js';
import { mateHtml, matePose } from './mate.js';
import { initReview, renderReview, reviewGo, reviewAct, endReviewShow, endReviewTell, BAD } from './review-ui.js';

const COACH = '<img src="icons/coach.png" alt="" draggable="false">';

// ───────────────────────── 상태 ─────────────────────────
const settings = store.loadSettings();
let hintTips = store.loadHintTips();   // 설정이 처음 저장되기 전에 읽어야 새 기기인지 알 수 있다
const $ = (s, el = document) => el.querySelector(s);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

let botEngine, coachEngine;
function engines() {
  if (!botEngine || botEngine.dead) botEngine = new Engine('bot');
  if (!coachEngine || coachEngine.dead) coachEngine = new Engine('coach');
}
// 사람처럼 두는 상대. 설정 화면에서 미리 불러 두고 앱을 켠 동안 계속 쓴다
let foe;
const human = () => {
  if (!foe) { const m = foe = new Human(); m.ready.then(() => { m.ok = true; if (S.mode === 'playing' && S.thinking) render(); }, () => {}); }
  return foe;
};
async function foeMove(g, fen) {
  if (g.style === 'human') {
    try { return await humanMove(human(), botEngine, fen, g.elo); }
    catch (e) { console.error(e); foe?.worker.terminate(); foe = null; toast('상대를 불러오지 못해 이번 수는 엔진이 둡니다.'); }
  }
  try { return await botMove(botEngine, fen, g.elo); }
  catch (e) { // 엔진까지 멈췄어도 대국은 이어지게 한다
    console.error(e);
    const ms = new Chess(fen).moves({ verbose: true }), m = ms[Math.floor(Math.random() * ms.length)];
    return m.from + m.to + (m.promotion || '');
  }
}
const clampElo = (elo) => Math.min(HUMAN_RANGE[1], Math.max(HUMAN_RANGE[0], elo));
const DEPTHS = { fast: 10, normal: 12, deep: 14 };
const cache = new Map();
const depthNow = () => DEPTHS[settings.strength] || 12;
const cacheKey = (fen, past) => `${depthNow()}|${fen}|${past?.moves.join(' ') ?? ''}`;
/** past: 같은 판이 되풀이된 대국에서만 넘기는 수순 (pastOf) */
function analyze(fen, past = null) {
  engines();
  const depth = depthNow();
  const key = cacheKey(fen, past);
  if (!cache.has(key)) {
    const p = coachEngine.analyze(fen, { depth, multipv: 1, past });
    p.then((r) => {
      // 다른 요청 때문에 중간에 멈춘 얕은 결과는 캐시하지 않음
      if ((r.lines[0]?.depth ?? 0) < depth && !new Chess(fen).isGameOver()) cache.delete(key);
      updateEvalFrom(fen, r);
    }).catch(() => cache.delete(key));   // 실패한 결과를 남겨 두면 다시 시도할 수 없다
    cache.set(key, p);
  }
  return cache.get(key);
}

let openings = null;
fetch('openings.json').then((r) => r.json()).then((j) => { openings = j; render(); }).catch(() => {});
const epd = (fen) => fen.split(' ').slice(0, 4).join(' ');
function openingAt(fens) {
  if (!openings) return null;
  let found = null;
  for (const f of fens) { const o = openings[epd(f)]; if (o) found = o; }
  return found ? { eco: found.split('|')[0], name: found.split('|')[1] } : null;
}

const S = {
  mode: 'setup',            // setup | playing | over | review
  game: null,               // 진행 중 / 리뷰 중 대국
  viewPly: null,            // null = 최신 / 숫자 = 그 수까지 둔 포지션
  pre: null,                // 내 차례 포지션 분석 promise
  paused: null,             // 실수로 멈춘 상태의 리뷰 결과
  pausedView: 'mine',       // mine | reply
  tell: null,               // '설명 듣기' 중: { scenes, i, on(읽는 중) }
  coachMsg: null,           // 코치 카드 내용
  hint: 0,
  thinking: false,
  token: 0,                 // 오래된 비동기 결과 무시용
  rev: null,                // 리뷰 데이터
  flipped: false,
  setup: { elo: clampElo(settings.lastElo ?? 800), color: settings.lastColor, coach: settings.lastCoach },
};

// ───────────────────────── 대국 모델 ─────────────────────────
function newGame({ elo, color }) {
  const userColor = color === 'r' ? (Math.random() < 0.5 ? 'w' : 'b') : color;
  return {
    id: Date.now().toString(36),
    date: new Date().toISOString(),
    startFen: new Chess().fen(),
    userColor, style: 'human', elo, bot: opponent(elo).name,
    moves: [],          // {uci, san, fen, fenBefore, color, rv?}
    result: null, resultText: '', hints: 0, undos: 0,
  };
}
const fens = (g) => [g.startFen, ...g.moves.map((m) => m.fen)];
function chessAt(g, ply = g.moves.length) {
  const c = new Chess(g.startFen);
  for (const m of g.moves.slice(0, ply)) c.move(m.san);
  return c;
}
// 같은 판이 몇 번 나왔는지는 판 하나(fen)만 봐서는 알 수 없다. 3회 반복은 반드시 수순으로 따진다 (chessAt)
/** 폰을 옮기거나 잡은 뒤로 지금까지 나온 판들 */
function recentEpds(g, ply = g.moves.length) {
  const fs = fens(g);
  return fs.slice(Math.max(0, ply - Number(fs[ply].split(' ')[4])), ply + 1).map(epd);
}
/** 되풀이된 판이 있으면 엔진에 넘길 수순. 없으면 null (엔진 결과를 그대로 나눠 쓴다) */
function pastOf(g, ply = g.moves.length) {
  const seen = recentEpds(g, ply);
  return new Set(seen).size === seen.length ? null : { start: g.startFen, moves: g.moves.slice(0, ply).map((m) => m.uci) };
}
const liveFen = () => fens(S.game).at(-1);
const shownPly = () => (S.viewPly == null ? S.game.moves.length : S.viewPly);
const isUserTurn = () => S.game && new Chess(liveFen()).turn() === S.game.userColor;

// ───────────────────────── 보드 ─────────────────────────
installPieces();
const still = matchMedia('(prefers-reduced-motion:reduce)').matches;
const MOVE_MS = still ? 0 : 390;   // 기물이 들려서 옮겨지는 시간 (style.css의 pc-lift와 같게)
const cg = Board($('#board'), {
  animation: { enabled: !still, duration: MOVE_MS },
  movable: { events: { after: onUserDrop } },
  drawable: { brushes: { green: { color: '#58a700' }, red: { color: '#d93a2b' }, blue: { color: '#1583bd' } } },
});
// 옮기던 기물이 판에 닿으면 살짝 눌렸다 돌아온다
if (!still) new MutationObserver((list) => {
  for (const { target: el, oldValue } of list) {
    if (el.tagName !== 'PIECE' || !/\b(anim|dragging)\b/.test(oldValue ?? '') || /\b(anim|dragging)\b/.test(el.className)) continue;
    el.animate([{ transform: 'none' }, { transform: 'scale(1.1, .87)' }, { transform: 'none' }], { duration: 110, pseudoElement: '::before' });
  }
}).observe($('#board'), { subtree: true, attributes: true, attributeFilter: ['class'], attributeOldValue: true });

function destsOf(chess) {
  const d = new Map();
  for (const m of chess.moves({ verbose: true })) {
    if (!d.has(m.from)) d.set(m.from, []);
    d.get(m.from).push(m.to);
  }
  return d;
}

function iconSvg(cls) {
  const c = CLASSES[cls];
  const t = c.icon.length > 1 && /[a-z?!]/i.test(c.icon) ? c.icon : c.icon;
  return `<g transform="translate(70 -2)"><circle cx="16" cy="16" r="15" fill="${c.color}" stroke="#fff" stroke-width="2.5"/>` +
    `<text x="16" y="21.5" text-anchor="middle" font-size="${t.length > 1 ? 14 : 16}" font-weight="800" font-family="sans-serif" fill="#fff">${esc(t.replace('👍', '!').replace('📖', '≡'))}</text></g>`;
}

function syncBoard() {
  const g = S.game;
  const orientation = (g ? g.userColor : S.setup.color === 'b' ? 'b' : 'w') === 'w' !== S.flipped ? 'white' : 'black';
  if (!g) {
    cg.set({ fen: 'start', orientation, lastMove: undefined, check: false, movable: { color: undefined, dests: new Map() } });
    cg.setAutoShapes([]);
    syncMate(null);
    renderBars(new Chess());
    return;
  }
  let ply = shownPly();
  let shapes = [];
  let fen, lastMove, chess, barPly = ply;   // barPly: 잡은 기물을 셀 때 기준이 되는 수

  if (S.paused && S.viewPly == null) {
    // 실수 직후: "내 수 vs 최선수" 또는 "상대의 대응" 보여주기
    const p = S.paused;
    const scene = S.tell?.scenes[S.tell.i];
    if (scene) {
      ({ fen, last: lastMove, shapes } = scene); chess = new Chess(fen);
    } else if (S.pausedView === 'reply') {
      fen = p.fenAfter; chess = new Chess(fen);
      lastMove = [p.uci.slice(0, 2), p.uci.slice(2, 4)];
      if (p.replyUci) shapes.push({ orig: p.replyUci.slice(0, 2), dest: p.replyUci.slice(2, 4), brush: 'red' });
      shapes.push({ orig: p.uci.slice(2, 4), customSvg: { html: iconSvg(p.cls) } });
    } else {
      fen = p.fenBefore; chess = new Chess(fen); barPly = ply - 1;
      shapes.push({ orig: p.uci.slice(0, 2), dest: p.uci.slice(2, 4), brush: 'red' });
      shapes.push({ orig: p.bestUci.slice(0, 2), dest: p.bestUci.slice(2, 4), brush: 'green' });
    }
  } else {
    chess = chessAt(g, ply);
    fen = chess.fen();
    const m = g.moves[ply - 1];
    if (m) {
      lastMove = [m.uci.slice(0, 2), m.uci.slice(2, 4)];
      if (m.rv) shapes.push({ orig: lastMove[1], customSvg: { html: iconSvg(m.rv.cls) } });
    }
    if (S.hint && S.hintMove && S.viewPly == null) {
      if (S.hint === 1) shapes.push({ orig: S.hintMove.slice(0, 2), brush: 'blue' });
      else shapes.push({ orig: S.hintMove.slice(0, 2), dest: S.hintMove.slice(2, 4), brush: 'blue' });
    }
  }

  const canMove = S.mode === 'playing' && S.viewPly == null && !S.paused && !S.thinking && !S.analyzing && isUserTurn() && !chess.isGameOver();
  const turn = chess.turn() === 'w' ? 'white' : 'black';
  // 코칭으로 멈춘 동안에도 화살표를 보면서 아무 수나 다시 둘 수 있다
  const redo = S.mode === 'playing' && S.paused && S.viewPly == null && (S.tell ? S.tell.scenes[S.tell.i].best : S.pausedView === 'mine');
  const dests = canMove || redo ? destsOf(chess) : new Map();
  cg.set({
    fen, orientation, lastMove, turnColor: turn,
    check: chess.inCheck() ? turn : false,
    movable: { color: canMove || redo ? turn : undefined, dests },
  });
  cg.setAutoShapes(shapes);
  syncMate(chess);
  renderBars(chess, barPly);
}

// ───────────────────────── 체크메이트 연출 ─────────────────────────
// 쓰러진 모습은 판을 감싼 .board-wrap의 클래스로만 만든다. 기물 요소는 건드리지 않아 새 대국·리뷰에 흔적이 남지 않는다
const FALL_MS = still ? 0 : MOVE_MS + 110;       // 마지막 수가 놓인 뒤 휘청이기 시작 (style.css의 king-fall 지연과 같게)
const LAND_MS = still ? 0 : FALL_MS + 860;       // 바닥에 닿는 순간
const mateMsg = document.createElement('div');
mateMsg.className = 'mate-msg hidden';
mateMsg.setAttribute('role', 'status');
$('.board-wrap').append(mateMsg);
let mateTimer = 0;

function syncMate(chess) {
  const wrap = $('.board-wrap');
  const on = S.mode === 'over' && S.viewPly == null && !!chess?.isCheckmate();
  wrap.classList.toggle('mate-w', on && chess.turn() === 'w');
  wrap.classList.toggle('mate-b', on && chess.turn() === 'b');
  if (!on) return endMateShow();
  const pose = matePose(chess, cg.state.orientation === 'white');
  wrap.classList.toggle('fall-l', pose.left);
  mateMsg.classList.toggle('low', pose.low);
}

function endMateShow() {
  clearTimeout(mateTimer);
  stopMateSound();
  $('.board-wrap').classList.remove('mate-now');
  mateMsg.classList.add('hidden');
}

function showMate(won) {
  endMateShow();
  mateMsg.classList.toggle('loss', !won);
  mateMsg.innerHTML = mateHtml(won);
  mateMsg.classList.remove('hidden');
  $('.board-wrap').classList.add('mate-now');
  mateSound(won, settings.sound, LAND_MS / 1000 + 0.05);
  mateTimer = setTimeout(() => { $('.board-wrap').classList.remove('mate-now'); mateMsg.classList.add('hidden'); }, LAND_MS + 4300);
}

// ───────────────────────── 승격 ─────────────────────────
function askPromotion(color, to) {
  return new Promise((resolve) => {
    const el = $('#promo');
    const c = color === 'w' ? 'white' : 'black';
    el.innerHTML = `<div class="promo-box"><p>승격할 기물</p><div class="promo-row cg-wrap">${['q', 'r', 'b', 'n'].map((p) =>
      `<button data-p="${p}" title="${PIECE_KO[p]}"><piece class="${c} ${{ q: 'queen', r: 'rook', b: 'bishop', n: 'knight' }[p]}"></piece></button>`).join('')}</div></div>`;
    el.classList.remove('hidden');
    el.onclick = (e) => {
      const b = e.target.closest('button[data-p]');
      if (!b) return;
      el.classList.add('hidden');
      resolve(b.dataset.p);
    };
  });
}

// ───────────────────────── 대국 진행 ─────────────────────────
/** 엔진이 실패하면 새로 불러와 한 번만 다시 해 본다 */
const twice = (job) => job().catch((e) => { console.error(e); return job(); });

async function onUserDrop(orig, dest) {
  const paused = S.paused;
  if (paused?.bestUci.slice(0, 4) === orig + dest) return playInstead(paused.bestUci);
  const chess = new Chess(paused ? paused.fenBefore : liveFen());
  const piece = chess.get(orig);
  let promo;
  if (piece?.type === 'p' && (dest[1] === '8' || dest[1] === '1')) promo = await askPromotion(piece.color, dest);
  const uci = orig + dest + (promo || '');
  if (paused) return S.paused === paused && playInstead(uci);
  playUserMove(uci);
}

function pushMove(uci) {
  const g = S.game;
  const c = new Chess(liveFen());
  const fenBefore = c.fen();
  const mv = c.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
  const rec = { uci: mv.from + mv.to + (mv.promotion || ''), san: mv.san, fen: c.fen(), fenBefore, color: mv.color };
  g.moves.push(rec);
  // 소리는 기물이 판에 닿는 순간에. 손으로 끌어다 놓은 수는 바로 난다
  const dropped = mv.color === g.userColor && cg.state.stats.dragged;
  // 체크메이트는 전용 효과음이 따로 나므로 여기서는 체크 소리를 뺀다
  moveSound(mv.san.replace('#', ''), settings, dropped ? 0 : Math.max(0, MOVE_MS - 20) / 1000);
  return { rec, chess: chessAt(g) };
}

async function playUserMove(uci) {
  const g = S.game;
  const token = S.token;
  S.hint = 0; S.hintMove = S.hintPick = null;
  const fenBefore = liveFen();
  const { rec, chess } = pushMove(uci);
  saveCurrent();
  const level = settings.feedback;
  const coaching = g.coach && level !== 'off';
  if (coaching) {
    S.analyzing = true;
    S.coachMsg = { kind: 'thinking' };
    render();
    const n = g.moves.length;
    let before, after;
    try {
      before = await S.pre.catch(() => analyze(fenBefore, pastOf(g, n - 1)));
      if (token !== S.token) return;
      after = chess.isGameOver() ? null : await twice(() => analyze(rec.fen, pastOf(g, n)));
      if (token !== S.token) return;
    } catch (e) { // 두 번 모두 실패: 이 수는 코칭 없이 넘어간다
      if (token !== S.token) return;
      console.error(e);
      S.analyzing = false;
      return continueAnyway({ kind: 'fail' });
    }
    const isBook = !!(openings && openings[epd(rec.fen)]);
    const rv = review({ fenBefore, uci: rec.uci, before, after, isBook, drawn: chess.isThreefoldRepetition() });
    rv.fenBefore = fenBefore;
    rec.rv = slimRv(rv);
    S.analyzing = false;
    if (THRESHOLDS[level]?.includes(rv.cls)) {
      S.paused = rv; S.pausedView = 'mine';
      S.coachMsg = { kind: 'bad', rv };
      saveCurrent();   // 여기서 앱을 꺼도 이 화면으로 돌아온다
      sound(rv.cls === 'blunder' ? 'blunder' : 'warn', settings.sound);
      render();
      return;   // 다시 두기를 누르거나, 판에서 다른 수를 두거나, 코칭을 끄면 이어진다
    }
    S.coachMsg = { kind: 'ok', rv };
  } else {
    S.coachMsg = null;
  }
  saveCurrent();
  render();
  if (chess.isGameOver()) return endGame();
  botTurn();
}

function slimRv(rv) {
  const { cls, drop, sBefore, sAfter, bestUci, bestSan, bestLine, reasons, replyUci } = rv;
  return { cls, drop, sBefore, sAfter, bestUci, bestSan, bestLine, reasons, replyUci };
}

async function botTurn() {
  engines();
  const g = S.game;
  const token = S.token;
  S.thinking = true;
  render();
  const fen = liveFen();
  const [uci] = await Promise.all([foeMove(g, fen), new Promise((r) => setTimeout(r, Math.max(350, MOVE_MS + 60)))]);
  if (token !== S.token || S.game !== g) return;
  S.thinking = false;
  const { chess } = pushMove(uci);
  saveCurrent();
  if (chess.isGameOver()) { render(); return endGame(); }
  userTurn();
}

function userTurn() {
  S.hint = 0; S.hintMove = S.hintPick = null;
  // 내 차례가 되면 바로 분석을 시작 (힌트·코칭에 사용)
  S.pre = analyze(liveFen(), pastOf(S.game));
  S.pre.catch(() => {});
  render();
  armHintTip();
}

// ───────────────────────── 처음 쓰는 사람에게 힌트 버튼 안내 ─────────────────────────
// 내 차례에 5초 동안 두지 않으면 힌트 버튼이 반짝인다. 한 차례에 한 번, 모두 합해 3번까지
const TIP_WAIT = 5000, TIP_SHOW = 5000;
let tipTimer = 0;
function armHintTip() {
  clearTimeout(tipTimer);
  if (hintTips > 0) tipTimer = setTimeout(showHintTip, TIP_WAIT);
}
function showHintTip() {
  if (S.mode !== 'playing' || !isUserTurn() || S.paused || S.hint) return;
  // 대국판을 보고 있지 않으면 횟수를 쓰지 않고 기다린다
  const away = document.hidden || S.viewPly != null || $('#view-play').classList.contains('hidden') || !$('#promo').classList.contains('hidden');
  if (away) return armHintTip();
  const btn = $('#panel [data-act="hint"]');
  if (!btn) return;
  store.saveHintTips(--hintTips);
  // 화면을 다시 그리면(수를 두거나 힌트를 누르면) 버튼과 함께 사라진다
  btn.classList.add('tip-on');
  btn.insertAdjacentHTML('beforeend', '<span class="hint-tip" role="status">1-2번 눌러보세요</span>');
  setTimeout(() => { btn.classList.remove('tip-on'); btn.querySelector('.hint-tip')?.remove(); }, TIP_SHOW);
}

// ───────────────────────── 설명 듣기 ─────────────────────────
// 실수한 까닭을 쉬운 말로 읽어 주면서 보드에 한 장면씩 보여준다. 다 읽으면 다음 장면으로 넘어간다
function tellScene(i) {
  if (!S.paused) return;
  const scenes = S.tell?.scenes ?? easyStory(S.paused);
  i = Math.max(0, Math.min(scenes.length - 1, i));
  S.tell = { scenes, i, on: true };
  S.viewPly = null;
  render();
  speak(scenes[i].lines, () => {
    if (!S.tell) return;
    if (i + 1 < scenes.length) return tellScene(i + 1);
    S.tell.on = false; render();
  });
}
function startTell() {
  if (!S.paused) return;
  stopMoveSound();
  wakeSpeak();
  tellScene(0);
}
function endTell() { if (S.tell) { S.tell = null; stopSpeak(); } }
// 다른 앱으로 가면 읽기를 멈춘다. 장면은 그대로 두어 이어서 볼 수 있다
document.addEventListener('visibilitychange', () => { if (!document.hidden) return; if (S.tell?.on) { stopSpeak(); S.tell.on = false; render(); } if (S.mode === 'review' && S.rev?.done) { endReviewTell(); render(); } });

function retry() {
  // 실수한 수를 되돌리고 다시 두기
  const g = S.game;
  g.moves.pop();
  g.undos++;
  S.paused = null;
  S.coachMsg = { kind: 'retry' };
  saveCurrent();
  userTurn();
}

// 코칭 중에 판에서 바로 옮기면: 다시 두기 + 그 수 두기
function playInstead(uci) {
  const g = S.game;
  g.moves.pop();
  g.undos++;
  S.paused = null;
  playUserMove(uci);
}

function continueAnyway(msg = null) {
  S.paused = null;
  S.coachMsg = msg;
  const chess = chessAt(S.game);
  saveCurrent();
  render();
  if (chess.isGameOver()) return endGame();
  botTurn();
}

// 코칭 끄기: '실시간 코치' 체크를 끈 것과 같다. 둔 수는 그대로 두고 대국을 이어 간다
function coachOff() {
  if (!S.paused) return;
  S.game.coach = S.setup.coach = false;
  continueAnyway({ kind: 'off' });
}
function coachOn() {
  if (S.mode !== 'playing') return;
  S.game.coach = S.setup.coach = true;
  S.coachMsg = { kind: 'on' };
  saveCurrent();
  render();
}

function undo() {
  const g = S.game;
  if (S.mode !== 'playing' || S.thinking || S.analyzing) return;
  if (S.paused) return retry();
  if (!isUserTurn()) return;
  const n = g.moves.length;
  const toPop = g.moves[n - 1]?.color === g.userColor ? 1 : 2;
  if (n - toPop < 0 || (toPop === 2 && n < 2)) return toast('되돌릴 수가 없습니다.');
  g.moves.splice(n - toPop, toPop);
  g.undos++;
  S.coachMsg = null;
  S.token++;
  S.viewPly = null;
  saveCurrent();
  userTurn();
}

/** 힌트로 보여줄 수. 이미 나온 판으로 되돌아가는 수면, 거의 같은 값의 다른 수를 찾아 앞으로 나아가게 한다 */
async function pickHint(g, pre) {
  const r = await pre.catch(() => analyze(fens(g).at(-1), pastOf(g)));
  if (!r?.bestmove) return null;
  const fen = fens(g).at(-1), seen = recentEpds(g);
  const times = (m) => { const e = epd(m.after); return seen.filter((x) => x === e).length; };
  const all = new Chess(fen).moves({ verbose: true }).map((m) => ({ uci: m.from + m.to + (m.promotion || ''), n: times(m) }));
  const n = all.find((m) => m.uci === r.bestmove)?.n ?? 0;
  const fresh = all.filter((m) => !m.n).map((m) => m.uci);
  if (n && fresh.length && !(r.lines[0]?.mate > 0)) {
    const alt = await coachEngine.analyze(fen, { depth: depthNow(), past: pastOf(g), only: fresh });
    if (alt.lines[0] && winPct(r.lines[0]) - winPct(alt.lines[0]) < 4) return { uci: alt.bestmove };
  }
  return { uci: r.bestmove, draw: n >= 2 };
}

async function hint() {
  if (S.mode !== 'playing' || !isUserTurn() || S.paused || S.viewPly != null) return;
  clearTimeout(tipTimer);
  const g = S.game, n = g.moves.length, pick = S.hintPick ??= pickHint(g, S.pre);
  let r;
  try { r = await pick; } catch (e) { console.error(e); if (S.hintPick === pick) { S.hintPick = null; toast('힌트를 찾지 못했어요. 다시 눌러 주세요.'); } return; }
  if (!r || S.game !== g || S.mode !== 'playing' || S.hintPick !== pick || g.moves.length !== n || S.viewPly != null) return;   // 찾는 동안 수를 두었다
  S.hintMove = r.uci;
  S.hint = Math.min(2, S.hint + 1);
  if (S.hint === 1) S.game.hints++;
  const piece = new Chess(liveFen()).get(r.uci.slice(0, 2));
  const draw = r.draw ? ' 같은 판이 세 번째라 무승부가 되지만, 지금은 이게 가장 좋아요.' : '';
  S.coachMsg = { kind: 'hint', text: (S.hint === 1 ? `${r.uci.slice(0, 2)}의 ${josa(PIECE_KO[piece.type], '을', '를')} 움직여 보세요. (한 번 더 누르면 정답)` : `정답: ${r.uci.slice(0, 2)} → ${r.uci.slice(2, 4)}`) + draw };
  render();
}

function resign() {
  if (S.mode !== 'playing') return;
  if (!confirm('기권하시겠어요?')) return;
  const g = S.game;
  g.result = g.userColor === 'w' ? '0-1' : '1-0';
  g.resultText = '기권패';
  finish();
}

function endGame() {
  const g = S.game;
  const c = chessAt(g);
  if (c.isCheckmate()) {
    const winner = c.turn() === 'w' ? 'b' : 'w';
    g.result = winner === 'w' ? '1-0' : '0-1';
    g.resultText = winner === g.userColor ? '체크메이트 승리!' : '체크메이트 패배';
  } else {
    g.result = '1/2-1/2';
    g.resultText = c.isStalemate() ? '스테일메이트 무승부' : c.isThreefoldRepetition() ? '3회 반복 무승부' : c.isInsufficientMaterial() ? '기물 부족 무승부' : '50수 규칙 무승부';
  }
  finish();
}

function finish() {
  S.token++;
  S.mode = 'over';
  S.paused = null; S.thinking = false; S.analyzing = false;
  S.coachMsg = null;
  const g = S.game;
  const won = (g.result === '1-0' && g.userColor === 'w') || (g.result === '0-1' && g.userColor === 'b');
  const mate = new Chess(liveFen()).isCheckmate();
  if (!mate) sound(won ? 'win' : 'end', settings.sound);
  store.saveGame(toRecord(g));
  store.clearCurrent();
  S.viewPly = null;
  render();
  if (mate) showMate(won);
}

function toRecord(g) {
  return { id: g.id, date: g.date, userColor: g.userColor, style: g.style, elo: g.elo, bot: g.bot, result: g.result, resultText: g.resultText,
    moves: g.moves.map((m) => m.san), pgn: toPgn(g), hints: g.hints, undos: g.undos, accuracy: g.accuracy ?? null };
}

function toPgn(g) {
  const d = new Date(g.date);
  const bot = `${g.bot} (${g.elo})`;
  const c = chessAt(g);
  c.setHeader('Event', '체스티처 연습 대국');
  c.setHeader('Date', `${d.getFullYear()}.${String(d.getMonth() + 1).padStart(2, '0')}.${String(d.getDate()).padStart(2, '0')}`);
  c.setHeader('White', g.userColor === 'w' ? "It's Me" : bot);
  c.setHeader('Black', g.userColor === 'b' ? "It's Me" : bot);
  c.setHeader('Result', g.result || '*');
  return c.pgn();
}

function saveCurrent() {
  if (S.mode === 'playing' && S.game) store.saveCurrent({ ...S.game, paused: S.paused });
}

function startGame() {
  // '체스 시작'이 '이어하기' 바로 위에 있어, 잘못 눌러 두던 대국을 잃지 않게 한 번 묻는다
  if (current?.moves?.length && !confirm(`진행 중인 대국(${current.moves.length}수)이 있습니다. 지우고 새로 시작할까요?`)) return;
  current = null;
  engines();
  S.token++;
  const { elo, color, coach } = S.setup;
  settings.lastElo = elo; settings.lastColor = color; settings.lastCoach = coach; store.saveSettings(settings);
  S.game = newGame({ elo, color });
  S.game.coach = coach;
  S.mode = 'playing';
  S.viewPly = null; S.paused = null; S.flipped = false; S.rev = null;
  S.coachMsg = { kind: 'start' };
  coachEngine.analyze(S.game.startFen, { depth: 1, newGame: true }).catch(() => {});
  saveCurrent();
  if (S.game.userColor === 'w') userTurn(); else { render(); botTurn(); }
}

// ───────────────────────── 리뷰 ─────────────────────────
async function startReview(g) {
  engines();
  S.token++;
  const token = S.token;
  S.game = g; S.mode = 'review'; S.viewPly = 0; S.paused = null; S.flipped = false;
  const fs = fens(g);
  S.rev = { progress: 0, total: fs.length, moves: [], done: false };
  render();
  const results = [];
  const repeated = chessAt(g).isThreefoldRepetition();   // 마지막 수로 3회 반복 무승부
  for (let i = 0; i < fs.length; i++) {
    const over = new Chess(fs[i]).isGameOver() || (repeated && i === fs.length - 1);
    try { results.push(over ? null : await twice(() => analyze(fs[i], pastOf(g, i)))); }
    catch (e) {
      console.error(e);
      if (token !== S.token) return;
      S.mode = 'over'; S.rev = null; S.viewPly = null;
      toast('분석을 하지 못했어요. 게임 리뷰를 다시 눌러 주세요.');
      return render();
    }
    if (token !== S.token) return;
    S.rev.progress = i + 1;
    renderReview();
  }
  let inBook = true;
  const acc = { w: [], b: [] };
  S.rev.moves = g.moves.map((m, i) => {
    const isBook = inBook && !!(openings && openings[epd(m.fen)]);
    if (!isBook) inBook = false;
    const rv = review({ fenBefore: fs[i], uci: m.uci, before: results[i], after: results[i + 1], isBook, drawn: repeated && i === g.moves.length - 1 });
    acc[m.color].push(moveAccuracy(rv.drop));
    return rv;   // 쉬운 설명에 까닭(why)과 두기 전후의 판이 필요하다
  });
  // 포지션별 백 기준 승률(그래프/평가막대)
  S.rev.wp = fs.map((f, i) => {
    const c = new Chess(f);
    if (c.isCheckmate()) return c.turn() === 'w' ? 0 : 100;
    if (!results[i]) return 50;
    return winPct(povScore(results[i].lines[0], c.turn(), 'w'));
  });
  S.rev.results = results;
  S.rev.scores = fs.map((f, i) => (results[i] ? povScore(results[i].lines[0], new Chess(f).turn(), 'w') : null));
  const avg = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : 100);
  S.rev.accuracy = { w: avg(acc.w), b: avg(acc.b) };
  S.rev.done = true;
  g.accuracy = S.rev.accuracy[g.userColor];
  if (g.result) store.saveGame(toRecord(g));
  S.viewPly = g.moves.length ? 1 : 0;
  render();
}

// ───────────────────────── 평가 막대 ─────────────────────────
let lastEval = { fen: null, score: { cp: 0 } };
function updateEvalFrom(fen, r) {
  if (!r?.lines?.[0]) return;
  const turn = fen.split(' ')[1];
  lastEval = { fen, score: povScore(r.lines[0], turn, 'w') };
  renderEvalBar();
}
function renderEvalBar() {
  const bar = $('#evalbar');
  const show = S.mode !== 'setup' && S.mode !== 'review' && settings.evalBar;
  bar.classList.toggle('hidden', !show);
  if (!show) return;
  let score = lastEval.score;
  if (S.game) {
    const f = S.paused ? S.paused.fenAfter : fens(S.game)[shownPly()];
    if (lastEval.fen !== f) {
      const key = cacheKey(f, pastOf(S.game, shownPly()));
      if (cache.has(key)) cache.get(key).then((r) => { if (lastEval.fen !== f) updateEvalFrom(f, r); });
    }
  }
  let w = winPct(score);
  const c = S.game ? new Chess(fens(S.game)[shownPly()]) : null;
  if (c?.isCheckmate()) { w = c.turn() === 'w' ? 0 : 100; score = { mate: 0 }; }
  const flippedBoard = cg.state.orientation === 'black';
  bar.classList.toggle('flipped', flippedBoard);
  $('#evalbarFill').style.height = `${w}%`;
  const txt = score.mate === 0 ? '#' : fmtScore(score).replace('+', '');
  $('#evalbarText').textContent = txt.replace(/^-/, '');
  $('#evalbarText').className = 'evalbar-text ' + (w >= 50 ? 'white-adv' : 'black-adv');
}

// ───────────────────────── 렌더링 ─────────────────────────
const openingHtmlAt = (g, ply) => {
  const o = openingAt(fens(g).slice(0, ply + 1));
  return `<div class="opening">${o ? `<span class="eco">${esc(o.eco)}</span> ${esc(o.name)}` : '<span class="muted">오프닝</span>'}</div>`;
};

// 리뷰는 밝은 전용 화면을 쓴다
function syncMode() {
  const on = S.mode === 'review' && !$('#view-play').classList.contains('hidden');
  const was = document.body.classList.contains('review-on');
  document.body.classList.toggle('review-on', on);
  if (was && !on) { stopMoveSound(); endReviewTell(); endReviewShow(); cg.redrawAll(); }
}

function render() {
  if (!S.paused || S.viewPly != null) endTell();
  syncMode();
  if (S.mode === 'review') syncMate(null);
  if (S.mode === 'review') return renderReview(() => openingHtmlAt(S.game, S.game.moves.length));
  syncBoard();
  renderPanel();
  renderEvalBar();
}

// color 쪽이 ply수까지 실제로 잡은 기물. 기보로 세므로 승격이 있어도 정확하다
function taken(color, ply) {
  const count = { p: 0, n: 0, b: 0, r: 0, q: 0 };
  for (const m of S.game?.moves.slice(0, ply) ?? []) {
    if (m.color !== color || !m.san.includes('x')) continue;
    count[new Chess(m.fenBefore).get(m.uci.slice(2, 4))?.type ?? 'p']++;   // 빈 칸이면 앙파상
  }
  return count;
}
const takenScore = (count) => Object.entries(count).reduce((s, [t, n]) => s + n * VALUE[t], 0);

function capturedHtml(chess, color, count) {
  const opp = color === 'w' ? 'b' : 'w';
  let mat = 0;
  for (const row of chess.board()) for (const p of row) if (p) mat += (p.color === color ? 1 : -1) * VALUE[p.type];
  const names = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen' };
  const oc = opp === 'w' ? 'white' : 'black';
  let html = '';
  for (const t of ['p', 'n', 'b', 'r', 'q']) {
    const k = count[t];
    if (k) html += `<span class="cap-group">${`<piece class="${oc} ${names[t]}"></piece>`.repeat(k)}</span>`;
  }
  return html + (mat > 0 ? `<span class="mat d-only">+${mat}</span>` : '');
}

function renderBars(chess, ply = 0) {
  const g = S.game;
  const bottomColor = cg.state.orientation === 'white' ? 'w' : 'b';
  const topColor = bottomColor === 'w' ? 'b' : 'w';
  const info = (color) => {
    if (!g) return color === (S.setup.color === 'b' ? 'b' : 'w') ? { name: "It's Me", sub: '', me: true } : { name: opponent(S.setup.elo).name, sub: `(${S.setup.elo})`, bot: true };
    return color === g.userColor ? { name: "It's Me", sub: '', me: true } : { name: g.bot, sub: `(${g.elo})`, bot: true };
  };
  const bar = (el, color) => {
    const i = info(color), count = taken(color, ply), pt = takenScore(count);
    const turn = S.mode === 'playing' && chess.turn() === color;
    el.innerHTML = `<div class="avatar ${i.me ? 'me' : 'foe'}">${i.me ? me() : COACH}</div>
      <div class="pinfo"><div class="pname">${esc(i.name)} <span class="elo">${esc(i.sub)}</span>
      ${i.bot && S.thinking && turn ? `<span class="thinking">${g.style === 'human' && !foe?.ok ? '준비 중' : '생각 중'}<i>.</i><i>.</i><i>.</i></span>` : ''}</div>
      <div class="captured cg-wrap">${capturedHtml(chess, color, count)}</div></div>
      ${g ? `<div class="score m-only" aria-label="획득한 기물 점수 ${pt}점">획득 <b>${pt}점</b></div>` : ''}
      <div class="side-dot ${color === 'w' ? 'w' : 'b'} ${turn ? 'on' : ''}"></div>`;
  };
  bar($('#barTop'), topColor);
  bar($('#barBottom'), bottomColor);
}

function moveListHtml(moves, rvs, current) {
  let html = '<div class="movelist" id="movelist">';
  const startBlack = moves[0]?.color === 'b';
  for (let i = 0; i < moves.length; i++) {
    const m = moves[i];
    const n = Math.floor((i + (startBlack ? 1 : 0)) / 2) + 1;
    if (m.color === 'w' || i === 0) html += `<div class="mrow"><span class="mnum">${n}.</span>${m.color === 'b' ? '<span class="mv empty">…</span>' : ''}`;
    const rv = rvs?.[i];
    const ic = rv ? `<span class="micon" style="background:${CLASSES[rv.cls].color}" title="${CLASSES[rv.cls].ko}">${esc(CLASSES[rv.cls].icon.replace('👍', '!').replace('📖', '≡'))}</span>` : '';
    html += `<button class="mv ${current === i + 1 ? 'cur' : ''}" data-ply="${i + 1}">${ic}${esc(m.san)}</button>`;
    if (m.color === 'b' || i === moves.length - 1) html += '</div>';
  }
  return html + '</div>';
}

function navHtml() {
  return `<div class="navbar">
    <button data-nav="first" title="처음">⏮</button><button data-nav="prev" title="이전">◀</button>
    <button data-nav="next" title="다음">▶</button><button data-nav="last" title="마지막">⏭</button></div>`;
}

function coachCardHtml() {
  const m = S.coachMsg;
  if (!m) return '';
  const cls = (rv) => CLASSES[rv.cls];
  if (m.kind === 'thinking') return `<div class="coach"><div class="coach-ava">${COACH}</div><div class="coach-body"><p class="muted">수를 분석하는 중…</p></div></div>`;
  if (m.kind === 'start') return `<div class="coach"><div class="coach-ava">${COACH}</div><div class="coach-body"><p>${S.game.coach && settings.feedback !== 'off'
    ? `대국을 시작합니다. <b>${{ blunder: '블런더', mistake: '실수 이상', inaccuracy: '부정확한 수 이상' }[settings.feedback]}</b>를 두면 바로 멈추고 이유를 알려드릴게요.`
    : '코치 없이 대국합니다. 끝난 뒤 게임 리뷰로 확인해 보세요.'}</p></div></div>`;
  if (m.kind === 'off') return `<div class="coach"><div class="coach-ava">${COACH}</div><div class="coach-body coach-row"><p>코칭을 껐어요. 이제 멈추지 않고 진행합니다.</p><button class="btn sm" data-act="coachOn">다시 켜기</button></div></div>`;
  if (m.kind === 'on') return `<div class="coach"><div class="coach-ava">${COACH}</div><div class="coach-body"><p>코칭을 다시 켰어요. 다음 수부터 알려드릴게요.</p></div></div>`;
  if (m.kind === 'fail') return `<div class="coach"><div class="coach-ava">${COACH}</div><div class="coach-body"><p>이번 수는 코치가 확인하지 못했어요. 대국은 그대로 이어집니다.</p></div></div>`;
  if (m.kind === 'retry') return `<div class="coach"><div class="coach-ava">${COACH}</div><div class="coach-body"><p>좋아요, 다시 생각해 보세요. 막히면 <b>힌트</b>를 눌러보세요.</p></div></div>`;
  if (m.kind === 'hint') return `<div class="coach"><div class="coach-ava">💡</div><div class="coach-body"><p>${esc(m.text)}</p></div></div>`;
  if (m.kind === 'ok') {
    const c = cls(m.rv);
    const praise = { book: '이론에 나오는 수입니다.', best: '최선의 수입니다!', excellent: '훌륭한 수예요.', good: '괜찮은 수입니다.',
      inaccuracy: `조금 아쉬운 수예요. ${josa(m.rv.bestSan, '이', '가')} 더 좋았습니다.`, mistake: `실수예요. ${josa(m.rv.bestSan, '이', '가')} 더 좋았습니다.`, blunder: `큰 실수예요. ${josa(m.rv.bestSan, '이', '가')} 더 좋았습니다.` }[m.rv.cls];
    return `<div class="coach small"><span class="badge" style="background:${c.color}">${esc(c.icon.replace('👍', '!').replace('📖', '≡'))}</span><p><b>${esc(m.rv.san)}</b> · ${esc(c.ko)} — ${esc(praise)}</p></div>`;
  }
  if (m.kind === 'bad') {
    const rv = m.rv, c = cls(rv), tell = S.tell;
    return `<div class="coach bad${tell ? ' telling' : ''}" style="--cc:${c.color}">
      <div class="coach-head"><span class="badge" style="background:${c.color}">${esc(c.icon)}</span>
        <b>${esc(rv.san)}</b>${josa(rv.san, '은', '는').slice(rv.san.length)} <b style="color:${c.color}">${esc(c.ko)}</b>입니다<button class="btn sm m-only coach-off" data-act="coachOff">코칭 끄기</button></div>
      <div class="coach-actions">
        <button class="btn primary" data-act="retry">↺ 다시 두기<kbd>3</kbd></button>
        <button class="btn tell" data-act="${tell?.on ? 'tellStop' : 'tell'}">${!tell ? '🔊 쉬운 설명 듣기' : tell.on ? '■ 그만 듣기' : '🔊 다시 듣기'}<kbd>5</kbd></button>
        <button class="btn m-only" data-act="toggleView">${S.pausedView === 'mine' ? '👁 상대 대응' : '👁 최선수'}</button>
      </div>
      ${tell ? `<div class="tell-nav">
        <button class="btn" data-act="tellPrev" aria-label="이전 설명" ${tell.i === 0 ? 'disabled' : ''}>◀</button>
        <span class="tell-step">${tell.i + 1} / ${tell.scenes.length}</span>
        <button class="btn" data-act="tellNext" aria-label="다음 설명" ${tell.i === tell.scenes.length - 1 ? 'disabled' : ''}>▶</button></div>` : ''}
      <div class="viewtoggle d-only">
        <button data-pv="mine" class="${S.pausedView === 'mine' ? 'on' : ''}">내 수 vs 최선수<kbd>1</kbd></button>
        <button data-pv="reply" class="${S.pausedView === 'reply' ? 'on' : ''}">상대의 대응 보기<kbd>2</kbd></button>
      </div>
      ${tell ? `<div class="coach-scroll tell-text"><p>${esc(tell.scenes[tell.i].text)}</p></div></div>` : `<div class="coach-scroll">
        <div class="m-only view-note">${S.pausedView === 'mine' ? '보드: <b class="red">빨강</b>=내 수, <b class="green">초록</b>=최선수 (판에서 바로 다른 수를 둬도 돼요)' : '보드: <b class="red">빨강</b>=상대의 응징 수'}</div>
        <ul class="reasons">${rv.reasons.map((r) => `<li>${esc(r)}</li>`).join('')}</ul>
        <div class="bestbox"><span class="arrow-key green"></span>더 나은 수: <b>${esc(rv.bestSan)}</b><div class="line">${esc(rv.bestLine)}</div></div>
      </div></div>`}`;
  }
  return '';
}

function renderPanel() {
  const p = $('#panel');
  if (S.mode === 'setup') return renderSetup(p);
  const g = S.game;
  const openingHtml = openingHtmlAt(g, shownPly());
  const over = S.mode === 'over';
  const rvs = g.moves.map((m) => m.rv);
  p.className = `panel mode-${S.mode}${S.paused && S.viewPly == null ? ' is-paused' : ''}`;
  p.innerHTML = `
    <div class="panel-head"><span>♟ ${esc(g.bot)} (${g.elo})과 대국</span>${g.coach ? '<span class="chip">코치 ON</span>' : ''}</div>
    ${openingHtml}
    ${over ? `<div class="result-card"><div class="rtitle">${esc(g.resultText)}</div><div class="rsub">${esc(g.result)}</div>
      <div class="row"><button class="btn primary" data-act="review">📊 게임 리뷰<kbd>Enter</kbd></button><button class="btn" data-act="new">새 게임</button></div></div>` : coachCardHtml()}
    ${moveListHtml(g.moves, rvs, shownPly())}
    ${navHtml()}
    ${over ? '' : `<div class="controls">
      <button class="btn" data-act="hint" ${!isUserTurn() || S.paused ? 'disabled' : ''}>💡 힌트<kbd>4</kbd></button>
      <button class="btn" data-act="undo" ${S.thinking || S.analyzing ? 'disabled' : ''}>↶ 무르기<kbd>U</kbd></button>
      <button class="btn" data-act="flip">⇅ 뒤집기<kbd>F</kbd></button>
      <button class="btn danger" data-act="resign">🏳 기권</button></div>`}
    ${S.viewPly != null && !over ? '<div class="viewing">과거 포지션을 보는 중입니다. <button class="link" data-nav="last">현재로 돌아가기</button></div>' : ''}`;
  scrollMoves();
}

function renderSetup(p) {
  p.className = 'panel mode-setup';
  const su = S.setup;
  const cur = current;
  p.innerHTML = `
    <div class="panel-head"><span class="with-coach">${COACH}체스 티처와 한판 승부!</span><button class="btn primary sm m-only" data-act="start">체스 시작</button></div>
    ${cur ? `<div class="resume"><span>진행 중인 대국이 있습니다 (${esc(cur.bot)} ${cur.elo}, ${cur.moves.length}수)</span><button class="btn primary sm" data-act="resume">이어하기</button></div>` : ''}
    <div class="sect-title">상대 난이도 (ELO)</div>
    <div class="bots">${HUMANS.map((b) => `<button class="bot ${b.elo === su.elo ? 'sel' : ''}" data-elo="${b.elo}"><b>${b.elo}</b><span>${esc(b.name)}</span></button>`).join('')}</div>
    <div class="elo-slider"><input type="range" min="${HUMAN_RANGE[0]}" max="${HUMAN_RANGE[1]}" step="50" value="${su.elo}" id="eloRange" /><b id="eloVal">${su.elo}</b></div>
    <p class="muted bot-desc" id="botDesc">${esc(opponent(su.elo).name)} — ${esc(opponent(su.elo).desc)}</p>
    <div class="sect-title">내 기물 색</div>
    <div class="seg">${[['w', '백 ♔'], ['r', '랜덤'], ['b', '흑 ♚']].map(([v, l]) => `<button data-color="${v}" class="${su.color === v ? 'on' : ''}">${l}</button>`).join('')}</div>
    <label class="toggle"><input type="checkbox" id="coachToggle" ${su.coach ? 'checked' : ''}/> <span>실시간 코치 (잘못 둔 수를 바로 알려줌)</span></label>
    <p class="muted small">실시간 티칭 가이드 기준: <b>${{ off: '끔', blunder: '블런더만', mistake: '실수 이상', inaccuracy: '부정확한 수 이상' }[settings.feedback]}</b> · <a href="#" data-goto="settings">설정에서 변경</a></p>
    <button class="btn primary big d-only" data-act="start">대국 시작</button>`;
}

function scrollMoves() {
  const ml = $('#movelist');
  if (!ml) return;
  const cur = ml.querySelector('.cur');
  if (cur) { // 기보 안에서만 스크롤 (scrollIntoView는 화면 전체를 밀어 올릴 수 있다)
    const c = cur.getBoundingClientRect(), m = ml.getBoundingClientRect();
    if (c.top < m.top) ml.scrollTop -= m.top - c.top; else if (c.bottom > m.bottom) ml.scrollTop += c.bottom - m.bottom;
  }
  else ml.scrollTop = ml.scrollHeight;
}

// ───────────────────────── 기록 / 설정 화면 ─────────────────────────
function renderHistory() {
  const games = store.loadGames();
  const el = $('#view-history');
  el.innerHTML = `<div class="page"><h2>대국 기록</h2>
    ${games.length ? '' : '<p class="muted">아직 저장된 대국이 없습니다.</p>'}
    <div class="glist">${games.map((g) => {
      const won = (g.result === '1-0' && g.userColor === 'w') || (g.result === '0-1' && g.userColor === 'b');
      const draw = g.result === '1/2-1/2';
      return `<div class="gcard">
        <div class="gres ${won ? 'win' : draw ? 'draw' : 'loss'}">${won ? '승' : draw ? '무' : '패'}</div>
        <div class="ginfo"><b>${esc(g.bot)} (${g.elo})</b> · ${g.userColor === 'w' ? '백' : '흑'} · ${Math.ceil(g.moves.length / 2)}수
          <div class="muted small">${new Date(g.date).toLocaleString('ko-KR')} · ${esc(g.resultText)}${g.accuracy != null ? ` · 정확도 ${g.accuracy.toFixed(1)}` : ''}${g.hints ? ` · 힌트 ${g.hints}` : ''}${g.undos ? ` · 무르기 ${g.undos}` : ''}</div></div>
        <div class="gact"><button class="btn sm primary" data-review="${g.id}">리뷰</button>
          <button class="btn sm" data-copy="${g.id}">PGN 복사</button><button class="btn sm" data-dl="${g.id}">PGN 저장</button>
          <button class="btn sm danger" data-del="${g.id}">삭제</button></div></div>`;
    }).join('')}</div></div>`;
}

const PRIVACY_URL = 'https://waterrock79.github.io/chessteacher-privacy.html';   // Play Console에 등록한 주소와 같아야 한다
const SOURCE_URL = 'https://github.com/waterrock79/chess-teacher-app';
const LICENSES = [
  // 이름, 라이선스, 전문 파일
  ['체스티처', 'GNU AGPL 3.0', 'licenses/agpl-3.0.txt'],
  ['Maia-2 · maia2-onnx · ONNX Runtime Web', 'MIT', 'human/LICENSE.txt'],
  ['akimbo (코치 엔진)', 'MIT', 'coach/LICENSE.txt'],
  ['chess.js', 'BSD 2-Clause', 'licenses/chess.js.txt'],
  ['chess-openings', 'WTFPL', 'licenses/chess-openings.txt'],
  ['Capacitor', 'MIT', 'licenses/capacitor.txt'],
  ['AndroidX', 'Apache 2.0', 'licenses/apache-2.0.txt'],
];
const licenseHtml = (list) => list.map(([name, kind, file]) => `<details class="lic" data-file="${file}"><summary><b>${name}</b> <span class="muted">${kind}</span></summary><pre>불러오는 중…</pre></details>`).join('');
// 펼칠 때 전문을 읽어 온다 (toggle은 위로 전달되지 않아 capture로 받는다)
document.addEventListener('toggle', async (e) => {
  const d = e.target;
  if (!d.matches?.('details.lic') || !d.open || d.dataset.ok) return;
  const pre = $('pre', d);
  try { const r = await fetch(d.dataset.file); if (!r.ok) throw new Error(r.status); pre.textContent = await r.text(); d.dataset.ok = 1; }
  catch { pre.textContent = '전문을 불러오지 못했습니다. 접었다가 다시 펼쳐 주세요.'; }
}, true);

function renderSettings() {
  const el = $('#view-settings'), top = el.scrollTop, wTop = window.scrollY;
  const opt = (name, val, label) => `<label class="radio"><input type="radio" name="${name}" value="${val}" ${settings[name] === val ? 'checked' : ''}/> ${label}</label>`;
  el.innerHTML = `<div class="page"><h2>설정</h2>
    <section class="setgroup"><h3>실시간 티칭 가이드 기준</h3>
      <p class="muted small">이 등급 이상의 수를 두면 게임을 멈추고 이유와 더 나은 수를 알려줍니다.</p>
      ${opt('feedback', 'inaccuracy', '부정확한 수 이상 (승률 5% 이상 손해) — 꼼꼼하게')}
      ${opt('feedback', 'mistake', '실수 이상 (승률 10% 이상 손해) — 추천')}
      ${opt('feedback', 'blunder', '블런더만 (승률 20% 이상 손해)')}
      ${opt('feedback', 'off', '끄기 (리뷰에서만 확인)')}</section>
    <section class="setgroup"><h3>분석 정확도</h3>
      <p class="muted small">높을수록 판정이 정확하지만 휴대폰에서는 느릴 수 있습니다.</p>
      ${opt('strength', 'fast', '빠름 (깊이 10)')}${opt('strength', 'normal', '보통 (깊이 12)')}${opt('strength', 'deep', '정확 (깊이 14)')}</section>
    <section class="setgroup"><h3>체스 두는 소리</h3>
      <p class="muted small">누르면 이동, 잡기, 체크 소리를 차례로 들려줍니다.</p>
      <div class="snd-list">${[...SOUND_TYPES, ['off', '소리 끔', '기물을 움직여도 소리가 나지 않아요']].map(([k, name, desc]) => {
        const on = k === (settings.sound ? settings.soundType : 'off');
        return `<button class="snd ${on ? 'on' : ''}" data-snd="${k}" aria-pressed="${on}"><i></i><div><b>${name}</b><span>${desc}</span></div></button>`; }).join('')}</div>
      <h4>잡기·체크 효과</h4>
      <p class="muted small">누르면 잡기, 체크 효과를 차례로 들려줍니다. 마음에 드는 것을 고르세요.</p>
      <div class="snd-list">${FX_TYPES.map(([k, name, desc]) => `<button class="snd ${k === settings.fx ? 'on' : ''}" data-fx="${k}" aria-pressed="${k === settings.fx}" ${settings.sound ? '' : 'disabled'}><i></i><div><b>${name}</b><span>${desc}</span></div></button>`).join('')}</div>
      <div class="snd-try">${[['이동', 'N'], ['잡기', 'x'], ['체크', '+']].map(([l, v]) => `<button class="btn" data-try="${v}" ${settings.sound ? '' : 'disabled'}>${l} 듣기</button>`).join('')}</div>
      <div class="snd-try">${[['호루라기', 'whistle'], ['체크메이트', 'mate']].map(([l, v]) => `<button class="btn" data-try="${v}" ${settings.sound ? '' : 'disabled'}>${l} 듣기</button>`).join('')}</div></section>
    <section class="setgroup"><h3>화면</h3>
      <label class="toggle"><input type="checkbox" name="evalBar" ${settings.evalBar ? 'checked' : ''}/> <span>대국 중 평가 막대 표시</span></label>
      <label class="toggle"><input type="checkbox" name="sound" ${settings.sound ? 'checked' : ''}/> <span>효과음</span></label>
      <div class="themes">${['light', 'green', 'brown', 'blue', 'gray'].map((t) => `<button class="theme-sw t-${t} ${settings.theme === t ? 'on' : ''}" data-theme="${t}" title="${t}"></button>`).join('')}</div></section>
    <section class="setgroup"><h3>단축키 (PC)</h3>
      <table class="keys">
        <tr><td><kbd>3</kbd></td><td>다시 두기</td><td><kbd>5</kbd></td><td>쉬운 설명 듣기</td></tr>
        <tr><td><kbd>1</kbd></td><td>내 수 vs 최선수</td><td><kbd>2</kbd></td><td>상대의 대응 보기</td></tr>
        <tr><td><kbd>V</kbd></td><td>보기 전환</td><td><kbd>4</kbd></td><td>힌트</td></tr>
        <tr><td><kbd>U</kbd> <kbd>Backspace</kbd></td><td>무르기</td><td><kbd>F</kbd></td><td>보드 뒤집기</td></tr>
        <tr><td><kbd>←</kbd> <kbd>→</kbd></td><td>이전/다음 수</td><td><kbd>↑</kbd> <kbd>↓</kbd></td><td>처음/현재</td></tr>
        <tr><td><kbd>1</kbd> <kbd>2</kbd> <kbd>4</kbd></td><td>(리뷰) 최선수 전환·대응·힌트</td><td></td><td></td></tr>
        <tr><td><kbd>N</kbd></td><td>(리뷰) 다음 실수</td><td><kbd>Enter</kbd></td><td>(대국 종료) 게임 리뷰</td></tr>
      </table></section>
    <section class="setgroup"><h3>데이터</h3>
      <button class="btn danger sm" data-act="wipe">모든 대국 기록 삭제</button></section>
    <section class="setgroup about"><h3>앱 정보</h3>
      <p><a href="${PRIVACY_URL}" target="_blank" rel="noopener">개인정보처리방침</a></p>
      <p><a href="${SOURCE_URL}" target="_blank" rel="noopener">소스 코드</a></p>
      <h4>라이선스</h4>
      <p class="small">체스티처 Copyright © 2026–2027 waterrock79<br>이 앱은 자유 소프트웨어이며, GNU AGPL 버전 3에 따라 사용하고 고치고 다시 배포할 수 있습니다. 어떠한 보증도 하지 않습니다.</p>
      ${licenseHtml(LICENSES.slice(0, 1))}
      <p class="muted small">함께 쓰인 것 (누르면 전문을 볼 수 있습니다)</p>
      ${licenseHtml(LICENSES.slice(1))}
      <p class="muted small">설명 음성: AI 합성 음성 (Supertonic 3) · 초반 수순 자료: Lichess 공개 대국 (CC0) · 모든 분석은 이 기기 안에서 오프라인으로 실행됩니다.</p></section>
  </div>`;
  el.scrollTop = top; window.scrollTo(0, wTop);
}

function applyTheme() { document.body.dataset.theme = settings.theme; }

// ───────────────────────── 이벤트 ─────────────────────────
function navigate(where, to) {
  if (!S.game) return;
  const max = S.game.moves.length;
  let ply = shownPly();
  if (where === 'first') ply = 0;
  else if (where === 'prev') ply = Math.max(0, ply - 1);
  else if (where === 'next') ply = Math.min(max, ply + 1);
  else if (where === 'last') ply = max;
  else ply = Math.max(0, Math.min(max, Number(to ?? where)));
  if (S.mode === 'review') {
    if (S.rev.done) reviewGo(ply, (where === 'next' && ply !== shownPly()) || where === 'mistake', where === 'prev');
    return;
  }
  const from = shownPly();
  S.viewPly = ply === max ? null : ply;
  if (S.paused && S.viewPly == null) S.pausedView = 'mine';
  if (ply > from) { if (where === 'next') moveSound(S.game.moves[ply - 1].san, settings, Math.max(0, MOVE_MS - 20) / 1000); }
  render();
}

document.addEventListener('click', async (e) => {
  const t = e.target.closest('button, a, svg.graph');
  if (!t) return;
  const d = t.dataset;
  if (t.blur) t.blur();
  if (t.matches('svg.graph')) {
    const r = t.getBoundingClientRect();
    // 실수 점 가까이를 누르면 그 수로 간다 (손가락으로 정확히 맞히기 어려우므로)
    const near = [...t.parentElement.querySelectorAll('[data-dot]')].map((el) => { const q = el.getBoundingClientRect(); return [Math.abs(q.left + q.width / 2 - e.clientX), el.dataset.dot]; }).sort((a, b) => a[0] - b[0])[0];
    navigate(near?.[0] <= 14 ? near[1] : Math.round(((e.clientX - r.left) / r.width) * Number(t.dataset.n)));
    return;
  }
  if (d.rv) return reviewAct(d.rv);
  if (d.snd) { // 소리 고르기: 이동·잡기·체크를 차례로 들려준다
    settings.sound = d.snd !== 'off';
    if (settings.sound) settings.soundType = d.snd;
    store.saveSettings(settings); renderSettings();
    stopMateSound(); return moveSound(['N', 'x', '+'], settings);
  }
  if (d.fx) { // 잡기·체크 효과 고르기
    settings.fx = d.fx; store.saveSettings(settings); renderSettings();
    stopMateSound(); return moveSound(['x', '+'], settings);
  }
  if (d.try) {
    stopMoveSound(); stopMateSound();
    if (d.try === 'whistle') return sound('warn', settings.sound);
    if (d.try === 'mate') return mateSound(true, settings.sound);
    return moveSound(d.try, settings);
  }
  if (d.view) return showView(d.view);
  if (d.goto) { e.preventDefault(); return showView(d.goto); }
  if (d.elo) { S.setup.elo = Number(d.elo); syncBoard(); return renderPanel(); }
  if (d.color) { S.setup.color = d.color; syncBoard(); return renderPanel(); }
  if (d.nav) return navigate(d.nav);
  if (d.ply) return navigate(d.ply);
  if (d.pv) { endTell(); S.pausedView = d.pv; S.viewPly = null; return render(); }
  if (d.theme) { settings.theme = d.theme; store.saveSettings(settings); applyTheme(); return renderSettings(); }
  if (d.review) { const g = store.loadGames().find((x) => x.id === d.review); if (g) { showView('play'); startReview(fromRecord(g)); } return; }
  if (d.copy) { const g = store.loadGames().find((x) => x.id === d.copy); await navigator.clipboard?.writeText(g.pgn).catch(() => {}); return toast('PGN을 복사했습니다.'); }
  if (d.dl) { const g = store.loadGames().find((x) => x.id === d.dl); return downloadPgn(g); }
  if (d.del) { if (confirm('이 대국을 삭제할까요?')) { store.deleteGame(d.del); renderHistory(); } return; }
  switch (d.act) {
    case 'start': return startGame();
    case 'resume': return resumeGame();
    case 'retry': return retry();
    case 'toggleView': endTell(); S.pausedView = S.pausedView === 'mine' ? 'reply' : 'mine'; S.viewPly = null; return render();
    case 'tell': return startTell();
    case 'tellStop': endTell(); return render();
    case 'tellPrev': return S.tell && tellScene(S.tell.i - 1);
    case 'tellNext': return S.tell && tellScene(S.tell.i + 1);
    case 'coachOff': return coachOff();
    case 'coachOn': return coachOn();
    case 'hint': return hint();
    case 'undo': return undo();
    case 'flip': S.flipped = !S.flipped; return render();
    case 'resign': return resign();
    case 'review': return startReview(S.game);
    case 'new': S.token++; S.mode = 'setup'; S.game = null; S.rev = null; S.viewPly = null; S.coachMsg = null; current = store.loadCurrent(); return render();
    case 'keymoves': {
      const R = S.rev; if (!R?.done) return;
      const from = shownPly();
      const idx = R.moves.findIndex((rv, i) => i + 1 > from && S.game.moves[i].color === S.game.userColor && BAD.includes(rv.cls));
      return idx >= 0 ? navigate('mistake', idx + 1) : toast('이후에 실수가 없습니다.');
    }
    case 'wipe': if (confirm('모든 대국 기록을 삭제할까요? 되돌릴 수 없습니다.')) { store.wipeGames(); toast('삭제했습니다.'); } return;
  }
});

document.addEventListener('input', (e) => {
  const t = e.target;
  if (t.id === 'eloRange') {
    S.setup.elo = Number(t.value);
    $('#eloVal').textContent = t.value;
    const b = opponent(S.setup.elo);
    $('#botDesc').textContent = `${b.name} — ${b.desc}`;
    document.querySelectorAll('.bot').forEach((el) => el.classList.toggle('sel', Number(el.dataset.elo) === S.setup.elo));
    renderBars(new Chess());
  }
  if (t.id === 'coachToggle') S.setup.coach = t.checked;
  if (t.closest('#view-settings')) {
    if (t.type === 'radio') settings[t.name] = t.value;
    if (t.type === 'checkbox') settings[t.name] = t.checked;
    store.saveSettings(settings);
    if (t.name === 'sound') renderSettings();
    renderEvalBar();
  }
});

const KEYS = {
  ArrowLeft: () => navigate('prev'), ArrowRight: () => navigate('next'),
  ArrowUp: () => navigate('first'), ArrowDown: () => navigate('last'),
  3: () => S.paused && retry(),
  Enter: () => (S.mode === 'over' ? startReview(S.game) : null),
  1: () => { if (S.mode === 'review') reviewAct('swap'); else if (S.paused) { endTell(); S.pausedView = 'mine'; S.viewPly = null; render(); } },
  2: () => { if (S.mode === 'review') reviewAct('rep'); else if (S.paused) { endTell(); S.pausedView = 'reply'; S.viewPly = null; render(); } },
  v: () => { if (S.paused) { endTell(); S.pausedView = S.pausedView === 'mine' ? 'reply' : 'mine'; S.viewPly = null; render(); } },
  4: () => (S.mode === 'review' ? reviewAct('hint') : hint()),
  5: () => { if (S.mode === 'review') reviewAct('tell'); else if (S.tell?.on) { endTell(); render(); } else startTell(); },
  u: () => undo(), Backspace: () => undo(),
  f: () => { if (S.mode !== 'setup') { S.flipped = !S.flipped; render(); } },
  n: () => $('[data-act="keymoves"]')?.click(),
};
document.addEventListener('keydown', (e) => {
  if (e.target.matches?.('input, textarea, select') || e.ctrlKey || e.altKey || e.metaKey) return;
  if ($('#view-play').classList.contains('hidden') || !$('#promo').classList.contains('hidden')) return;
  // 한글 입력 상태에서도 동작하도록 물리 키(code) 기준
  const c = e.code || '';
  const k = c.startsWith('Key') ? c.slice(3).toLowerCase() : c.startsWith('Digit') ? c.slice(5) : c.startsWith('Numpad') && /\d$/.test(c) ? c.slice(-1)
    : c === 'Space' ? ' ' : c === 'NumpadEnter' ? 'Enter' : (e.key.length === 1 ? e.key.toLowerCase() : e.key);
  const fn = KEYS[k];
  if (!fn) return;
  e.preventDefault(); // 포커스된 버튼이 Enter/Space로 한 번 더 눌리는 것 방지
  fn();
});


function showView(v) {
  document.querySelectorAll('.nav-btn[data-view]').forEach((b) => b.classList.toggle('active', b.dataset.view === v));
  for (const name of ['play', 'history', 'settings']) $(`#view-${name}`).classList.toggle('hidden', name !== v);
  if (v === 'history') renderHistory();
  if (v === 'settings') renderSettings();
  if (v === 'play') { render(); if (S.mode !== 'review') cg.redrawAll(); }
  else { endTell(); stopMoveSound(); endMateShow(); syncMode(); }
}

function downloadPgn(g) {
  // 안드로이드 앱 안에서는 파일 내려받기가 되지 않아 공유 창으로 보낸다
  if (Capacitor.isNativePlatform()) return Share.share({ title: 'PGN', text: g.pgn }).catch(() => {});
  const blob = new Blob([g.pgn], { type: 'application/x-chess-pgn' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `chess-${g.date.slice(0, 10)}-${g.id}.pgn`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

function fromRecord(r) {
  const c = new Chess();
  const moves = r.moves.map((san) => {
    const fenBefore = c.fen();
    const mv = c.move(san);
    return { uci: mv.from + mv.to + (mv.promotion || ''), san: mv.san, fen: c.fen(), fenBefore, color: mv.color };
  });
  return { ...r, startFen: new Chess().fen(), moves };
}

function resumeGame() {
  const cur = store.loadCurrent();
  if (!cur) return;
  engines();
  if (cur.style === 'human') human();
  S.token++;
  S.game = cur;
  S.mode = 'playing'; S.viewPly = null; S.paused = null; S.rev = null;
  S.coachMsg = null;
  current = null;
  const { paused } = cur, last = cur.moves.at(-1);
  delete cur.paused;
  // 코치가 실수를 알려 멈춘 채로 꺼졌으면 그 화면부터 다시 보여준다
  if (paused && last?.uci === paused.uci && last.fenBefore === paused.fenBefore) {
    S.paused = paused; S.pausedView = 'mine'; S.coachMsg = { kind: 'bad', rv: paused };
    saveCurrent();
    return render();
  }
  store.clearCurrent();
  saveCurrent();
  // 코치가 살펴보는 도중에 꺼졌으면 그 수부터 다시 살펴본다
  if (cur.coach && settings.feedback !== 'off' && last?.color === cur.userColor && !last.rv && !isUserTurn()) {
    cur.moves.pop();
    S.pre = analyze(liveFen(), pastOf(cur));
    S.pre.catch(() => {});
    return playUserMove(last.uci);
  }
  if (chessAt(cur).isGameOver()) return endGame();
  if (isUserTurn()) userTurn(); else { render(); botTurn(); }
}

let toastTimer;
function toast(msg) {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.remove('hidden');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.add('hidden'), 2200);
}

// PWA 설치 버튼
let deferredPrompt;
window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); deferredPrompt = e; $('#installBtn').classList.remove('hidden'); });
$('#installBtn').addEventListener('click', async () => { if (!deferredPrompt) return; deferredPrompt.prompt(); await deferredPrompt.userChoice; deferredPrompt = null; $('#installBtn').classList.add('hidden'); });

// ───────────────────────── 시작 ─────────────────────────
let current = store.loadCurrent();
initReview(S, settings);
primeAudio();
applyTheme();
render();
window.__chessCoach = { S, settings, playUserMove, moveSound }; // 디버깅용

setTimeout(human, 800); // 첫 수를 기다리지 않게 상대를 미리 불러 둔다

// 새 버전이 설치되면 앱을 연 직후에 한해 바로 새 화면으로 바꾼다. 대국 중에는 건드리지 않는다.
if (navigator.serviceWorker?.controller) {
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (performance.now() < 15000 && S.mode === 'setup') location.reload();
  }, { once: true });
}
