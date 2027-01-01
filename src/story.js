// '쉬운 설명 듣기': 실수한 까닭을 칸 이름(e4, Nf3) 없이 쉬운 말로, 보드에 짚어 가며 한 장면씩 들려준다
import { VALUE } from './coach.js';
import { say, mateIn, missMate, missLine, lossTotal, topTwo } from './phrases.js';
import { Chess } from 'chess.js';

const arrow = (u, brush) => ({ orig: u.slice(0, 2), dest: u.slice(2, 4), brush });
const ring = (orig, brush) => ({ orig, brush });
// 잡힌 기물 하나 값과 같으면 그대로, 뒤이어 더 주고받으면 '이어지는 수까지'라고 알려준다
const loss = ({ lost: n, cap }) => {
  if (n < 1 || (n === 1 && cap.captured === 'p')) return [];
  return [n === VALUE[cap.captured] ? say('loss', n) : lossTotal(n)];
};

/**
 * 장면 목록: { lines, text, fen, last, shapes, best }
 * lines = 읽어 줄 문장들, fen = 그때 보여줄 판, best = 초록 화살표대로 바로 둘 수 있는 장면
 */
export function easyStory(rv, retry = true) {   // retry: 바로 다시 둘 수 있을 때만 '다시 한번 둬 볼까요?'로 맺는다
  const { why, fenBefore, fenAfter, uci, bestUci } = rv;
  const after = why?.after ?? [];
  const mine = [uci.slice(0, 2), uci.slice(2, 4)];
  const me = fenBefore.split(' ')[1];
  const reply = after[0];
  const scenes = [];
  const add = (lines, fen, last, shapes, best = false) => scenes.push({ lines, text: lines.join(' '), fen, last, shapes, best });
  // 방금 둔 수를 보여주는 첫 장면
  const first = (...lines) => add(lines, fenAfter, mine, [ring(mine[1], 'red')]);
  // 상대가 다음에 둘 수 (아직 두기 전 판 + 빨간 화살표)
  const next = (...lines) => add(lines, fenAfter, mine, reply ? [arrow(reply.uci, 'red')] : []);
  const cap = why?.cap;                       // 상대가 내 기물을 잡는 수
  const taking = (...lines) => {
    const prev = after[after.findIndex((s) => s.fen === cap.fen) - 1];
    add(lines, prev?.fen ?? fenAfter, prev ? [prev.move.from, prev.move.to] : mine, [arrow(cap.uci, 'red')]);
  };
  const start = new Chess(fenBefore);
  const moved = start.get(mine[0]).type, won = start.get(mine[1])?.type;   // won: 방금 내가 잡은 기물
  let lead = null;                            // 놓친 기회는 마지막 장면(더 좋은 수)에서 바로 말한다

  switch (why?.kind) {
    case 'mated': {
      first(say('mated'));
      next(mateIn(why.n));
      const end = after.find((s) => s.san.includes('#'));
      if (end) add([say('mateEnd')], end.fen, [end.move.from, end.move.to], [ring(new Chess(end.fen).findPiece({ type: 'k', color: me })[0], 'red')]);
      break;
    }
    case 'missMate': lead = [missMate(why.n)]; break;
    case 'hang':
      if (won) {
        first(say('won', moved, won));
        taking(say('wonTake', cap.move.piece), ...(VALUE[moved] > VALUE[won] ? [say('swap', won, moved)] : []), ...loss(why));
      } else {
        first(say('hang', moved));
        taking(say('hangTake', cap.move.piece), say('noBack'), ...loss(why));
      }
      break;
    case 'trade':
      first(say('trade', moved));
      taking(cap.move.piece !== 'k' && VALUE[cap.move.piece] < VALUE[cap.captured] ? say('tradeCheap', cap.move.piece, cap.captured) : say('tradeMore', cap.captured), ...loss(why));
      break;
    case 'fork':
      next(say('come', reply.move.piece));
      add([say('fork', ...topTwo(why.targets)), say(why.targets.some((p) => p.type === 'k') ? 'forkKing' : 'forkOne'), ...loss(why)],
        reply.fen, [reply.move.from, reply.move.to], why.targets.map((p) => arrow(reply.move.to + p.square, 'red')));
      break;
    case 'unguard':
      add([say('guard', moved, cap.captured)], fenBefore, undefined, [arrow(mine[0] + why.sq, 'blue')]);
      taking(say(new Chess(fenAfter).isAttacked(why.sq, me) ? 'guardWeak' : 'guardGone'), say('take', cap.move.piece, cap.captured), ...loss(why));
      break;
    case 'ignored':
      add([say('ignored', cap.captured)], fenBefore, undefined, [ring(why.sq, 'red'), arrow(cap.uci, 'red')]);
      taking(say('ignoredTake'), ...loss(why));
      break;
    case 'check':
      next(say('check'));
      taking(say('checkTake', cap.captured), ...loss(why));
      break;
    case 'later':
      next(say('come', reply.move.piece));
      taking(say('laterTake', cap.captured), ...loss(why));
      break;
    case 'capture': taking(say('take', cap.move.piece, cap.captured), ...loss(why)); break;
    case 'missCapture': lead = [say('missTake', why.piece), ...(why.free ? [say('missFree')] : [])]; break;
    case 'missFork': lead = [say('missFork', ...topTwo(why.targets))]; break;
    case 'missLine': lead = [missLine(why.points)]; break;
    case 'kingMove': first(say('kingMove'), say('kingOpen')); break;
    case 'castle': case 'queenOut': case 'kingPawn': case 'develop': first(say(why.kind)); break;
    default: if (reply) next(say('quiet'));
  }

  add([...(lead ?? betterMove(fenBefore, bestUci)), ...(retry ? [say('again')] : [])], fenBefore, undefined, [arrow(bestUci, 'green')], true);
  return scenes;
}

function betterMove(fen, uci) {
  const m = new Chess(fen).move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
  if (/[kq]/.test(m.flags)) return [say('betterCastle')];
  if (m.promotion) return [say('betterPromo', m.promotion)];
  return [m.captured ? say('betterTake', m.piece, m.captured) : say('better', m.piece), ...(m.san.includes('+') ? [say('betterCheck')] : [])];
}
