// Stockfish(UCI) 웹 워커 래퍼. 한 번에 하나의 탐색만 실행하고, 새 요청이 오면 이전 탐색을 멈춘다.
const ENGINE_URL = new URL('engine/stockfish-19-lite-single.js', document.baseURI).href;

export class Engine {
  constructor(name) {
    this.name = name;
    this.worker = new Worker(ENGINE_URL);
    this.listeners = new Set();
    this.worker.onmessage = (e) => {
      const line = typeof e.data === 'string' ? e.data : String(e.data);
      for (const fn of [...this.listeners]) fn(line);
    };
    this.queue = Promise.resolve();
    this.current = null; // 진행 중 탐색 { cancel }
    this.options = {};
    this.ready = this._init();
  }

  send(cmd) { this.worker.postMessage(cmd); }

  waitFor(pred) {
    return new Promise((resolve) => {
      const fn = (line) => { if (pred(line)) { this.listeners.delete(fn); resolve(line); } };
      this.listeners.add(fn);
    });
  }

  async _init() {
    this.eloRange = { min: 1320, max: 3190 };
    const opt = (l) => {
      const m = l.match(/^option name UCI_Elo .*min (\d+) max (\d+)/);
      if (m) this.eloRange = { min: Number(m[1]), max: Number(m[2]) };
    };
    this.listeners.add(opt);
    const ok = this.waitFor((l) => l === 'uciok');
    this.send('uci');
    ok.then(() => this.listeners.delete(opt));
    await ok;
    this.send('setoption name Hash value 16');
    await this.isReady();
  }

  async isReady() {
    const p = this.waitFor((l) => l === 'readyok');
    this.send('isready');
    await p;
  }

  async setOptions(opts) {
    await this.ready;
    for (const [k, v] of Object.entries(opts)) {
      if (this.options[k] === v) continue;
      this.options[k] = v;
      this.send(`setoption name ${k} value ${v}`);
    }
    await this.isReady();
  }

  /** 현재 진행 중인 탐색을 즉시 멈추게 한다(결과는 그때까지의 최선). */
  stop() { if (this.current) this.send('stop'); }

  /**
   * 포지션 분석. past: { start, moves } 여기까지 온 수순 (같은 판이 되풀이되는지 엔진이 알게 한다), only: 이 수들 중에서만 고른다
   * @returns {Promise<{bestmove:string, lines:{multipv:number, depth:number, cp?:number, mate?:number, pv:string[]}[]}>}
   * cp / mate 는 "두는 쪽" 관점.
   */
  analyze(fen, { depth = 14, movetime = null, multipv = 1, newGame = false, past = null, only = null } = {}) {
    const run = async () => {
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
