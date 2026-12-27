// '쉬운 설명 듣기'에서 말하는 문장 전부. scripts/make-voice.py가 여기 있는 문장을 모두 미리 녹음한다.
// 문장이나 말투를 고치면 녹음도 다시 만들어야 한다 (안 만들면 그 문장만 기기 음성으로 읽는다)
import { josa, PIECE_KO, VALUE } from './coach.js';

const ko = (t) => PIECE_KO[t];
const 이 = (t) => josa(ko(t), '이', '가');
const 은 = (t) => josa(ko(t), '은', '는');
const 을 = (t) => josa(ko(t), '을', '를');
const 으로 = (t) => josa(ko(t), '으로', '로');
const NUM = ['', '한', '두', '세', '네', '다섯', '여섯', '일곱', '여덟', '아홉', '열', '열한', '열두', '열세', '열네', '열다섯'];
const MAX = NUM.length - 1;

const A = ['p', 'n', 'b', 'r', 'q'], K = [...A, 'k'];
const N = NUM.map((_, i) => i).slice(1), N2 = N.slice(1, 9);
const MATE_MAX = 5, LINE_MAX = 9;   // 이보다 크면 숫자 없이 말한다
const each = (...lists) => lists.reduce((acc, l) => acc.flatMap((a) => l.map((x) => [...a, x])), [[]]);
const cheaper = each(A, A).filter(([a, b]) => VALUE[a] < VALUE[b]);
const ORDER = ['k', 'q', 'r', 'b', 'n'];
const pairs = each(ORDER, ORDER).filter(([a, b]) => ORDER.indexOf(a) <= ORDER.indexOf(b) && !(a === 'k' && b === 'k'));
const one = [[]];
const two = (a, b) => (a === b ? `${ko(a)} 두 개를` : `${josa(ko(a), '이랑', '랑')} ${을(b)}`);

// 이름: [문장, 넣을 수 있는 값들]
export const LINES = {
  mated: [() => '방금 이 수 때문에 내 킹이 위험해졌어요.', one],
  mateIn1: [() => '상대가 화살표처럼 두면 바로 체크메이트예요.', one],
  mateIn: [(n) => `상대가 화살표처럼 시작하면 ${NUM[n]} 번 만에 체크메이트를 당할 수 있어요.`, each(N2.filter((n) => n <= MATE_MAX))],
  mateFar: [() => '상대가 화살표처럼 시작하면 결국 체크메이트를 당하게 돼요.', one],
  mateEnd: [() => '그러면 이렇게 돼요. 킹이 도망갈 곳이 없어서 게임이 끝나 버려요.', one],
  hang: [(m) => `방금 옮긴 ${은(m)} 지켜 주는 기물이 하나도 없어요.`, each(K)],
  hangTake: [(by) => `그래서 상대 ${이(by)} 공짜로 잡아갈 수 있어요.`, each(K)],
  noBack: [() => '나는 되잡을 수도 없고요.', one],
  won: [(m, w) => `${으로(m)} ${을(w)} 잡은 건 좋은데 그 자리를 지켜 주는 기물이 없어요.`, each(K, A)],
  wonTake: [(by) => `그래서 상대 ${이(by)} 바로 되잡아 가요.`, each(K)],
  swap: [(w, m) => `결국 ${을(w)} 얻고 더 비싼 ${을(m)} 내준 셈이에요.`, cheaper],
  trade: [(m) => `방금 옮긴 ${은(m)} 상대가 잡을 수 있는 자리에 있어요.`, each(K)],
  tradeCheap: [(by, v) => `상대가 싼 ${으로(by)} 비싼 내 ${을(v)} 잡아요. 되잡아도 내가 손해예요.`, cheaper],
  tradeMore: [(v) => `상대가 내 ${을(v)} 잡고 서로 주고받다 보면 내가 더 많이 잃게 돼요.`, each(A)],
  come: [(by) => `이제 상대 ${이(by)} 화살표처럼 올 수 있어요.`, each(K)],
  fork: [(a, b) => `그러면 내 ${two(a, b)} 한꺼번에 노리게 돼요.`, pairs],
  forkKing: [() => '킹부터 피해야 하니까 다른 기물은 잃게 돼요.', one],
  forkOne: [() => '한 번에 하나만 피할 수 있으니까 나머지 하나는 잃게 돼요.', one],
  guard: [(m, v) => `방금 움직인 ${이(m)} 원래 이 ${을(v)} 지켜 주고 있었어요.`, each(A, A)],
  guardGone: [() => '그런데 자리를 떠나서 이제 지켜 줄 기물이 없어요.', one],
  guardWeak: [() => '그런데 자리를 떠나서 이제 지키는 힘이 모자라요.', one],
  take: [(by, v) => `그래서 상대 ${이(by)} 내 ${을(v)} 잡아갈 수 있어요.`, each(K, A)],
  ignored: [(v) => `사실 두기 전부터 내 ${이(v)} 공격받고 있었어요.`, each(A)],
  ignoredTake: [() => '그런데 그냥 두고 다른 수를 둬서 상대가 이렇게 잡아가요.', one],
  check: [() => '이제 상대가 화살표처럼 체크를 걸 수 있어요. 그럼 킹부터 지켜야 하니까 다른 건 할 틈이 없어요.', one],
  checkTake: [(v) => `그 틈에 상대가 내 ${을(v)} 잡아가요.`, each(A)],
  laterTake: [(v) => `그러면 조금 뒤에 내 ${을(v)} 지키지 못하고 잃게 돼요.`, each(A)],
  loss: [(n) => `폰으로 치면 ${NUM[n]} 개를 잃은 거나 마찬가지예요.`, [[3], [5], [9]]],
  lossTotal: [(n) => `앞으로 더 잃을 것까지 합치면 폰 ${NUM[n]} 개만큼 손해예요.`, each(N)],
  lossHuge: [() => '앞으로 더 잃을 것까지 합치면 정말 큰 손해예요.', one],
  missMate1: [() => '앗, 이길 수 있는 기회였어요! 초록색 화살표처럼 두면 바로 체크메이트예요.', one],
  missMate: [(n) => `앗, 이길 수 있는 기회였어요! 초록색 화살표처럼 시작하면 ${NUM[n]} 번 만에 체크메이트로 이겨요.`, each(N2.filter((n) => n <= MATE_MAX))],
  missMateFar: [() => '앗, 이길 수 있는 기회였어요! 초록색 화살표처럼 시작하면 체크메이트까지 갈 수 있어요.', one],
  missTake: [(v) => `상대 ${을(v)} 잡을 기회였는데 아깝게 놓쳤어요. 초록색 화살표처럼 두면 잡을 수 있어요.`, each(A)],
  missFree: [() => '게다가 상대는 되잡지도 못해요.', one],
  missFork: [(a, b) => `아까운 기회를 놓쳤어요. 초록색 화살표처럼 두면 상대 ${two(a, b)} 한꺼번에 노릴 수 있었어요.`, pairs],
  missLine: [(n) => `초록색 화살표처럼 시작하면 몇 수 뒤에 폰 ${NUM[n]} 개만큼 이득을 볼 수 있었어요.`, each(N2)],
  missBig: [() => '초록색 화살표처럼 시작하면 몇 수 뒤에 아주 큰 이득을 볼 수 있었어요.', one],
  kingMove: [() => '킹을 직접 움직여서 이제 캐슬링을 못 하게 됐어요. 캐슬링은 킹을 구석에 안전하게 숨기는 특별한 수예요.', one],
  kingOpen: [() => '킹이 가운데에 남아 있으면 공격받기 쉬워요.', one],
  castle: [() => '이 수도 나쁘지는 않지만 지금은 킹을 안전하게 숨기는 게 더 급했어요.', one],
  queenOut: [() => '퀸이 조금 일찍 나왔어요. 퀸은 제일 비싼 기물이라서 상대가 계속 쫓아다니면 도망만 다니게 돼요.', one],
  kingPawn: [() => '킹 앞에 있는 폰은 킹을 지켜 주는 벽이에요. 그 폰을 밀어서 벽에 틈이 생겼어요.', one],
  develop: [() => '아직 처음 자리에서 쉬고 있는 기물이 있어요. 초반에는 쉬는 기물부터 꺼내 주는 게 좋아요.', one],
  quiet: [() => '당장 기물을 잃지는 않아요. 하지만 상대가 화살표처럼 좋은 수를 둘 수 있어서 앞으로 조금 힘들어져요.', one],
  betterCastle: [() => '이럴 때는 초록색 화살표처럼 캐슬링을 하는 게 더 좋아요. 킹은 안전해지고 룩도 앞으로 나와요.', one],
  betterPromo: [(q) => `이럴 때는 폰을 끝까지 보내서 ${으로(q)} 바꾸는 게 더 좋아요.`, each(['q', 'r', 'b', 'n'])],
  betterTake: [(m, v) => `이럴 때는 ${으로(m)} 상대 ${을(v)} 잡는 게 더 좋아요.`, each(K, A)],
  better: [(m) => `이럴 때는 초록색 화살표처럼 ${을(m)} 움직이는 게 더 좋아요.`, each(K)],
  betterCheck: [() => '상대 킹한테 체크도 걸 수 있고요.', one],
  again: [() => '자, 이렇게 다시 한번 둬 볼까요?', one],
};

export const say = (name, ...args) => LINES[name][0](...args);
export const mateIn = (n) => (n === 1 ? say('mateIn1') : n <= MATE_MAX ? say('mateIn', n) : say('mateFar'));
export const missMate = (n) => (n === 1 ? say('missMate1') : n <= MATE_MAX ? say('missMate', n) : say('missMateFar'));
export const missLine = (n) => (n <= LINE_MAX ? say('missLine', n) : say('missBig'));
export const lossTotal = (n) => (n <= MAX ? say('lossTotal', n) : say('lossHuge'));
/** 한꺼번에 노리는 기물 중 가장 중요한 두 개 (나머지는 보드의 화살표로 보인다) */
export const topTwo = (targets) => targets.map((p) => p.type).sort((a, b) => ORDER.indexOf(a) - ORDER.indexOf(b)).slice(0, 2);

export const allLines = () => [...new Set(Object.values(LINES).flatMap(([f, args]) => args.map((a) => f(...a))))];
/** 녹음 파일에서 문장을 찾는 열쇠 */
export function lineKey(s) {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193) >>> 0;
  return h.toString(36);
}
