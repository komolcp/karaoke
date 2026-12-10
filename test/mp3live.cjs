// v4.2.2: songs dropped into Drive Karaoke/MP3 after the last scan show up in the app straight from Drive
const { chromium } = require('playwright'); const assert = require('assert');
const OUT = process.argv[2];
(async () => {
  const b = await chromium.launch(); const ctx = await b.newContext({ viewport: { width: 1366, height: 900 } });
  await ctx.addInitScript(() => { const set = (k, v) => localStorage.setItem('k.' + k, JSON.stringify(v)); set('driveBase', 'http://localhost:8787/drive/v3/files'); set('devAllowAnyUrl', true); set('url', 'http://localhost:8787/exec'); set('pin', '1234'); set('rtMock', 'ws://localhost:8787/rt'); });
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto('http://localhost:8787/'); await p.waitForFunction(() => window.__karaoke && window.__karaoke.library.length > 0, null, { timeout: 60000 });
  await p.waitForFunction(() => window.__karaoke.library.some((s) => s.live), null, { timeout: 20000 });
  const live = await p.evaluate(() => window.__karaoke.library.filter((s) => s.live).map((s) => [s.title, s.artist, s.track || 0, s.folder]));
  console.log('from Drive MP3 folder (not in the sheet yet):', JSON.stringify(live));
  assert.ok(live.some((x) => x[0] === 'Track 68' && x[2] === 68)); assert.ok(!live.some((x) => /ดาวน์โหลด/.test(x[3])));
  // main karaoke list finds them
  await p.fill('#q', 'Forever in Love'); await p.waitForTimeout(800);
  const hits = await p.$eval('#vlist', (e) => e.textContent); console.log('main list has it:', /Forever in Love/.test(hits)); assert.ok(/Forever in Love/.test(hits)); await p.fill('#q', '');
  await p.click('#btnHifi'); await p.waitForFunction(() => { const m = window.__karaoke.hifi.ml; return !m.scanning && m.tracks().some((t) => t.title === 'Loud Song'); }, null, { timeout: 30000 });
  await p.evaluate(() => { const j = document.getElementById('job'); if (j) j.hidden = true; const h = window.__karaoke.hifi; h.tab = 'lib'; h.renderAll(); });
  await p.click('#hifi [data-ml="v:albums"]'); await p.waitForTimeout(400);
  const al = await p.$$eval('#hifi .ml-card > b', (x) => x.map((e) => e.textContent)); console.log('albums:', JSON.stringify(al)); assert.ok(al.includes('Ep2 10$ เปลี่ยนชีวิต'));
  await p.click('#hifi .ml-card:has(b:text-is("Ep2 10$ เปลี่ยนชีวิต"))'); await p.waitForTimeout(300);
  await p.click('#hifi .ml-acts .primary'); await p.waitForFunction(() => { const h = window.__karaoke.hifi; return h.playing && h.active && h.active.a.currentTime > 0.3; }, null, { timeout: 20000 });
  console.log('playing from Drive:', await p.evaluate(() => window.__karaoke.hifi.cur.title));
  await p.click('#hifi [data-ml="refresh"]'); await p.waitForTimeout(1500);
  await p.screenshot({ path: OUT + '/mp3live.png' });
  console.log('page errors:', JSON.stringify(errs)); assert.strictEqual(errs.length, 0);
  await b.close(); console.log('MP3 LIVE OK');
})().catch((e) => { console.error('FAIL', e); process.exit(1); });
