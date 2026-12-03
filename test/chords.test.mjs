import fs from 'fs';
import assert from 'assert';
const F = await import('../src/formats.js');
const C = await import('../src/chords.js');
// build a MIDI: 4/4, 120 bpm, piano chords (arpeggiated), bass roots, a vocal melody (ch 3), drums
const vlq = (n) => { const o = [n & 127]; while ((n >>= 7)) o.unshift((n & 127) | 128); return o; };
function midi(events, ppq = 480) {
  events.sort((a, b) => a.t - b.t || a.off - b.off);
  const tr = []; let last = 0;
  tr.push(0, 0xff, 0x51, 3, 0x07, 0xa1, 0x20, 0, 0xff, 0x58, 4, 4, 2, 24, 8);
  for (const e of events) { tr.push(...vlq(e.t - last), ...e.d); last = e.t; }
  tr.push(0, 0xff, 0x2f, 0);
  const h = [0x4d, 0x54, 0x68, 0x64, 0, 0, 0, 6, 0, 0, 0, 1, ppq >> 8, ppq & 255];
  const l = tr.length;
  return new Uint8Array([...h, 0x4d, 0x54, 0x72, 0x6b, (l >>> 24) & 255, (l >>> 16) & 255, (l >>> 8) & 255, l & 255, ...tr]);
}
const prog = ['C', 'Am', 'F', 'G7', 'Em', 'Dm', 'G', 'C', 'F', 'Fm', 'C', 'E7', 'Am', 'D7', 'Gsus4', 'G'];
const ev = []; const note = (t, len, ch, p, v = 90) => { ev.push({ t, off: 0, d: [0x90 | ch, p, v] }); ev.push({ t: t + len, off: -1, d: [0x80 | ch, p, 0] }); };
let seed = 7; const rnd = () => ((seed = (seed * 1103515245 + 12345) >>> 0) / 2 ** 32);
prog.forEach((nm, bar) => {
  const c = C.parseChord(nm); const t0 = (bar + 1) * 1920; // one bar intro silence
  const tones = C.QUAL[c.q].map((x) => 48 + ((c.r + x) % 12) + 12);
  tones.forEach((p, i) => { note(t0 + i * 120, 1800 - i * 120, 0, p, 70); note(t0 + 960 + i * 120, 840, 0, p, 60); });
  note(t0, 900, 1, 36 + c.r, 100); note(t0 + 960, 900, 1, 36 + ((c.r + 7) % 12), 90);
  for (let k = 0; k < 8; k++) note(t0 + k * 240, 200, 3, 64 + Math.floor(rnd() * 14), 100); // melody (not chord tones)
  for (let k = 0; k < 4; k++) note(t0 + k * 480, 100, 9, 36 + (k % 2) * 2, 100);
});
const m = F.parseMidi(midi(ev));
const song = { pitched: m.pitched, beats: m.beats, vocalChannel: 3, programs: { 1: 33 } };
const r = C.detectChords(song);
const byBar = prog.map((nm, bar) => { const b = (bar + 1) * 4; let cur = null; for (const c of r.chords) if (c.b <= b + 1) cur = c; return C.chordName(cur, C.namesFor('C')); });
console.log('want', prog.join(' ')); console.log('got ', byBar.join(' ')); console.log('key', r.key.name, 'changes', r.chords.length);
const ok = byBar.filter((x, i) => x === prog[i]).length;
console.log('correct', ok, '/', prog.length);
assert.ok(ok >= 14, 'synthetic accuracy');
assert.strictEqual(r.chords[0].b, 4, 'starts after the silent bar');
// names, parsing, capo, fingering
assert.deepStrictEqual(C.parseChord('Bbm7'), { r: 10, q: 'm7' }); assert.deepStrictEqual(C.parseChord('F#'), { r: 6, q: '' });
assert.strictEqual(C.chordName(C.shown({ r: 3, q: 'm' }, 0, 1, false), C.namesFor('D')), 'Dm'); // Ebm with capo 1 -> Dm shape
assert.deepStrictEqual(C.fingering({ r: 5, q: '' }).frets, [1, 3, 3, 2, 1, 1]); // F barre
assert.deepStrictEqual(C.fingering({ r: 0, q: 'm' }).frets, [-1, 3, 5, 5, 4, 3]); // Cm A-shape fret 3
assert.deepStrictEqual(C.chordsFromText(C.chordsToText(r.chords)), r.chords.map(({ b, r, q }) => ({ b, r, q })));
// real EMK
const emk = new Uint8Array(fs.readFileSync(process.argv[2]));
const s2 = F.loadMidiSong({ ext: 'emk', main: emk, meta: {} });
const r2 = C.detectChords(s2);
console.log('EMK key', s2.key, 'est', r2.key.name, 'changes', r2.chords.length, 'beats', s2.beats.length);
const names = C.namesFor(s2.key);
console.log(r2.chords.slice(0, 40).map((c) => `${s2.beats[c.b].bar}.${s2.beats[c.b].beat}:${C.chordName(c, names)}`).join('  '));
const cnt = {}; r2.chords.forEach((c) => { const n = C.chordName(c, names); cnt[n] = (cnt[n] || 0) + 1; });
console.log(Object.entries(cnt).sort((a, b) => b[1] - a[1]).slice(0, 12));
console.log('best capo', C.bestCapo(r2.chords, 0));
console.log('CHORD TESTS PASSED');
