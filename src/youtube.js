// YouTube: official IFrame player (no downloading), link parsing, song objects for YouTube clips.
let apiPromise = null;
function loadApi() {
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
export function ytSong({ v, title, channel, thumb }) {
  return { id: 'yt:' + v, ytId: v, kind: 'yt', ext: 'yt', code: '', title: title || 'YouTube ' + v, artist: channel || 'YouTube', key: '', thumb: thumb || ytThumb(v), folder: 'YouTube' };
}
export const ytThumb = (v, size = 'mqdefault') => `https://i.ytimg.com/vi/${v}/${size}.jpg`;
export const YT_ERRORS = { 2: 'ลิงก์คลิปไม่ถูกต้อง', 5: 'เครื่องนี้เล่นคลิปนี้ไม่ได้', 100: 'คลิปถูกลบหรือเป็นคลิปส่วนตัว', 101: 'เจ้าของคลิปไม่อนุญาตให้เล่นนอก YouTube', 150: 'เจ้าของคลิปไม่อนุญาตให้เล่นนอก YouTube', 153: 'เจ้าของคลิปไม่อนุญาตให้เล่นนอก YouTube' };
