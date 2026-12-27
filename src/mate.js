// 체크메이트 연출에서 대국 화면과 리뷰 화면이 함께 쓰는 부분 (모양과 움직임은 style.css)
export const mateHtml = (won) => (won
  ? '<b>체크메이트!</b><span>상대 왕을 쓰러뜨렸습니다. 멋진 승리!</span>'
  : '<b>체크메이트…</b><span>내 왕이 쓰러졌습니다. 다음 판에 설욕해요!</span>');

/** 쓰러질 왕의 칸, 왼쪽으로 넘어지는지, 문구를 아래쪽 절반에 둘지 */
export function matePose(chess, whiteBottom) {
  const king = chess.findPiece({ type: 'k', color: chess.turn() })[0];
  const file = king.charCodeAt(0) - 97;
  const x = whiteBottom ? file : 7 - file, row = whiteBottom ? 8 - king[1] : king[1] - 1;
  // 옆 칸이 빈 쪽으로, 둘 다 같으면 판 가운데 쪽으로 넘어진다
  const free = (dx) => { const f = file + (whiteBottom ? dx : -dx); return f >= 0 && f < 8 && !chess.get(String.fromCharCode(97 + f) + king[1]); };
  return { king, left: free(-1) === free(1) ? x > 3 : free(-1), low: row < 4 };   // low: 문구가 왕을 가리지 않게
}
