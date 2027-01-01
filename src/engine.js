// 코치 엔진(akimbo, UCI) 웹 워커 래퍼. 한 번에 하나의 탐색만 실행하고, 새 요청이 오면 이전 탐색을 멈춘다.
const STUCK_MS = 45000;   // 이만큼 지나도 답이 없으면 멈춘 것으로 본다
const ENGINE_URL = new URL('coach/worker.js', document.baseURI).href;

export class Engine {
  constructor(name) {
    this.name = name;
    this.worker = new Worker(ENGINE_URL);
    this.listeners = new Set();
    this.worker.onmessage = (e) => {
      const line = typeof e.data === 'string' ? e.data : String(e.data);
      for (const fn of [...this.listeners]) fn(line);
    };
    // 불러오지 못했거나 멈추면 기다리던 요청을 모두 실패로 끝낸다. 한 번 죽은 엔진은 새로 만들어 쓴다 (main.js의 engines)
    this.dead = false;
    this.died = new Promise((_, no) => { this.fail = (e) => { if (this.dead) return; this.dead = true; this.worker.terminate(); no(e instanceof Error ? e : new Error(String(e))); }; });
    this.died.catch(() => {});
    this.worker.onerror = (e) => this.fail(e.message || '엔진을 불러오지 못했습니다');
    this.queue = Promise.resolve();
    this.current = null; // 진행 중 탐색 { cancel }
    this.options = {};
    this.ready = this.guard(this._init());
    this.ready.catch(() => {});
  }

  /** 엔진이 죽거나 너무 오래 답이 없으면 실패로 끝나는 약속 */
  guard(p) {
    const t = setTimeout(() => this.fail('엔진이 응답하지 않습니다'), STUCK_MS);
    return Promise.race([p, this.died]).finally(() => clearTimeout(t));
  }

  send(cmd) { this.worker.postMessage(cmd); }

  waitFor(pred) {
    return new Promise((resolve) => {
      const fn = (line) => { if (pred(line)) { this.listeners.delete(fn); resolve(line); } };
      this.listeners.add(fn);
    });
  }

  async _init() {
    const ok = this.waitFor((l) => l === 'uciok');
    this.send('uci');
    await ok;
    await this.isReady();
  }

  async isReady() {
    const p = this.waitFor((l) => l === 'readyok');
    this.send('isready');
    await p;
  }

  /** 현재 진행 중인 탐색을 즉시 멈추게 한다(결과는 그때까지의 최선). */
  stop() { if (this.current) this.send('stop'); }

  /**
   * 포지션 분석. past: { start, moves } 여기까지 온 수순 (같은 판이 되풀이되는지 엔진이 알게 한다), only: 이 수들 중에서만 고른다
   * @returns {Promise<{bestmove:string, lines:{multipv:number, depth:number, cp?:number, mate?:number, pv:string[]}[]}>}
   * cp / mate 는 "두는 쪽" 관점.
   */
  analyze(fen, { depth = 14, movetime = null, multipv = 1, newGame = false, past = null, only = null } = {}) {
    const run = () => this.guard(search());
    const search = async () => {
      await this.ready;
      if (newGame) { this.send('ucinewgame'); await this.isReady(); }
      if (this.options.MultiPV !== multipv) { this.options.MultiPV = multipv; this.send(`setoption name MultiPV value ${multipv}`); await this.isReady(); }
      const lines = [];
      const result = await new Promise((resolve) => {
        const fn = (line) => {
          if (line.startsWith('info') && line.includes(' pv ')) {
            const t = line.split(' ');
            const get = (k) => { const i = t.indexOf(k); return i >= 0 ? t[i + 1] : null; };
            const mpv = Number(get('multipv') || 1);
            const scoreIdx = t.indexOf('score');
            const kind = t[scoreIdx + 1], val = Number(t[scoreIdx + 2]);
            if (t[scoreIdx + 3] === 'lowerbound' || t[scoreIdx + 3] === 'upperbound') return;
            const pv = t.slice(t.indexOf('pv') + 1);
            lines[mpv - 1] = { multipv: mpv, depth: Number(get('depth')), pv, ...(kind === 'mate' ? { mate: val } : { cp: val }) };
            this.onInfo?.(lines[mpv - 1]);
          } else if (line.startsWith('bestmove')) {
            this.listeners.delete(fn);
            resolve({ bestmove: line.split(' ')[1], lines: lines.filter(Boolean) });
          }
        };
        this.listeners.add(fn);
        this.current = true;
        this.send(past ? `position fen ${past.start} moves ${past.moves.join(' ')}` : `position fen ${fen}`);
        this.send(`go ${movetime ? `movetime ${movetime}` : ''} ${depth ? `depth ${depth}` : ''}${only ? ` searchmoves ${only.join(' ')}` : ''}`.trim());
      });
      this.current = null;
      return result;
    };
    // 이전 탐색이 있으면 멈추고 줄을 선다
    this.stop();
    const p = this.queue.then(run, run);
    this.queue = p.catch(() => {});
    return p;
  }
}
