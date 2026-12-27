// 리뷰 화면용 입체 기물 (자체 제작, viewBox 64x72)
const P = {
  p: '<path d="M23 34h18c0 11 4 17 9 23 3 5-1 10-18 10s-21-5-18-10c5-6 9-12 9-23z"/><circle cx="32" cy="23" r="13"/>',
  r: '<path d="M19 30h26l4 28c1 6-5 9-17 9s-18-3-17-9z"/><path d="M13 9c0-3 8-3 8 0v5h6V9c0-3 10-3 10 0v5h6V9c0-3 8-3 8 0v18c0 9-38 9-38 0z"/>',
  n: '<path d="M20 8c3-5 7-3 8 2 15-2 24 7 24 23v25c0 6-7 9-18 9s-18-3-17-9c1-7 7-10 8-17-5 3-13 4-17-1-3-4 0-8 4-12 4-5 5-13 8-20z"/>',
  b: '<path d="M20 48h24l6 11c2 5-6 8-18 8s-20-3-18-8z"/><path d="M32 12c12 7 19 17 17 28-1 8-8 12-17 12s-16-4-17-12c-2-11 5-21 17-28z"/><circle cx="32" cy="9" r="6"/>',
  q: '<path d="M19 40h26l5 19c1 5-7 8-18 8s-19-3-18-8z"/><path d="M8 17c-1-5 5-6 6-2l7 8 7-13c1-5 7-5 8 0l7 13 7-8c1-4 7-3 6 2L48 40c-3 7-29 7-32 0z"/>',
  k: '<path d="M20 44h24l5 15c1 5-6 8-17 8s-18-3-17-8z"/><path d="M28 2h8v6h6v8h-6v8h-8v-8h-6V8h6z"/><path d="M32 24c5-7 24-6 23 6-1 9-9 14-10 19H19c-1-5-9-10-10-19-1-12 18-13 23-6z"/>',
};
const D = { p: '<ellipse cx="27" cy="18" rx="4.5" ry="3.5"/>', r: '<path d="M20 34l-2 20" stroke-width="5"/>', n: '<path d="M41 17c5 5 6 12 6 22" stroke-width="4"/>', b: '<path d="M25 26c-4 5-5 10-4 15" stroke-width="5"/>', q: '<path d="M17 28l5 11" stroke-width="5"/>', k: '<path d="M17 28c-3 3 0 7 3 11" stroke-width="5"/>' };
const X = { p: '', r: '', n: '<circle cx="28" cy="22" r="2.6"/>', b: '<path d="M41 24l-9 13" stroke-width="4"/>', q: '<circle cx="32" cy="33" r="4"/>', k: '' };
let uid = 0;
export function art(type, color, box = '0 0 64 72') {
  const i = 'pc' + uid++;
  const [a, b, o, h] = color === 'w' ? ['#f4f8fb', '#c9d8e2', '#7f97a7', '#ffffff'] : ['#66667a', '#474757', '#2b2b37', '#9a9ab0'];
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${box}"><defs><clipPath id="${i}">${P[type]}</clipPath></defs><g fill="${a}" stroke="${o}" stroke-width="5" stroke-linejoin="round">${P[type]}</g><g fill="${a}">${P[type]}</g><g clip-path="url(#${i})"><path d="M41 0h30v72H8V60c28 4 36-12 33-60z" fill="${b}"/><g fill="${h}" stroke="${h}" stroke-linecap="round" stroke-width="0">${D[type]}</g></g><g fill="${o}" stroke="${o}" stroke-linecap="round" stroke-width="0">${X[type]}</g></svg>`;
}

/** 대국 판(chessground)과 잡은 기물에 같은 그림을 쓰도록 CSS로 넣는다 */
export function installPieces() {
  const names = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king' };
  const st = document.createElement('style');
  for (const [c, cn] of [['w', 'white'], ['b', 'black']]) for (const [t, tn] of Object.entries(names)) {
    st.textContent += `.cg-wrap piece.${cn}.${tn}{--art:url("data:image/svg+xml,${encodeURIComponent(art(t, c, '-4 -4 72 80'))}")}\n`;
  }
  document.head.append(st);
}
