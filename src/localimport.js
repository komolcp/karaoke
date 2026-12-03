// Read song details (title/artist/key/code) from the same song folder on this PC, then save them to the sheet.
// Files are read locally in the browser; nothing is uploaded except the text details.
import { emkInfoFromPrefix, emkInfoRange, emkInfoFromBlock, lyrHeader, karHeader } from './formats.js';

const WANT = new Set(['emk', 'mid', 'midi', 'kar', 'lyr']);
const low = (s) => String(s || '').normalize('NFC').toLowerCase();
const extOf = (n) => { const i = n.lastIndexOf('.'); return i > 0 ? n.slice(i + 1).toLowerCase() : ''; };

export const canPickFolder = () => typeof window.showDirectoryPicker === 'function';

/** let the user choose the folder; returns an index: lower-case file name -> [{rel, get()}] */
export async function pickAndIndex(onCount) {
  const index = new Map();
  let n = 0;
  const add = (name, rel, get) => {
    const k = low(name);
    let a = index.get(k); if (!a) index.set(k, (a = []));
    a.push({ rel: low(rel), get });
    if (++n % 2000 === 0) onCount && onCount(n);
  };
  if (canPickFolder()) {
    const root = await window.showDirectoryPicker({ id: 'karaoke-songs', mode: 'read' });
    const walk = async (dir, prefix) => {
      for await (const [name, h] of dir.entries()) {
        if (h.kind === 'directory') await walk(h, prefix + name + '/');
        else if (WANT.has(extOf(name))) add(name, prefix + name, () => h.getFile());
      }
    };
    await walk(root, '');
    onCount && onCount(n);
    return { index, count: n, name: root.name };
  }
  // fallback: <input webkitdirectory>
  const files = await new Promise((res, rej) => {
    const inp = document.createElement('input');
    inp.type = 'file'; inp.webkitdirectory = true; inp.multiple = true;
    inp.onchange = () => (inp.files && inp.files.length ? res(inp.files) : rej(new Error('ไม่ได้เลือกโฟลเดอร์')));
    inp.click();
  });
  for (const f of files) if (WANT.has(extOf(f.name))) {
    const rel = (f.webkitRelativePath || f.name).split('/').slice(1).join('/') || f.name;
    add(f.name, rel, async () => f);
  }
  onCount && onCount(n);
  return { index, count: n, name: '' };
}

// a local path matches the Drive path if one ends with the other (works whichever level of folder was chosen)
const same = (rel, want) => rel === want || rel.endsWith('/' + want) || want.endsWith('/' + rel);
function find(index, folder, file) {
  const want = low((folder ? folder + '/' : '') + file);
  const c = index.get(low(file)) || [];
  return c.find((x) => same(x.rel, want)) || null;
}

/** item = [id, ext, size, lyrId, file, folder]; returns details, or null = not found here (stays pending) */
export async function localMeta(index, [id, ext, size, lyrId, file, folder]) {
  const hit = find(index, folder, file);
  if (!hit) return { miss: 'notfound' };
  const f = await hit.get();
  if (size && f.size !== size) return { miss: 'size' };
  try {
    if (ext === 'emk') {
      const buf = new Uint8Array(await f.arrayBuffer());
      let info = emkInfoFromPrefix(buf.subarray(0, 8192));
      if (info._tbl) {
        const [a, b] = info._tbl;
        const rg = emkInfoRange(buf.subarray(a, b), a);
        if (!rg) return { id, status: 'ok' };
        info = emkInfoFromBlock(buf.subarray(rg[0], rg[1]), rg[0]);
      }
      const type = (info.TYPE || 'MIDI').toUpperCase();
      return { id, code: /^[0\s.\-_]*$/.test(info.CODE || '') ? '' : info.CODE, title: /^[0\s.\-_]*$/.test(info.TITLE || '') ? '' : info.TITLE, artist: info.ARTIST || '', key: info.KEY || '', status: type === 'MIDI' ? 'ok' : 'unsupported' };
    }
    if (lyrId) {
      const base = file.replace(/\.[^.]+$/, '');
      const parent = folder.includes('/') ? folder.slice(0, folder.lastIndexOf('/')) : '';
      const lyr = find(index, folder, base + '.lyr') || find(index, (parent ? parent + '/' : '') + 'lyrics', base + '.lyr');
      if (!lyr) return { miss: 'notfound' };
      const lf = await lyr.get();
      return { id, ...lyrHeader(new Uint8Array(await lf.slice(0, 1024).arrayBuffer())), status: 'ok' };
    }
    return { id, ...karHeader(new Uint8Array(await f.slice(0, 65536).arrayBuffer())), status: 'ok' };
  } catch {
    return { id, status: 'ok' }; // unreadable content: keep the file name
  }
}

/** whole job: requeue -> list pending -> read local files -> save in big batches */
export async function importFromPc(be, index, onStep) {
  try { await be.call('requeue'); }
  catch (e) { if (/ไม่รู้จักคำสั่ง/.test(e.message)) throw new Error('ต้องอัปเดตโค้ด Apps Script เป็นเวอร์ชัน 1.4 ก่อน'); throw e; }
  const pend = [];
  for (let off = 0; ; off += 25000) {
    const j = await be.call('pending', { limit: 25000, offset: off });
    pend.push(...j.items);
    onStep({ phase: 'list', got: pend.length, total: j.total });
    if (j.items.length < 25000 || pend.length >= j.total) break;
  }
  if (pend.length && pend[0].length < 6) throw new Error('ต้องอัปเดตโค้ด Apps Script เป็นเวอร์ชัน 1.4 ก่อน');
  const st = { total: pend.length, read: 0, saved: 0, notfound: 0, size: 0 };
  const BATCH = 4000;
  for (let k = 0; k < pend.length; k += BATCH) {
    const chunk = pend.slice(k, k + BATCH);
    const out = [];
    let i = 0;
    const worker = async () => {
      while (i < chunk.length) {
        const r = await localMeta(index, chunk[i++]);
        if (r.miss) st[r.miss]++; else out.push(r);
        if (++st.read % 200 === 0) onStep({ phase: 'read', ...st });
      }
    };
    await Promise.all(Array.from({ length: 16 }, worker));
    onStep({ phase: 'save', ...st });
    if (out.length) {
      let sv;
      for (let t = 0; ; t++) {
        try { sv = await be.post('meta', { items: out }); break; }
        catch (e) { if (t >= 2) throw e; await new Promise((r) => setTimeout(r, 5000)); }
      }
      st.saved += sv.saved || 0; st.left = sv.pending;
    }
    onStep({ phase: 'read', ...st });
  }
  return st;
}
