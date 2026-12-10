// v4.3: "จัดระเบียบ" — propose album/folder and song/file names for the Drive MP3 folder, fill unnamed tracks from the
// YouTube clip's chapters, rename in Drive, and the library follows
const { chromium } = require('playwright'); const assert = require('assert');
const OUT = process.argv[2];
(async () => {
  const b = await chromium.launch(); const ctx = await b.newContext({ viewport: { width: 1366, height: 900 } });
  await ctx.addInitScript(() => { const set = (k, v) => localStorage.setItem('k.' + k, JSON.stringify(v)); set('driveBase', 'http://localhost:8787/drive/v3/files'); set('devAllowAnyUrl', true); set('url', 'http://localhost:8787/exec'); set('pin', '1234'); set('rtMock', 'ws://localhost:8787/rt'); });
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto('http://localhost:8787/'); await p.waitForFunction(() => window.__karaoke && window.__karaoke.library.filter((s) => /MP3\//.test(s.folder || '')).length >= 9, null, { timeout: 90000 });
  await p.click('#btnHifi'); await p.waitForFunction(() => { const m = window.__karaoke.hifi.ml; return !m.scanning && m.tags.size >= 12; }, null, { timeout: 30000 });
  await p.evaluate(() => { const j = document.getElementById('job'); if (j) j.hidden = true; const h = window.__karaoke.hifi; h.tab = 'lib'; h.renderAll(); });
  await p.click('#hifi [data-ml="organize"]'); await p.waitForSelector('.org .org-al', { timeout: 20000 });
  const props = await p.$$eval('.org .org-al', (x) => x.map((e) => [e.querySelector('.org-old').textContent.trim(), ((e.querySelector('.org-ah .org-new') || {}).textContent || '(top)').replace(/\s+/g, ' ').trim()]));
  console.log('albums:', JSON.stringify(props, null, 0));
  assert.ok(props.some(([o, n]) => /Rod Stewart/.test(o) && /Rod Stewart, Bryan Adams, Bee Gees, Phil Collins - Soft Rock Love Songs 70s 80s/.test(n)));
  assert.ok(props.some(([o, n]) => /Beautiful/.test(o) && /→ Beautiful Songs รวมเพลงสากลเพราะๆฟังสบายๆ$/.test(n.trim())));
  // chapters from YouTube for the "Track N" album
  const beau = p.locator('.org .org-al', { hasText: 'Let the music flow' });
  await beau.locator('[data-o="yt"]').click(); await p.waitForFunction(() => [...document.querySelectorAll('.org .org-al')].some((e) => /Fading Love/.test(e.innerHTML)), null, { timeout: 15000 });
  const songs = await beau.locator('.org-s .org-new').allTextContents(); console.log('from chapters:', JSON.stringify(songs)); assert.ok(/01\. Kenny G - Fading Love\.mp3/.test(songs[0]) && /05\. Ocean Eyes\.mp3/.test(songs[4]));
  // manual edit
  const ep = p.locator('.org .org-al', { hasText: 'Ep2' }); await ep.locator('[data-o="toggle"]').click().catch(() => { });
  const ep2 = p.locator('.org .org-al', { hasText: 'Ep2' });
  if (!(await ep2.locator('.org-s').count())) await ep2.locator('[data-o="toggle"]').click();
  await ep2.locator('.org-s').nth(0).locator('.ti').fill('บทนำ'); await ep2.locator('[data-f="artist"]').fill('อิทธิพัทร์ จินดามณี'); await ep2.locator('[data-f="album"]').fill('10$ เปลี่ยนชีวิต EP2');
  console.log('summary:', await p.textContent('.org-sum'));
  await p.screenshot({ path: OUT + '/organizer.png' });
  await p.click('.org [data-o="apply"]'); console.log('confirm button:', await p.textContent('.org [data-o="apply"]'));
  await p.click('.org [data-o="apply"]');
  await p.waitForSelector('.org', { state: 'hidden', timeout: 60000 });
  // Drive now has the new names
  const names = await p.evaluate(async () => { const be = window.__karaoke.be || null; const r = await fetch('http://localhost:8787/drive/v3/files?q=' + encodeURIComponent("name = 'MP3'"), { headers: { Authorization: 'Bearer tok-1' } }); return (await r.json()).files.length; });
  await p.waitForTimeout(1500);
  const lib = await p.evaluate(() => window.__karaoke.library.filter((s) => /MP3\//.test(s.folder || '')).map((s) => [s.folder.replace(/^MP3\//, ''), s.track || 0, s.artist, s.title]).sort((a, b) => (a[0] + a[1]).localeCompare(b[0] + b[1])));
  console.log('library after:', JSON.stringify(lib));
  assert.ok(lib.some((r) => r[0] === 'Beautiful Songs รวมเพลงสากลเพราะๆฟังสบายๆ' && r[1] === 1 && r[2] === 'Kenny G' && r[3] === 'Fading Love'));
  assert.ok(lib.some((r) => r[0] === 'อิทธิพัทร์ จินดามณี - 10$ เปลี่ยนชีวิต EP2' && r[1] === 1 && r[3] === 'บทนำ'));
  assert.ok(!lib.some((r) => /views|Let the music flow|🎵/.test(r[0])));
  await p.evaluate(() => { const h = window.__karaoke.hifi; h.lib.view = { v: 'albums' }; h.renderList(); }); await p.waitForTimeout(500);
  const al = await p.$$eval('#hifi .ml-card', (x) => x.map((e) => e.querySelector(':scope > b').textContent + ' / ' + e.querySelector('small').textContent)); console.log('albums in library:', JSON.stringify(al));
  assert.ok(al.some((a) => /^10\$ เปลี่ยนชีวิต EP2 \/ อิทธิพัทร์ จินดามณี/.test(a)));
  await p.screenshot({ path: OUT + '/organizer-after.png' });
  console.log('page errors:', JSON.stringify(errs)); assert.strictEqual(errs.length, 0);
  await b.close(); console.log('ORGANIZER OK');
})().catch((e) => { console.error('FAIL', e); process.exit(1); });
