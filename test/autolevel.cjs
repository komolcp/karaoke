// v4.2: songs cut from long YouTube clips ("68 - Track 68.mp3" in compilation folders): track numbers, albums from folder names,
// "_กำลังดาวน์โหลด" skipped, and Auto Level (loudness measured per song, compared with ffmpeg's EBU R128 numbers)
const { chromium } = require('playwright'); const assert = require('assert');
const OUT = process.argv[2], REF = JSON.parse(process.argv[3]);
(async () => {
  const b = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
  const ctx = await b.newContext({ viewport: { width: 1440, height: 900 } });
  await ctx.addInitScript(() => { const set = (k, v) => localStorage.setItem('k.' + k, JSON.stringify(v)); set('driveBase', 'http://localhost:8787/drive/v3/files'); set('devAllowAnyUrl', true); set('url', 'http://localhost:8787/exec'); set('pin', '1234'); set('rtMock', 'ws://localhost:8787/rt'); set('hifiOpt', { skin: 'classic', crossfade: 0, repeat: 'off' }); });
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto('http://localhost:8787/'); await p.waitForFunction(() => window.__karaoke && window.__karaoke.library.filter((s) => s.kind === 'audio').length >= 12, null, { timeout: 90000 });
  const lib = await p.evaluate(() => window.__karaoke.library.filter((s) => /MP3/.test(s.folder || '')).map((s) => [s.kind, s.title, s.artist, s.track || 0, s.folder]));
  console.log('MP3 folder songs:', JSON.stringify(lib));
  assert.ok(!lib.some((x) => /webm|ดาวน์โหลด/.test(x[4] + x[1])), 'download folder skipped');
  assert.ok(lib.some((x) => x[1] === 'Track 68' && x[2] === '' && x[3] === 68));
  await p.click('#btnHifi'); await p.waitForFunction(() => { const m = window.__karaoke.hifi.ml; return !m.scanning && m.tags.size >= 12; }, null, { timeout: 30000 });
  await p.evaluate(() => { const j = document.getElementById('job'); if (j) j.hidden = true; const h = window.__karaoke.hifi; h.tab = 'lib'; h.renderAll(); });
  await p.click('#hifi [data-ml="v:albums"]'); await p.waitForTimeout(400);
  const albums = await p.$$eval('#hifi .ml-card', (x) => x.map((e) => e.querySelector(':scope > b').textContent + ' / ' + e.querySelector('small').textContent)); console.log('albums:', JSON.stringify(albums));
  assert.ok(albums.some((a) => /^Ep2 10\$ เปลี่ยนชีวิต \/ รวมเพลง/.test(a)) && albums.some((a) => /^Beautiful Songs 2\.5 H รวมเพลงสากล \/ รวมเพลง/.test(a)));
  await p.click('#hifi .ml-card:has(b:text-is("Beautiful Songs 2.5 H รวมเพลงสากล"))'); await p.waitForTimeout(400);
  console.log('album tracks:', JSON.stringify(await p.$$eval('#hifi .ml-songs .hf-item', (x) => x.map((e) => e.querySelector('.ml-no').textContent + ' ' + e.querySelector('.hf-it b').textContent))));
  await p.screenshot({ path: OUT + '/mp3-album.png' });
  // Auto Level
  const measured = {};
  for (const [title, ref] of Object.entries(REF)) {
    await p.click('#hifi [data-ml="v:songs"]'); await p.waitForTimeout(250);
    await p.click(`#hifi .ml-songs .hf-item:has(.hf-it b:text-is("${title}"))`);
    await p.waitForFunction((t) => { const h = window.__karaoke.hifi; return h.cur && h.cur.title === t && h.ml.levelOf(h.cur); }, title, { timeout: 30000 });
    await p.waitForTimeout(2500);
    const r = await p.evaluate(() => { const h = window.__karaoke.hifi; return { m: h.ml.levelOf(h.cur), want: +h.lvlGain(h.cur).toFixed(3), gain: +h.active.g.gain.value.toFixed(3), chip: document.querySelector('#hifi .hf-chips').textContent }; });
    measured[title] = r; console.log(title, 'ffmpeg', ref, '→ app', JSON.stringify(r));
    assert.ok(Math.abs(r.m.lufs - ref) < 1.5, 'loudness close to EBU R128'); assert.ok(Math.abs(r.gain - r.want) < 0.05 * Math.max(1, r.want), 'gain applied');
  }
  await p.screenshot({ path: OUT + '/autolevel.png' });
  // switching Auto Level off returns to unity gain
  await p.evaluate(() => { const h = window.__karaoke.hifi; h.opt.skin = 'amp'; h.applySkin(); h.renderAll(); });
  await p.click('#hifi .hf-toggles [data-a="autolvl"]'); await p.waitForTimeout(2500);
  const off = await p.evaluate(() => +window.__karaoke.hifi.active.g.gain.value.toFixed(3)); console.log('Auto Level off → gain', off); assert.ok(Math.abs(off - 1) < 0.05);
  console.log('page errors:', JSON.stringify(errs)); assert.strictEqual(errs.length, 0);
  await b.close(); console.log('AUTO LEVEL OK');
})().catch((e) => { console.error('FAIL', e); process.exit(1); });
