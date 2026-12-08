// The user's own wallpaper images: resized to 1920x1080 JPEG and kept on this device (IndexedDB),
// optionally also in Google Drive (<music folder>/Wallpapers) so every device gets them.
const DB = 'karaoke-wp', ST = 'img';
let dbp = null;
function db() {
  if (!dbp) dbp = new Promise((res, rej) => { const r = indexedDB.open(DB, 1); r.onupgradeneeded = () => r.result.createObjectStore(ST, { keyPath: 'key' }); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
  return dbp;
}
const tx = async (mode, fn) => { const d = await db(); return new Promise((res, rej) => { const t = d.transaction(ST, mode); const out = fn(t.objectStore(ST)); t.oncomplete = () => res(out && out.result !== undefined ? out.result : out); t.onerror = () => rej(t.error); }); };

let listCache = null;
/** [{key, name, driveId, added}] in the order they were added */
export async function listImages() {
  if (listCache) return listCache;
  const all = await tx('readonly', (s) => s.getAll());
  listCache = (all || []).map(({ key, name, driveId, added }) => ({ key, name, driveId, added })).sort((a, b) => a.added - b.added);
  return listCache;
}
export async function getImage(key) { return tx('readonly', (s) => s.get(key)); }
async function putImage(o) { listCache = null; await tx('readwrite', (s) => s.put(o)); }
export async function removeImage(key) { listCache = null; bitmaps.delete(key); await tx('readwrite', (s) => s.delete(key)); }
export async function setDriveId(key, driveId) { const o = await getImage(key); if (o) { o.driveId = driveId; await putImage(o); } }

/** shrink any picture to fit 1920x1080 and store it as JPEG (a 3 MB PNG becomes ~300 KB) */
export async function resizeToJpeg(blob) {
  const bm = await createImageBitmap(blob);
  // keep just enough pixels to fill a 1920x1080 screen (never enlarge)
  const s = Math.min(1, Math.max(1920 / bm.width, 1080 / bm.height));
  const w = Math.round(bm.width * s), h = Math.round(bm.height * s);
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  c.getContext('2d').drawImage(bm, 0, 0, w, h); bm.close && bm.close();
  return new Promise((res) => c.toBlob((b) => res(b), 'image/jpeg', 0.86));
}
export async function addImage(name, blob, driveId) {
  const key = driveId ? 'd' + driveId : 'l' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  await putImage({ key, name, blob, driveId: driveId || '', added: Date.now() + Math.random() });
  return key;
}
export const niceName = (file) => String(file).replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim().slice(0, 40) || 'รูปของฉัน';

/* decoded pictures for drawing: loaded on first use, kept in memory */
const bitmaps = new Map();
export function bitmapFor(key) {
  const b = bitmaps.get(key);
  if (b) return b.bm || null;
  const ent = { bm: null };
  bitmaps.set(key, ent);
  getImage(key).then((o) => (o && o.blob ? createImageBitmap(o.blob) : null)).then((bm) => { ent.bm = bm; if (!bm) bitmaps.delete(key); }).catch(() => bitmaps.delete(key));
  return null;
}
export function forgetBitmaps() { bitmaps.clear(); }
// ask the browser not to clear these when space runs low
try { navigator.storage && navigator.storage.persist && navigator.storage.persist(); } catch { }
