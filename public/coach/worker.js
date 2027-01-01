// 코치 엔진(akimbo)을 화면과 따로 실행하는 워커
importScripts('core.js');
const engine = fetch('akimbo.wasm').then((r) => { if (!r.ok) throw new Error('akimbo.wasm ' + r.status); return r.arrayBuffer(); }).then((b) => createAkimbo(b, (l) => postMessage(l)));
// 불러오기나 탐색이 실패하면 화면 쪽(Engine)이 알 수 있게 오류로 내보낸다
const raise = (e) => setTimeout(() => { throw e; });
engine.catch(raise);
onmessage = (e) => engine.then((run) => run(e.data)).catch(raise);
