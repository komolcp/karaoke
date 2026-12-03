// two libraries: main (8787) + a second Google account (8788); add it in settings, merged list, filter, play from lib 2, copy without lib 2
const { chromium, devices } = require('playwright');
const assert = require('assert');
const OUT = process.argv[2];
async function dev(browser, opts, name) {
  const ctx = await browser.newContext(opts);
  await ctx.addInitScript((n) => { const set = (k, v) => localStorage.setItem('k.' + k, JSON.stringify(v)); set('devDriveFromUrl', true); set('devAllowAnyUrl', true); set('url', 'http://localhost:8787/exec'); set('pin', '1234'); set('rtMock', 'ws://localhost:8787/rt'); set('deviceName', n); }, name);
  const p = await ctx.newPage(); p.errs = []; p.on('pageerror', (e) => p.errs.push(e.message));
  await p.goto('http://localhost:8787/');
  await p.waitForFunction(() => /\d{5}/.test(document.getElementById('roomChip').textContent) && /เพลง/.test(document.getElementById('libCount').textContent) && !document.getElementById('libCount').textContent.startsWith('0'), null, { timeout: 60000 });
  return p;
}
(async () => {
  const browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
  const A = await dev(browser, { viewport: { width: 1366, height: 860 } }, 'คอม');
  await A.waitForTimeout(3000);
  const n1 = await A.evaluate(() => window.__karaoke.library.length);
  // add library 2 in settings
  await A.click('#btnSettings'); await A.waitForTimeout(300);
  await A.fill('#libName', 'บัญชีสอง'); await A.fill('#libUrl', 'http://localhost:8788/exec'); await A.fill('#libPin', '1234');
  await A.click('#libAdd');
  await A.waitForFunction(() => document.querySelectorAll('#libList .lib-row').length === 1, null, { timeout: 15000 });
  // lib 2 is empty until scanned: update song list (scans both)
  await A.click('#btnRescan');
  await A.waitForFunction(() => window.__karaoke.library.some((s) => s.title === 'เก็บทรงไม่อยู่' && s.src), null, { timeout: 120000 });
  const lib = await A.evaluate(() => window.__karaoke.library.map((s) => [s.title, s.src || 'main']));
  console.log('library', JSON.stringify(lib));
  assert.ok(lib.some(([t, s]) => t === 'เพลงบัญชีสอง' && s !== 'main'));
  // filter to lib 2
  const opts = await A.$$eval('#libSel option', (o) => o.map((x) => x.value));
  await A.selectOption('#libSel', opts[2]); await A.waitForTimeout(300);
  console.log('filter lib2:', await A.textContent('#libCount'));
  await A.selectOption('#libSel', 'all');
  // play the EMK from lib 2
  await A.fill('#q', 'เก็บทรง'); await A.waitForTimeout(400);
  console.log('rows:', await A.$$eval('.vrow', (r) => r.filter((x) => x.style.display !== 'none').map((x) => x.textContent)));
  await A.click('.vrow[data-i="0"]', { button: 'right' }); await A.waitForTimeout(200); await A.click('#smPlay');
  await A.waitForTimeout(4000);
  console.log('toasts:', await A.evaluate(() => [...document.querySelectorAll('.toast')].map((x) => x.textContent).join(' | ')), 'msg', await A.evaluate(() => window.__karaoke.current && window.__karaoke.current.title));
  await A.waitForFunction(() => document.getElementById('tCur').textContent !== '0:00', null, { timeout: 60000 });
  console.log('playing from lib2:', await A.evaluate(() => [window.__karaoke.current.title, window.__karaoke.current.src]));
  await A.screenshot({ path: OUT + '/libs-A.png' });
  // a copy device without lib 2: no crash, clear message
  const code = (await A.textContent('#roomChip')).match(/\d{5}/)[0];
  const B = await dev(browser, { ...devices['iPad (gen 7)'] }, 'ไอแพด');
  await B.evaluate((c) => window.__karaoke.room.joinCopy(c), code);
  await B.waitForFunction(() => /ยังไม่ได้เพิ่มคลังเพลง/.test([...document.querySelectorAll('.toast')].map((x) => x.textContent).join(' ')), null, { timeout: 20000 });
  console.log('copy message:', await B.evaluate(() => [...document.querySelectorAll('.toast')].map((x) => x.textContent).join(' | ')));
  console.log('errors', JSON.stringify([...A.errs, ...B.errs]));
  assert.deepStrictEqual([...A.errs, ...B.errs], []);
  console.log('LIBS TEST PASSED'); await browser.close();
})().catch((e) => { console.error(e); process.exit(1); });
