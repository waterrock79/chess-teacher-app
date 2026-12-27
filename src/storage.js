// 기기 안(localStorage)에 설정·대국 기록 저장
const K = { settings: 'cc.settings', games: 'cc.games', current: 'cc.current', hintTip: 'cc.hintTip' };
const read = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
const write = (k, v) => localStorage.setItem(k, JSON.stringify(v));

const DEFAULTS = { feedback: 'mistake', strength: 'normal', evalBar: false, sound: true, soundType: 'wood', fx: 'impact', theme: 'light', look: 2, lastElo: 800, lastColor: 'w', lastCoach: true };

// 힌트 안내를 앞으로 몇 번 더 보여줄지. 앱을 처음 쓰는 기기만 3번이고, 이미 쓰던 기기(저장된 데이터가 있음)는 0번
export function loadHintTips() {
  let left = read(K.hintTip, null);
  if (left == null) {
    left = [K.settings, K.games, K.current].some((k) => localStorage.getItem(k) != null) ? 0 : 3;
    write(K.hintTip, left);
  }
  return left;
}
export const saveHintTips = (n) => write(K.hintTip, n);

export function loadSettings() {
  const saved = read(K.settings, {});
  // 새 디자인으로 바뀐 뒤 첫 실행: 판 색만 한 번 밝은 색으로. 이후에는 고른 색을 유지한다
  if (saved.look !== 2) Object.assign(saved, { theme: 'light', look: 2 });
  return { ...DEFAULTS, ...saved };
}
export const saveSettings = (s) => write(K.settings, s);

export const loadGames = () => read(K.games, []);
export function saveGame(g) {
  const games = loadGames().filter((x) => x.id !== g.id);
  games.unshift(g);
  write(K.games, games.slice(0, 500));
}
export const deleteGame = (id) => write(K.games, loadGames().filter((x) => x.id !== id));
export const wipeGames = () => write(K.games, []);

export const loadCurrent = () => read(K.current, null);
export const saveCurrent = (g) => write(K.current, g);
export const clearCurrent = () => localStorage.removeItem(K.current);
