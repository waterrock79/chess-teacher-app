// 체스티처 체스판 (자체 제작). 기물 놓기와 움직임, 눌러서·끌어서 두기, 화살표와 표시를 맡는다
const FILES = 'abcdefgh';
const ROLES = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king' };
const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR';
const same = (a, b) => a && b && a.role === b.role && a.color === b.color;
const make = (tag, cls = '') => { const el = document.createElement(tag); el.className = cls; return el; };

function parse(fen) {
  const out = new Map();
  (fen === 'start' ? START : fen.split(' ')[0]).split('/').forEach((row, y) => {
    let x = 0;
    for (const ch of row) {
      if (ch >= '1' && ch <= '8') { x += +ch; continue; }
      out.set(FILES[x++] + (8 - y), { role: ROLES[ch.toLowerCase()], color: ch === ch.toLowerCase() ? 'black' : 'white' });
    }
  });
  return out;
}

export function Board(root, options) {
  const ms = options.animation?.enabled ? options.animation.duration : 0;
  const colors = options.drawable.brushes;
  const after = options.movable.events.after;
  const st = { orientation: 'white', pieces: new Map(), lastMove: undefined, check: false, turn: 'white', color: undefined, dests: new Map(), selected: null, stats: { dragged: false } };
  let shapes = [], drawn = [], drag = null, pen = null, fen = null;

  root.classList.add('cg-wrap');
  const board = make('cg-board'), marks = make('div'), men = make('div');
  root.replaceChildren(board);
  const arrows = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), badges = arrows.cloneNode();
  arrows.setAttribute('class', 'cg-shapes'); badges.setAttribute('class', 'cg-custom-svgs');
  for (const s of [arrows, badges]) s.setAttribute('viewBox', '0 0 800 800');
  const ranks = make('coords', 'ranks'), files = make('coords', 'files');
  board.append(marks, men);
  root.append(arrows, badges, ranks, files);
  const els = new Map();                          // 칸 → 기물 요소

  // ── 좌표 ──
  const xy = (sq) => { const x = FILES.indexOf(sq[0]), y = 8 - sq[1]; return st.orientation === 'white' ? [x, y] : [7 - x, 7 - y]; };
  const put = ([x, y]) => `translate(${x * 100}%, ${y * 100}%)`;
  function squareAt(e) {
    const r = board.getBoundingClientRect(), x = Math.floor((e.clientX - r.left) / r.width * 8), y = Math.floor((e.clientY - r.top) / r.height * 8);
    if (x < 0 || y < 0 || x > 7 || y > 7) return null;
    return st.orientation === 'white' ? FILES[x] + (8 - y) : FILES[7 - x] + (y + 1);
  }

  // ── 그리기 ──
  const seat = (el, sq) => { const p = xy(sq); el.style.transform = put(p); el.style.zIndex = 2 + p[1]; };   // 아래 줄일수록 앞에
  function layout(animate) {
    if (!animate) for (const el of els.values()) el.glide?.cancel();
    const want = new Map(st.pieces), left = new Map(), moves = [];
    for (const [sq, el] of els) { if (same(el.man, want.get(sq))) { want.delete(sq); seat(el, sq); } else left.set(sq, el); }
    const next = new Map([...els].filter(([sq]) => !left.has(sq)));
    // 사라진 자리와 새 자리를 같은 기물끼리, 가까운 것부터 짝지어 움직인다
    for (const [sq, man] of want) {
      const [tx, ty] = xy(sq);
      let from = null, best = Infinity, start = null;
      for (const [o, el] of left) if (same(el.man, man)) { const [x, y] = xy(o), d = (x - tx) ** 2 + (y - ty) ** 2; if (d < best) { best = d; from = o; } }
      let el;
      if (from) { el = left.get(from); left.delete(from); if (animate && ms) moves.push([el, xy(from), [tx, ty]]); }
      else {
        el = make('piece', `${man.color} ${man.role}`); el.man = man; men.append(el);
        // 승격: 폰이 있던 자리에서 새 기물이 미끄러져 온다
        const pawn = '18'.includes(sq[1]) && [...left].find(([o, p]) => p.man.role === 'pawn' && p.man.color === man.color && '27'.includes(o[1]) && Math.abs(o[1] - sq[1]) === 1 && Math.abs(xy(o)[0] - tx) < 2);
        if (pawn) { start = xy(pawn[0]); left.delete(pawn[0]); pawn[1].remove(); }
        if (start && animate && ms) moves.push([el, start, [tx, ty]]);
      }
      next.set(sq, el);
      seat(el, sq);
    }
    for (const [sq, el] of left) {
      if (animate && ms && next.has(sq)) { el.classList.add('fading'); setTimeout(() => el.remove(), ms); } else el.remove();
    }
    els.clear();
    for (const [sq, el] of next) els.set(sq, el);
    for (const [el, a, b] of moves) {
      el.glide?.cancel();
      el.classList.add('anim');
      const g = el.glide = el.animate([{ transform: put(a) }, { transform: put(b) }], { duration: ms, easing: 'cubic-bezier(.45,.05,.35,1)' });
      g.onfinish = g.oncancel = () => { if (el.glide === g) { el.glide = null; el.classList.remove('anim'); } };
    }
  }
  function paintMarks() {
    marks.replaceChildren();
    const add = (sq, cls) => { let el = [...marks.children].find((m) => m.sq === sq); if (!el) { el = make('square'); el.sq = sq; el.style.transform = put(xy(sq)); marks.append(el); } el.classList.add(...cls); };
    for (const sq of st.lastMove ?? []) add(sq, ['last-move']);
    if (st.check) for (const [sq, m] of st.pieces) if (m.role === 'king' && m.color === st.check) add(sq, ['check']);
    if (st.selected) { add(st.selected, ['selected']); for (const sq of st.dests.get(st.selected) ?? []) add(sq, st.pieces.has(sq) ? ['move-dest', 'oc'] : ['move-dest']); }
  }
  function paintCoords() {
    const up = st.orientation === 'white';
    ranks.innerHTML = [...FILES].map((_, i) => `<coord>${up ? 8 - i : i + 1}</coord>`).join('');
    files.innerHTML = [...FILES].map((_, i) => `<coord>${FILES[up ? i : 7 - i]}</coord>`).join('');
  }
  const mid = (sq) => xy(sq).map((v) => v * 100 + 50);
  function shapeSvg({ orig, dest, brush }) {
    const c = colors[brush].color, [x1, y1] = mid(orig);
    if (!dest || dest === orig) return `<circle cx="${x1}" cy="${y1}" r="46" fill="none" stroke="${c}" stroke-width="7"/>`;
    const [x2, y2] = mid(dest), len = Math.hypot(x2 - x1, y2 - y1), a = Math.atan2(y2 - y1, x2 - x1) * 180 / Math.PI;
    const w = 8.5, head = 46, wide = 32, tip = len + 2;
    return `<path transform="translate(${x1} ${y1}) rotate(${a})" fill="${c}" d="M0 ${-w}H${tip - head}V${-wide}L${tip} 0L${tip - head} ${wide}V${w}H0A${w} ${w} 0 0 1 0 ${-w}Z"/>`;
  }
  function paintShapes() {
    const all = [...shapes, ...drawn, ...(pen?.shape ? [pen.shape] : [])];
    arrows.innerHTML = all.filter((s) => s.brush).map(shapeSvg).join('');
    badges.innerHTML = all.filter((s) => s.customSvg).map((s) => { const [x, y] = xy(s.orig); return `<g transform="translate(${x * 100} ${y * 100})">${s.customSvg.html}</g>`; }).join('');
  }
  function redrawAll() { paintCoords(); layout(false); paintMarks(); paintShapes(); }

  // ── 두기 ──
  const mine = (sq) => st.color && st.pieces.get(sq)?.color === st.color;
  const can = (a, b) => !!a && !!b && !!st.dests.get(a)?.includes(b);
  function move(a, b, dragged) {
    const man = st.pieces.get(a);
    st.stats.dragged = dragged;
    st.selected = null;
    if (man.role === 'king' && Math.abs(FILES.indexOf(a[0]) - FILES.indexOf(b[0])) === 2) {   // 캐슬링: 룩도 함께
      const right = b > a, r = (right ? 'h' : 'a') + a[1], rook = st.pieces.get(r);
      if (rook) { st.pieces.delete(r); st.pieces.set((right ? 'f' : 'd') + a[1], rook); }
    }
    if (man.role === 'pawn' && a[0] !== b[0] && !st.pieces.has(b)) st.pieces.delete(b[0] + a[1]);   // 앙파상
    st.pieces.delete(a); st.pieces.set(b, man);
    st.lastMove = [a, b]; st.check = false; st.dests = new Map(); st.color = undefined;
    if (dragged) {                                // 손으로 놓은 기물은 미끄러지지 않고 그 자리에 놓인다
      const el = els.get(a), hit = els.get(b);
      els.delete(a); hit?.remove(); els.set(b, el); seat(el, b);
    }
    layout(true); paintMarks();
    after(a, b);
  }
  board.addEventListener('contextmenu', (e) => e.preventDefault());
  board.addEventListener('pointerdown', (e) => {
    const sq = squareAt(e);
    if (!sq || drag) return;
    if (e.button === 2) { pen = { from: sq, shape: { orig: sq, brush: 'green' } }; board.setPointerCapture(e.pointerId); return paintShapes(); }
    if (e.button) return;
    if (drawn.length) { drawn = []; paintShapes(); }
    if (can(st.selected, sq)) return move(st.selected, sq, false);
    if (!mine(sq)) { st.selected = null; return paintMarks(); }
    drag = { sq, el: els.get(sq), x: e.clientX, y: e.clientY, again: st.selected === sq, on: false };
    st.selected = sq;
    board.setPointerCapture(e.pointerId);
    paintMarks();
  });
  board.addEventListener('pointermove', (e) => {
    if (pen) { const sq = squareAt(e); pen.shape = { orig: pen.from, dest: sq ?? undefined, brush: 'green' }; return paintShapes(); }
    if (!drag) return;
    if (!drag.on) {
      if (Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 4) return;
      drag.on = true;
      drag.ghost = drag.el.cloneNode(); drag.ghost.classList.add('ghost'); men.prepend(drag.ghost);
      drag.el.classList.add('dragging');
    }
    const r = board.getBoundingClientRect(), s = r.width / 8;
    drag.el.style.transform = put([(e.clientX - r.left) / s - .5, (e.clientY - r.top) / s - .5]);
  });
  const release = (e, cancel) => {
    if (pen) {
      const s = pen.shape, i = drawn.findIndex((d) => d.orig === s.orig && d.dest === s.dest);
      if (!cancel) i < 0 ? drawn.push(s) : drawn.splice(i, 1);
      pen = null;
      return paintShapes();
    }
    if (!drag) return;
    const d = drag, to = cancel ? null : squareAt(e);
    drag = null;
    if (!d.on) { if (d.again) { st.selected = null; paintMarks(); } return; }
    d.ghost.remove(); d.el.classList.remove('dragging');
    if (els.get(d.sq) !== d.el) return;           // 끄는 동안 판이 바뀌었다
    if (can(d.sq, to)) return move(d.sq, to, true);
    seat(d.el, d.sq);
    st.selected = null; paintMarks();
  };
  board.addEventListener('pointerup', (e) => release(e, false));
  board.addEventListener('pointercancel', (e) => release(e, true));

  redrawAll();
  return {
    state: st,
    set(c) {
      const turned = c.orientation && c.orientation !== st.orientation;
      if (turned) st.orientation = c.orientation;
      if (c.fen && c.fen !== fen) { fen = c.fen; drawn = []; }
      if (c.fen) st.pieces = parse(c.fen);
      if ('lastMove' in c) st.lastMove = c.lastMove;
      if ('check' in c) st.check = c.check;
      if (c.movable) { st.color = c.movable.color; st.dests = c.movable.dests; }
      if (st.selected && !mine(st.selected)) st.selected = null;
      if (turned) paintCoords();
      board.classList.toggle('live', !!st.color);
      layout(!turned); paintMarks();
      if (turned) paintShapes();
    },
    setAutoShapes(list) { shapes = list; paintShapes(); },
    redrawAll,
  };
}
