// v3: same title+artist in two folders -> one row "EMK ×2", other version in the song menu; toggle off shows both
const { chromium } = require('playwright'); const assert = require('assert');
const OUT = process.argv[2]; const BASE = 'http://localhost:8787/';
(async () => {
  const b = await chromium.launch(); const ctx = await b.newContext({ viewport: { width: 1280, height: 820 } });
  await ctx.addInitScript(() => { const set = (k, v) => localStorage.setItem('k.' + k, JSON.stringify(v));
    set('driveBase', 'http://localhost:8787/drive/v3/files'); set('devAllowAnyUrl', true); set('url', 'http://localhost:8787/exec'); set('pin', '1234'); set('rtMock', 'ws://localhost:8787/rt'); });
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto(BASE);
  await p.waitForFunction(() => /เพลง/.test(document.getElementById('libCount').textContent) && !document.getElementById('libCount').textContent.startsWith('0'), null, { timeout: 30000 });
  // scan so the copy gets its title read
  await p.waitForTimeout(1500);
  const rows = async () => p.$$eval('.vrow', (r) => r.filter((x) => x.offsetParent && x.textContent.trim()).map((x) => x.textContent.replace(/\s+/g, ' ').trim()));
  await p.fill('#q', 'ใจสั่งมาว่า'); await p.waitForTimeout(300);
  let r = await rows(); console.log('grouped:', JSON.stringify(r));
  const lib = await p.evaluate(() => window.__karaoke.library ? window.__karaoke.library.filter((s) => /PM30222/.test(s.code + s.file)).map((s) => s.title + '|' + s._dk) : null);
  console.log('lib:', JSON.stringify(lib));
  await p.click('.vrow[data-i="0"]', { button: 'right' }); await p.waitForTimeout(300);
  const vers = await p.$$eval('#smVers button', (x) => x.map((e) => e.textContent));
  console.log('versions in menu:', JSON.stringify(vers));
  await p.screenshot({ path: OUT + '/dup-menu.png' });
  await p.keyboard.press('Escape'); await p.evaluate(() => { document.getElementById('songMenu').hidden = true; });
  await p.evaluate(() => { const c = document.getElementById('chkGroupDup'); c.checked = false; c.dispatchEvent(new Event('change')); });
  await p.waitForTimeout(300); const r2 = await rows(); console.log('ungrouped:', JSON.stringify(r2));
  await p.click('#btnSettings'); await p.waitForTimeout(500); console.log('dupInfo:', await p.textContent('#dupInfo'));
  assert.strictEqual(r.length, 1); assert.ok(/×\d/.test(r[0])); assert.ok(vers.length >= 1); assert.ok(r2.length >= 2);
  console.log('errors', JSON.stringify(errs)); await b.close();
})().catch((e) => { console.error('FAIL', e.message); process.exit(1); });
