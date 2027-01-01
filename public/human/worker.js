// Maia-2(사람처럼 두는 신경망)를 화면과 따로 실행하는 워커. 라이선스: LICENSE.txt
importScripts('ort.wasm.min.js');
ort.env.wasm.wasmPaths = new URL('./', self.location.href).href;
ort.env.wasm.numThreads = 1;
const ready = fetch('maia2.onnx')
  .then((r) => { if (!r.ok) throw new Error('model ' + r.status); return r.arrayBuffer(); })
  .then((b) => ort.InferenceSession.create(b));
ready.then(() => postMessage({ type: 'ready' }), (e) => postMessage({ type: 'failed', message: String(e) }));
self.onmessage = async ({ data: { id, boards, level } }) => {
  try {
    const s = await ready;
    const lv = () => new ort.Tensor('int64', BigInt64Array.of(BigInt(level)), [1]);
    const r = await s.run({ boards: new ort.Tensor('float32', boards, [1, 18, 8, 8]), elo_self: lv(), elo_oppo: lv() });
    postMessage({ type: 'result', id, logits: new Float32Array(r.logits_move.data) });
  } catch (e) { postMessage({ type: 'result', id, error: String(e) }); }
};
