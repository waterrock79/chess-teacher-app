// 'It's Me' 그림: 아이콘의 코치와 같은 크림색 기물 캐릭터 (자체 제작)
const L = '#6b4a2b', C = '#f6ead0', D = '#dcc69c';
const body = `<path d="M34 72h32c2 12 9 18 14 30H20c5-12 12-18 14-30z" fill="${C}"/><path d="M56 72h10c2 12 9 18 14 30H64c1-12-3-20-8-30z" fill="${D}" stroke="none"/><path d="M34 72h32c2 12 9 18 14 30H20c5-12 12-18 14-30z" fill="none"/><ellipse cx="50" cy="73" rx="22" ry="6.5" fill="${C}"/>`;
const head = `<circle cx="50" cy="46" r="26" fill="${C}"/><path d="M62 23a26 26 0 0 1-9 49c14-10 18-32 9-49z" fill="${D}" stroke="none"/><circle cx="50" cy="46" r="26" fill="none"/>`;
const eyes = `<g stroke="none"><ellipse cx="41" cy="48" rx="3.6" ry="4.8" fill="#3b2a1c"/><ellipse cx="59" cy="48" rx="3.6" ry="4.8" fill="#3b2a1c"/><circle cx="42.3" cy="46.2" r="1.3" fill="#fff"/><circle cx="60.3" cy="46.2" r="1.3" fill="#fff"/><ellipse cx="34" cy="55" rx="3.8" ry="2.4" fill="#f0a58c"/><ellipse cx="66" cy="55" rx="3.8" ry="2.4" fill="#f0a58c"/></g>`;
const smile = '<path d="M44 57q6 6 12 0" fill="none"/>', grin = '<path d="M42 56h16q-1 9-8 9t-8-9z" fill="#8c2f23"/>';
const brows = '<path d="M36 40l8 3M64 40l-8 3" fill="none"/>';
export const ME = {
  cap: ['파란 모자', '#ffe9a8', eyes + smile + '<path d="M25 38c0-32 50-32 50 0z" fill="#2f86d6"/><path d="M58 15c12 4 17 12 17 23H62c1-9 0-16-4-23z" fill="#1f68ad" stroke="none"/><path d="M25 38c0-32 50-32 50 0" fill="none"/><path d="M22 37h40c12 0 24 2 26 8-9-2-18-2-28-2H26c-5 0-6-6-4-6z" fill="#3f9bee"/><circle cx="50" cy="14" r="3" fill="#3f9bee"/>'],
  band: ['도전자 머리띠', '#cfeedd', eyes + brows + grin + '<path d="M73 32l15-7-3 9 8 4-19 1z" fill="#c9302a"/><path d="M26 30q24-9 48 0l1 9q-25-9-50 0z" fill="#e2443c"/><circle cx="50" cy="30" r="4.4" fill="#ffd34d"/>'],
  glasses: ['공부하는 안경', '#d6e6ff', smile + '<g fill="#fff"><circle cx="40" cy="48" r="9.5"/><circle cx="60" cy="48" r="9.5"/></g>' + eyes + '<path d="M49 47q1-2 2 0" fill="none"/><path d="M30 31q8-12 20-9 12-6 22 8-10-4-20-1-12-3-22 2z" fill="#7a4e2c"/>'],
  crown: ['꼬마 킹', '#e6dbff', eyes + grin + '<path d="M29 31l-4-21 13 9 12-15 12 15 13-9-4 21q-21-7-42 0z" fill="#ffc933"/><circle cx="50" cy="19" r="3.4" fill="#e2443c"/>'],
  sprout: ['새싹', '#fff0c9', eyes + smile + '<path d="M50 21V10" fill="none"/><path d="M50 12C47 1 34 0 29 4c3 9 13 12 21 8z" fill="#6cc04a"/><path d="M50 12c3-11 16-12 21-8-3 9-13 12-21 8z" fill="#4da32f"/>'],
  grad: ['졸업 모자', '#ffd9d2', eyes + smile + '<path d="M31 24h38v11q-19-7-38 0z" fill="#333c5c"/><path d="M50 7l38 13-38 13-38-13z" fill="#46527c"/><path d="M50 20l28 5v14" fill="none" stroke="#e9b32c"/><circle cx="78" cy="42" r="3.6" fill="#ffc933"/>'],
};
export const me = (k = 'sprout') => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="8 0 84 84"><rect width="100" height="100" fill="${ME[k][1]}"/><g stroke="${L}" stroke-width="3" stroke-linejoin="round" stroke-linecap="round">${body}${head}${ME[k][2]}</g></svg>`;
