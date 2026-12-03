// Browser parsers: EMK (eXtreme Karaoke), NCN (.mid + .lyr + .cur), KAR/MIDI lyric events, LRC.
import { unzlibSync } from 'fflate';

const TIS = new TextDecoder('windows-874');
const EMK_KEY = [0xaf, 0xf2, 0x4c, 0x9c, 0xe9, 0xea, 0x99, 0x43];
const latin = (b, a, n) => { let s = ''; for (let i = 0; i < n; i++) s += String.fromCharCode(b[a + i]); return s; };

/* ---------------- EMK ---------------- */
export function emkParts(buf) {
  const dec = new Uint8Array(buf.length);
  for (let i = 0; i < buf.length; i++) dec[i] = buf[i] ^ EMK_KEY[i & 7];
  if (latin(dec, 0, 5) !== '.SFDS') throw new Error('ไม่ใช่ไฟล์ EMK');
  const dv = new DataView(dec.buffer, dec.byteOffset, dec.byteLength);
  const tblStart = Number(dv.getBigUint64(0x22, true));
  const tblEnd = Number(dv.getBigUint64(0x2a, true));
  const parts = {};
  let p = tblStart;
  const val = () => {
    const t = dec[p++];
    if (t === 2) return dec[p++];
    if (t === 3) { const v = dv.getUint16(p, true); p += 2; return v; }
    if (t === 4) { const v = dv.getUint32(p, true); p += 4; return v; }
    if (t === 6) { const n = dec[p++]; const s = latin(dec, p, n); p += n; return s; }
    throw new Error('EMK header type ' + t);
  };
  while (p < tblEnd - 4) {
    if (latin(dec, p, 4) !== 'SFDS') { p++; continue; }
    p += 4;
    const tag = val();
    const vals = [];
    for (let i = 0; i < 6; i++) vals.push(val());
    p += 16; val(); val();
    parts[tag] = { start: vals[2], end: vals[3] };
  }
  return (tag) => (parts[tag] ? unzlibSync(dec.subarray(parts[tag].start, parts[tag].end)) : null);
}

function parseInfo(text) {
  const info = {};
  for (const line of text.split(/\r?\n/)) {
    const i = line.indexOf('=');
    if (i > 0) info[line.slice(0, i).trim().toUpperCase()] = line.slice(i + 1).trim();
  }
  return info;
}

/* ---------------- MIDI ---------------- */
function readVLQ(b, p) { let v = 0, c; do { c = b[p++]; v = (v << 7) | (c & 0x7f); } while (c & 0x80); return [v, p]; }

export function parseMidi(b) {
  if (latin(b, 0, 4) !== 'MThd') throw new Error('ไม่ใช่ไฟล์ MIDI');
  const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const ppq = dv.getUint16(12), ntr = dv.getUint16(10);
  let p = 8 + dv.getUint32(4);
  const tempos = [], texts = [], noteTicksByChannel = {}, noteVel = {}, sigs = [], programs = {};
  const pn = { ch: [], pitch: [], on: [], off: [], vel: [] }; // pitched notes, for chord detection
  let lastTick = 0;
  for (let t = 0; t < ntr && p < b.length; t++) {
    if (latin(b, p, 4) !== 'MTrk') break;
    const len = dv.getUint32(p + 4);
    let q = p + 8; const end = Math.min(q + len, b.length);
    let tick = 0, status = 0;
    const open = new Map();
    while (q < end) {
      let d; [d, q] = readVLQ(b, q); tick += d;
      let s = b[q];
      if (s & 0x80) { q++; status = s; } else s = status;
      if (s === 0xff) {
        const type = b[q++]; let l; [l, q] = readVLQ(b, q);
        const data = b.subarray(q, q + l); q += l;
        if (type === 0x51) tempos.push({ tick, us: (data[0] << 16) | (data[1] << 8) | data[2] });
        else if (type === 0x01 || type === 0x05) texts.push({ tick, type, data });
        else if (type === 0x58 && l >= 2) sigs.push({ tick, num: data[0] || 4, den: Math.pow(2, data[1] || 2) });
        else if (type === 0x2f) break;
      } else if (s === 0xf0 || s === 0xf7) { let l; [l, q] = readVLQ(b, q); q += l; }
      else {
        const hi = s & 0xf0;
        if (hi === 0x90 && b[q + 1] > 0) {
          (noteTicksByChannel[s & 15] ||= []).push(tick); (noteVel[s & 15] ||= []).push(b[q + 1]);
          const k = (s & 15) * 128 + b[q];
          if (open.has(k)) pn.off[open.get(k)] = tick;
          open.set(k, pn.on.length); pn.ch.push(s & 15); pn.pitch.push(b[q]); pn.on.push(tick); pn.off.push(-1); pn.vel.push(b[q + 1]);
        } else if (hi === 0x80 || hi === 0x90) {
          const k = (s & 15) * 128 + b[q];
          if (open.has(k)) { pn.off[open.get(k)] = tick; open.delete(k); }
        }
        else if (hi === 0xc0 && programs[s & 15] === undefined) programs[s & 15] = b[q];
        q += hi === 0xc0 || hi === 0xd0 ? 1 : 2;
      }
    }
    for (const i of open.values()) pn.off[i] = tick;
    lastTick = Math.max(lastTick, tick);
    p = end;
  }
  tempos.sort((a, z) => a.tick - z.tick);
  if (!tempos.length || tempos[0].tick > 0) tempos.unshift({ tick: 0, us: 500000 });
  let sec = 0;
  for (let i = 0; i < tempos.length; i++) {
    if (i > 0) sec += ((tempos[i].tick - tempos[i - 1].tick) * tempos[i - 1].us) / 1e6 / ppq;
    tempos[i].sec = sec;
  }
  const tickToSec = (tk) => {
    let lo = 0, hi = tempos.length - 1;
    while (lo < hi) { const m = (lo + hi + 1) >> 1; if (tempos[m].tick <= tk) lo = m; else hi = m - 1; }
    const T = tempos[lo];
    return T.sec + ((tk - T.tick) * T.us) / 1e6 / ppq;
  };
  const secToTick = (sc) => {
    let lo = 0, hi = tempos.length - 1;
    while (lo < hi) { const m = (lo + hi + 1) >> 1; if (tempos[m].sec <= sc) lo = m; else hi = m - 1; }
    const T = tempos[lo];
    return T.tick + ((sc - T.sec) * 1e6 * ppq) / T.us;
  };
  const tempoAt = (sc) => { const tk = secToTick(sc); let T = tempos[0]; for (const x of tempos) { if (x.tick <= tk) T = x; else break; } return 60e6 / T.us; };
  sigs.sort((a, z) => a.tick - z.tick);
  if (!sigs.length || sigs[0].tick > 0) sigs.unshift({ tick: 0, num: 4, den: 4 });
  // bar numbers at each signature change
  let bar = 1;
  for (let i = 0; i < sigs.length; i++) {
    if (i > 0) { const pr = sigs[i - 1]; const tpb = (ppq * 4) / pr.den; bar += Math.round((sigs[i].tick - pr.tick) / (tpb * pr.num)); }
    sigs[i].bar = bar;
  }
  const barBeatAt = (sc) => {
    const tk = Math.max(0, secToTick(sc));
    let S = sigs[0]; for (const x of sigs) { if (x.tick <= tk) S = x; else break; }
    const tpb = (ppq * 4) / S.den;
    const beats = Math.floor((tk - S.tick) / tpb);
    return { bar: S.bar + Math.floor(beats / S.num), beat: (beats % S.num) + 1, num: S.num };
  };
  // per-channel note-on times (seconds) for the level meters
  const notes = {};
  for (const [ch, ticks] of Object.entries(noteTicksByChannel)) {
    const order = ticks.map((t, i) => i).sort((a, z) => ticks[a] - ticks[z]);
    notes[ch] = { t: Float64Array.from(order, (i) => tickToSec(ticks[i])), v: Uint8Array.from(order, (i) => noteVel[ch][i]) };
  }
  // beat grid: start time of every beat + its bar/beat number
  const beats = [];
  for (let i = 0; i < sigs.length; i++) {
    const S = sigs[i], tpb = (ppq * 4) / S.den, stop = i + 1 < sigs.length ? sigs[i + 1].tick : lastTick + tpb;
    for (let tk = S.tick, n = 0; tk < stop; tk += tpb, n++) beats.push({ t: tickToSec(tk), bar: S.bar + Math.floor(n / S.num), beat: (n % S.num) + 1 });
  }
  const pitched = { ch: Uint8Array.from(pn.ch), pitch: Uint8Array.from(pn.pitch), vel: Uint8Array.from(pn.vel),
    on: Float64Array.from(pn.on, (t) => tickToSec(t)), off: Float64Array.from(pn.off, (t, i) => tickToSec(t < 0 ? pn.on[i] + ppq : t)) };
  return { ppq, texts, tickToSec, secToTick, tempoAt, barBeatAt, bpm: 60e6 / tempos[0].us, duration: tickToSec(lastTick), noteTicksByChannel, notes, programs, beats, pitched };
}

/* ---------------- lyrics ---------------- */
function makeLine(raw, times) {
  let text = '';
  const t = [];
  for (let j = 0; j < raw.length; j++) { if (raw[j] === '>') continue; text += raw[j]; t.push(times[j]); }
  const end = times[raw.length];
  for (let j = 1; j < t.length; j++) if (t[j] < t[j - 1]) t[j] = t[j - 1];
  return { text, t, start: t.length ? t[0] : end, end: Math.max(end, t[t.length - 1] || 0) };
}

export function buildNcnLyrics(lyrBuf, curBuf, midi) {
  const lines = TIS.decode(lyrBuf).split(/\r?\n/);
  const header = { title: (lines[0] || '').trim(), artist: (lines[1] || '').trim(), key: (lines[2] || '').trim() };
  const dv = new DataView(curBuf.buffer, curBuf.byteOffset, curBuf.byteLength);
  const cur = [];
  for (let i = 0; i + 1 < curBuf.length; i += 2) cur.push(dv.getUint16(i, true));
  const k = midi.ppq / 24;
  const out = [];
  let idx = 0;
  for (let li = 4; li < lines.length; li++) {
    const raw = lines[li];
    if (idx >= cur.length) break;
    const times = [];
    for (let j = 0; j <= raw.length; j++) times.push(midi.tickToSec(cur[Math.min(idx + j, cur.length - 1)] * k));
    idx += raw.length + 1;
    if (raw.trim()) out.push(makeLine(raw, times));
  }
  return { header, lines: out };
}

export function buildKarLyrics(midi) {
  let ev = midi.texts.filter((e) => e.type === 0x05);
  if (ev.length < 8) ev = midi.texts.filter((e) => e.type === 0x01);
  const header = {}, syl = [];
  for (const e of ev) {
    const s = TIS.decode(e.data);
    if (s.startsWith('@')) { if (s[1] === 'T') header[header.title ? 'artist' : 'title'] = s.slice(2).trim(); continue; }
    syl.push({ s, time: midi.tickToSec(e.tick) });
  }
  if (!syl.length) return null;
  const lines = [];
  let raw = '', times = [];
  const flush = (endT) => { if (raw.trim()) { times.push(endT); lines.push(makeLine(raw, times)); } raw = ''; times = []; };
  for (let i = 0; i < syl.length; i++) {
    let { s, time } = syl[i];
    const next = syl[i + 1] ? syl[i + 1].time : time + 0.5;
    if ('/\\\r\n'.includes(s[0])) { flush(time); s = s.slice(1); }
    let brk = false;
    if (/[\r\n]$/.test(s)) { s = s.replace(/[\r\n]+$/, ''); brk = true; }
    const dur = Math.max(0.05, Math.min(next - time, 2));
    for (let j = 0; j < s.length; j++) { raw += s[j]; times.push(time + (dur * j) / s.length); }
    if (brk) flush(time + dur);
  }
  flush(syl[syl.length - 1].time + 1);
  return { header, lines };
}

export function parseLrc(buf) {
  let txt = new TextDecoder('utf-8').decode(buf);
  if (txt.includes('�')) txt = TIS.decode(buf);
  const items = [];
  for (const line of txt.split(/\r?\n/)) {
    const tags = [...line.matchAll(/\[(\d+):(\d+(?:\.\d+)?)\]/g)];
    const text = line.replace(/\[[^\]]*\]/g, '').trim();
    for (const m of tags) items.push({ t: +m[1] * 60 + +m[2], text });
  }
  items.sort((a, b) => a.t - b.t);
  const out = [];
  for (let i = 0; i < items.length; i++) {
    const { t, text } = items[i];
    if (!text) continue;
    const next = items[i + 1] ? items[i + 1].t : t + 5;
    const dur = Math.max(0.5, Math.min(next - t, 12) * 0.92);
    const times = [];
    for (let j = 0; j <= text.length; j++) times.push(t + (dur * j) / text.length);
    out.push(makeLine(text, times));
  }
  return out;
}

function guessVocalChannel(midi, lyrics) {
  if (!lyrics || !lyrics.lines.length) return null;
  const starts = lyrics.lines.map((l) => l.start);
  let best = null, bestScore = 0;
  for (const [ch, ticks] of Object.entries(midi.noteTicksByChannel)) {
    if (+ch === 9 || ticks.length < 20) continue;
    const secs = ticks.map(midi.tickToSec);
    let hit = 0;
    for (const s of starts) if (secs.some((x) => Math.abs(x - s) < 0.35)) hit++;
    const score = hit / starts.length;
    if (score > bestScore) { bestScore = score; best = +ch; }
  }
  return bestScore > 0.5 ? best : null;
}

/**
 * Build a playable MIDI song.
 * @param {{ext:string, main:Uint8Array, lyr?:Uint8Array, cur?:Uint8Array, meta:object}} f
 */
export function loadMidiSong(f) {
  let midiBuf, info = {}, lyrics = null, vocalChannel = null;
  if (f.ext === 'emk') {
    const get = emkParts(f.main);
    const raw = get('SONG_INFO');
    info = raw ? parseInfo(TIS.decode(raw)) : {};
    if (info.TYPE && info.TYPE.toUpperCase() !== 'MIDI') throw new Error('EMK ชนิด ' + info.TYPE + ' ยังไม่รองรับ');
    midiBuf = get('MIDI_DATA');
    const midi = parseMidi(midiBuf);
    const ly = get('LYRIC_DATA'), cu = get('CURSOR_DATA');
    if (ly && cu) lyrics = buildNcnLyrics(ly, cu, midi);
    if (info.VOCAL_CHANNEL) vocalChannel = parseInt(info.VOCAL_CHANNEL, 10) - 1;
    return finish(midi);
  }
  midiBuf = f.main;
  const midi = parseMidi(midiBuf);
  if (f.lyr && f.cur) lyrics = buildNcnLyrics(f.lyr, f.cur, midi);
  else lyrics = buildKarLyrics(midi);
  return finish(midi);

  function finish(midi) {
    if (vocalChannel == null) vocalChannel = guessVocalChannel(midi, lyrics);
    const m = f.meta || {};
    return {
      kind: 'midi', midi: midiBuf,
      title: m.title || info.TITLE || lyrics?.header?.title || '',
      artist: m.artist || info.ARTIST || lyrics?.header?.artist || '',
      key: m.key || info.KEY || lyrics?.header?.key || '',
      code: m.code || info.CODE || '',
      lyrics: lyrics ? lyrics.lines : [], vocalChannel, duration: midi.duration,
      bpm: midi.bpm, tempoAt: midi.tempoAt, barBeatAt: midi.barBeatAt, notes: midi.notes, programs: midi.programs, beats: midi.beats, pitched: midi.pitched,
    };
  }
}

/* ---------------- metadata from partial downloads (library scan in the browser) ---------------- */
const emkXor = (b, offset) => { const o = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) o[i] = b[i] ^ EMK_KEY[(i + offset) & 7]; return o; };
const parseInfoText = (txt) => {
  const kv = {};
  for (const l of txt.split(/\r?\n/)) { const i = l.indexOf('='); if (i > 0) kv[l.slice(0, i).trim().toUpperCase()] = l.slice(i + 1).trim(); }
  return kv;
};
/** try to find the SONG_INFO block in the first bytes of an EMK (it sits near the start) */
export function emkInfoFromPrefix(prefix) {
  const dec = emkXor(prefix, 0);
  if (latin(dec, 0, 5) !== '.SFDS') throw new Error('not emk');
  for (let i = 0x20; i < dec.length - 2; i++) {
    if (dec[i] !== 0x78 || ![0x01, 0x5e, 0x9c, 0xda].includes(dec[i + 1])) continue;
    try {
      const txt = TIS.decode(unzlibSync(dec.subarray(i, Math.min(dec.length, i + 4096))));
      if (/^(CODE|TITLE|ARTIST|TYPE)=/m.test(txt)) return parseInfoText(txt);
    } catch { /* not a complete stream here */ }
  }
  const dv = new DataView(dec.buffer, dec.byteOffset, dec.byteLength);
  return { _tbl: [Number(dv.getBigUint64(0x22, true)), Number(dv.getBigUint64(0x2a, true))] };
}
/** exact path: header table bytes (absolute offset tblStart) -> SONG_INFO byte range */
export function emkInfoRange(tableBytes, tblStart) {
  const dec = emkXor(tableBytes, tblStart);
  const dv = new DataView(dec.buffer, dec.byteOffset, dec.byteLength);
  let p = 0, found = null;
  const val = () => {
    const t = dec[p++];
    if (t === 2) return dec[p++];
    if (t === 3) { const v = dv.getUint16(p, true); p += 2; return v; }
    if (t === 4) { const v = dv.getUint32(p, true); p += 4; return v; }
    if (t === 6) { const n = dec[p++]; const s = latin(dec, p, n); p += n; return s; }
    throw new Error('type');
  };
  while (p < dec.length - 4 && !found) {
    if (latin(dec, p, 4) !== 'SFDS') { p++; continue; }
    p += 4;
    const tag = val(); const v = []; for (let i = 0; i < 6; i++) v.push(val()); p += 16; val(); val();
    if (tag === 'SONG_INFO') found = [v[2], v[3]];
  }
  return found;
}
export function emkInfoFromBlock(block, start) { return parseInfoText(TIS.decode(unzlibSync(emkXor(block, start)))); }
export function lyrHeader(bytes) { const l = TIS.decode(bytes).split(/\r?\n/); return { title: (l[0] || '').trim(), artist: (l[1] || '').trim(), key: (l[2] || '').trim() }; }
export function karHeader(bytes) {
  const s = TIS.decode(bytes);
  const m = s.match(/@T([^\x00-\x1f@]{1,80})/g) || [];
  return { title: m[0] ? m[0].slice(2).trim() : '', artist: m[1] ? m[1].slice(2).trim() : '' };
}
