// akimbo(MIT, LICENSE.txt)를 UCI 글로 부리는 층. 워커(worker.js)와 시험(scripts/test-coach.mjs)이 함께 쓴다
// akimbo 의 점수는 크게 나온다. 사람 대국 208개 판에서 예전 엔진과 승률이 가장 비슷해지는 배율
const SCALE = 0.68;
globalThis.createAkimbo = async (bytes, post) => {
  const { instance } = await WebAssembly.instantiate(bytes, { env: { now: () => performance.now() } });
  const w = instance.exports, enc = new TextEncoder(), dec = new TextDecoder();
  w.init(16);
  const put = (s) => { const b = enc.encode(s).subarray(0, 32768); new Uint8Array(w.memory.buffer, w.input_ptr(), b.length).set(b); return b.length; };
  // 탐색을 짧게 끊고 잠깐씩 쉬어 그 사이에 온 stop 을 받는다
  const ch = new MessageChannel();
  let wake; ch.port1.onmessage = () => wake();
  const breath = () => new Promise((r) => { if (globalThis.setImmediate) return setImmediate(r); wake = r; ch.port2.postMessage(0); });
  let multipv = 1, stop = false;

  async function go(t) {
    const num = (k) => { const i = t.indexOf(k); return i < 0 ? null : Number(t[i + 1]); };
    const at = t.indexOf('searchmoves'), ms = num('movetime');
    stop = false;
    const n = w.start(put(at < 0 ? '' : t.slice(at + 1).join(' ')));
    if (!n) return post('bestmove (none)');
    let best = '';
    const max = Math.min(num('depth') ?? 60, 60), t0 = performance.now();
    for (let d = 1; d <= max; d++) {
      let len = 0;
      for (let slice = 150; !len; slice *= 1.5) {   // 못 끝낸 깊이는 시간을 늘려 이어서 본다
        const left = ms ? ms - (performance.now() - t0) : 1e9;
        if (left < 5) break;
        len = w.iterate(d, multipv, Math.min(slice, left));
        if (!len) { await breath(); if (stop) break; }
      }
      if (!len) break;
      const lines = dec.decode(new Uint8Array(w.memory.buffer, w.output_ptr(), len)).trimEnd().replace(/score cp (-?\d+)/g, (_, v) => `score cp ${Math.round(v * SCALE)}`).split('\n');
      best = lines[0].split(' pv ')[1].split(' ')[0];
      lines.forEach(post);
      if (ms && performance.now() - t0 > ms * 0.6) break;
      await breath();
      if (stop) break;
    }
    post(`bestmove ${best || '(none)'}`);
  }
  return (line) => {
    const t = line.trim().split(/\s+/);
    if (t[0] === 'uci') post('uciok');
    else if (t[0] === 'isready') post('readyok');
    else if (t[0] === 'ucinewgame') w.new_game();
    else if (t[0] === 'setoption') { if (t[2] === 'MultiPV') multipv = Number(t[4]) || 1; }
    else if (t[0] === 'position') w.position(put(t.slice(t[1] === 'fen' ? 2 : 1).join(' ')));
    else if (t[0] === 'go') return go(t);
    else if (t[0] === 'stop') stop = true;
  };
};
