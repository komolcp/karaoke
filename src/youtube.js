// YouTube: official IFrame player (no downloading), link parsing, song objects for YouTube clips.
let apiPromise = null;
export function loadApi() {
  if (window.YT && window.YT.Player) return Promise.resolve(window.YT);
  if (apiPromise) return apiPromise;
  apiPromise = new Promise((res, rej) => {
    const prev = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => { if (prev) try { prev(); } catch { } res(window.YT); };
    const s = document.createElement('script');
    s.src = 'https://www.youtube.com/iframe_api'; s.async = true;
    s.onerror = () => { apiPromise = null; rej(new Error('โหลดตัวเล่น YouTube ไม่ได้ (ตรวจอินเทอร์เน็ต)')); };
    document.head.appendChild(s);
    setTimeout(() => { if (!(window.YT && window.YT.Player)) { apiPromise = null; rej(new Error('โหลดตัวเล่น YouTube ไม่ได้ (หมดเวลา)')); } }, 20000);
  });
  return apiPromise;
}

let playerPromise = null;
/** one player for the app, inside `hostId`; handlers: {onState(code), onError(code)} */
export function getPlayer(hostId, handlers) {
  if (playerPromise) return playerPromise;
  playerPromise = loadApi().then((YT) => new Promise((res) => {
    const host = document.getElementById(hostId);
    const div = document.createElement('div'); host.appendChild(div);
    const p = new YT.Player(div, {
      width: '100%', height: '100%',
      playerVars: { playsinline: 1, controls: 0, rel: 0, modestbranding: 1, iv_load_policy: 3, fs: 0, disablekb: 1, autoplay: 1 },
      events: {
        onReady: () => res(p),
        onStateChange: (e) => handlers.onState && handlers.onState(e.data),
        onError: (e) => handlers.onError && handlers.onError(e.data),
      },
    });
  })).catch((e) => { playerPromise = null; throw e; });
  return playerPromise;
}

/** video id from a YouTube link (watch, youtu.be, shorts, embed, music) or a bare id */
export function parseYouTube(text) {
  const t = String(text || '').trim();
  if (/^[\w-]{11}$/.test(t)) return t;
  const m = t.match(/(?:youtu\.be\/|youtube\.com\/(?:watch\?(?:.*&)?v=|shorts\/|embed\/|live\/|v\/))([\w-]{11})/i);
  return m ? m[1] : null;
}
export const isYouTubeLink = (t) => /youtu\.?be/i.test(String(t || ''));

/** a YouTube clip as a song for the list / queue / playlists */
export function ytSong({ v, title, channel, thumb, dur, views, published, desc }) {
  return { id: 'yt:' + v, ytId: v, kind: 'yt', ext: 'yt', code: '', title: title || 'YouTube ' + v, artist: channel || 'YouTube', key: '', thumb: thumb || ytThumb(v), folder: 'YouTube',
    duration: dur || 0, views: views || 0, published: published || '', desc: desc || '' };
}
/* YouTube-style numbers in Thai */
export function fmtViews(n) {
  if (!n) return '';
  const f = (x, u) => (x >= 10 ? Math.round(x) : Math.round(x * 10) / 10) + ' ' + u;
  if (n < 1000) return 'ดู ' + n + ' ครั้ง';
  if (n < 1e4) return 'ดู ' + f(n / 1e3, 'พัน') + ' ครั้ง';
  if (n < 1e5) return 'ดู ' + f(n / 1e4, 'หมื่น') + ' ครั้ง';
  if (n < 1e6) return 'ดู ' + f(n / 1e5, 'แสน') + ' ครั้ง';
  return 'ดู ' + f(n / 1e6, 'ล้าน') + ' ครั้ง';
}
export function fmtAgo(iso) {
  const t = Date.parse(iso); if (!t) return '';
  const d = (Date.now() - t) / 86400000;
  if (d < 1) return 'วันนี้';
  if (d < 7) return Math.floor(d) + ' วันที่แล้ว';
  if (d < 30) return Math.floor(d / 7) + ' สัปดาห์ที่แล้ว';
  if (d < 365) return Math.floor(d / 30) + ' เดือนที่แล้ว';
  return Math.floor(d / 365) + ' ปีที่แล้ว';
}
export function fmtDur(sec) {
  if (!sec) return '';
  const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = Math.floor(sec % 60);
  return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + String(s).padStart(2, '0');
}
export const ytThumb = (v, size = 'mqdefault') => `https://i.ytimg.com/vi/${v}/${size}.jpg`;
export const YT_ERRORS = { 2: 'ลิงก์คลิปไม่ถูกต้อง', 5: 'เครื่องนี้เล่นคลิปนี้ไม่ได้', 100: 'คลิปถูกลบหรือเป็นคลิปส่วนตัว', 101: 'เจ้าของคลิปไม่อนุญาตให้เล่นนอก YouTube', 150: 'เจ้าของคลิปไม่อนุญาตให้เล่นนอก YouTube', 153: 'เจ้าของคลิปไม่อนุญาตให้เล่นนอก YouTube' };
