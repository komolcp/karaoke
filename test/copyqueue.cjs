const { chromium, devices } = require('playwright');
async function dev(browser, opts, name) {
  const ctx = await browser.newContext(opts);
  await ctx.addInitScript((n) => { const set = (k, v) => localStorage.setItem('k.' + k, JSON.stringify(v)); set('driveBase', 'http://localhost:8787/drive/v3/files'); set('devAllowAnyUrl', true); set('url', 'http://localhost:8787/exec'); set('pin', '1234'); set('rtMock', 'ws://localhost:8787/rt'); set('deviceName', n); }, name);
  const p = await ctx.newPage(); p.errs = [];
  p.on('pageerror', (e) => p.errs.push('PAGEERROR ' + e.message)); p.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') p.errs.push(m.type() + ': ' + m.text().slice(0, 200)); });
  await p.goto('http://localhost:8787/');
  await p.waitForFunction(() => /\d{5}/.test(document.getElementById('roomChip').textContent) && /เพลง/.test(document.getElementById('libCount').textContent) && !document.getElementById('libCount').textContent.startsWith('0'), null, { timeout: 60000 });
  return p;
}
const qOf = (p) => p.evaluate(() => window.__karaoke.queue.map((x) => x.title));
(async () => {
  const browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
  const M = await dev(browser, { ...devices['iPad (gen 7)'] }, 'ไอแพด');
  const code = (await M.textContent('#roomChip')).match(/\d{5}/)[0];
  const C = await dev(browser, { viewport: { width: 1366, height: 860 } }, 'PC');
  await C.evaluate((c) => window.__karaoke.room.joinCopy(c), code); await C.waitForTimeout(3000);
  console.log('C chip', await C.textContent('#roomChip'));
  // 1) via UI on the PC: right-click song -> queue, and double-click
  await C.fill('#q', 'เอ็มพีสาม'); await C.waitForTimeout(300);
  await C.click('.vrow[data-i="0"]', { button: 'right' }); await C.waitForTimeout(200); await C.click('#smQueue'); await C.waitForTimeout(2500);
  console.log('after smQueue  M:', await qOf(M), 'cur', await M.evaluate(() => window.__karaoke.current && window.__karaoke.current.title), '| C:', await qOf(C));
  await C.fill('#q', 'PM30222'); await C.waitForTimeout(300); await C.dblclick('.vrow[data-i="0"]'); await C.waitForTimeout(2500);
  await C.fill('#q', 'T0000'); await C.waitForTimeout(300); await C.click('.vrow[data-i="0"]'); await C.waitForTimeout(2500);
  console.log('after more     M:', await qOf(M), 'cur', await M.evaluate(() => window.__karaoke.current && window.__karaoke.current.title), '| C:', await qOf(C));
  console.log('M queue DOM:', await M.evaluate(() => document.getElementById('queue') && document.getElementById('queue').innerText.slice(0, 200)));
  console.log('log M', JSON.stringify(await M.evaluate(() => window.__karaoke.log.slice(-12))));
  const mq = await qOf(M), cq = await qOf(C); require('assert').ok(mq.includes('ใจสั่งมาว่าฮักเจ้า'), 'double-clicked song reaches the master'); require('assert').deepStrictEqual(cq, mq); require('assert').deepStrictEqual([...M.errs, ...C.errs], []); console.log('COPY QUEUE TEST PASSED');
  console.log('M errs', JSON.stringify(M.errs.slice(0, 6))); console.log('C errs', JSON.stringify(C.errs.slice(0, 6)));
  await browser.close();
})();
