const { chromium, devices } = require('playwright');
const assert = require('assert');
const OUT = process.argv[2];
async function dev(browser, opts, name) {
  const ctx = await browser.newContext(opts);
  await ctx.addInitScript((n) => {
    const set = (k, v) => localStorage.setItem('k.' + k, JSON.stringify(v));
    set('driveBase', 'http://localhost:8787/drive/v3/files'); set('devAllowAnyUrl', true);
    set('url', 'http://localhost:8787/exec'); set('pin', '1234'); set('rtMock', 'ws://localhost:8787/rt'); set('deviceName', n);
  }, name);
  const p = await ctx.newPage(); p.errs = []; p.on('pageerror', (e) => p.errs.push(e.message));
  await p.goto('http://localhost:8787/');
  await p.waitForFunction(() => /\d{5}/.test(document.getElementById('roomChip').textContent) && !document.getElementById('libCount').textContent.startsWith('0'), null, { timeout: 30000 });
  return p;
}
const chip = (p) => p.textContent('#roomChip');
(async () => {
  const browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
  const A = await dev(browser, { viewport: { width: 1366, height: 860 } }, 'คอม');
  const code = (await chip(A)).match(/\d{5}/)[0];
  await A.fill('#q', 'PM30222'); await A.waitForTimeout(300); await A.click('.vrow[data-i="0"]', { button: 'right' }); await A.waitForTimeout(200); await A.click('#smPlay');
  await A.waitForFunction(() => document.getElementById('tCur').textContent !== '0:00', null, { timeout: 60000 });
  const B = await dev(browser, { ...devices['iPad (gen 7)'] }, 'ไอแพด');
  await B.evaluate((c) => window.__karaoke.room.joinCopy(c), code); await B.waitForTimeout(2500);
  console.log('B chip', await chip(B));
  // Copy quits: master keeps playing
  await B.click('#btnQuit'); await B.waitForTimeout(300);
  console.log('B ask:', await B.textContent('#askText'));
  await B.click('#askOk'); await B.waitForTimeout(2500);
  assert.ok(await B.isVisible('#quitScreen'), 'B closed screen');
  const t1 = await A.textContent('#tCur'); await A.waitForTimeout(1500); const t2 = await A.textContent('#tCur');
  console.log('A still playing', t1, '->', t2); assert.notStrictEqual(t1, t2);
  await B.screenshot({ path: OUT + '/q1-closed.png' });
  // reopen B as copy again, then master quits -> B lost
  await B.click('#qsReopen'); await B.waitForFunction(() => /\d{5}/.test(document.getElementById('roomChip').textContent), null, { timeout: 30000 });
  await B.evaluate((c) => window.__karaoke.room.joinCopy(c), code); await B.waitForTimeout(2500);
  await A.click('#btnQuit'); await A.waitForTimeout(300);
  console.log('A ask:', await A.textContent('#askText'));
  await A.screenshot({ path: OUT + '/q0-ask.png' });
  await A.click('#askOk'); await A.waitForTimeout(3000);
  assert.ok(await A.isVisible('#quitScreen'));
  const playing = await A.evaluate(() => !!(window.__karaoke.engine.kind && !window.__karaoke.engine.paused));
  assert.ok(!playing, 'A stopped');
  await B.waitForFunction(() => !document.getElementById('lostBar').hidden, null, { timeout: 20000 });
  console.log('B lost bar shown');
  console.log('errors', JSON.stringify([...A.errs, ...B.errs]));
  assert.deepStrictEqual([...A.errs, ...B.errs], []);
  console.log('QUIT TEST PASSED');
  await browser.close();
})().catch((e) => { console.error(e); process.exit(1); });
