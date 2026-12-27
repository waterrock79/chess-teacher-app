// Maia-3(사람처럼 두는 신경망)를 화면과 따로 실행하는 워커. Maia-3: CSSLab, AGPL-3.0
importScripts('ort.wasm.min.js');
ort.env.wasm.wasmPaths = new URL('./', self.location.href).href;
ort.env.wasm.numThreads = 1;
const ready = fetch('maia3_simplified.onnx')
  .then((r) => { if (!r.ok) throw new Error('model ' + r.status); return r.arrayBuffer(); })
  .then((b) => ort.InferenceSession.create(b, { graphOptimizationLevel: 'basic' }));
ready.then(() => postMessage({ type: 'ready' }), (e) => postMessage({ type: 'failed', message: String(e) }));
self.onmessage = async ({ data: { id, tokens, elo, oppo } }) => {
  try {
    const s = await ready;
    const r = await s.run({
      tokens: new ort.Tensor('float32', tokens, [1, 64, 12]),
      elo_self: new ort.Tensor('float32', Float32Array.of(elo), [1]),
      elo_oppo: new ort.Tensor('float32', Float32Array.of(oppo), [1]),
    });
    postMessage({ type: 'result', id, logits: new Float32Array(r.logits_move.data) });
  } catch (e) { postMessage({ type: 'result', id, error: String(e) }); }
};
