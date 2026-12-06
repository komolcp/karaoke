// Master/Copy sync: lost 'state' messages are noticed and repaired; clock measured; sync light
const { chromium, devices } = require('playwright');
const assert = require('assert');
async function dev(browser, opts, name) {
  const ctx = await browser.newContext(opts);
  await ctx.addInitScript((n) => { const set = (k, v) => localStorage.setItem('k.' + k, JSON.stringify(v)); set('driveBase', 'http://localhost:8787/drive/v3/files'); set('devAllowAnyUrl', true); set('url', 'http://localhost:8787/exec'); set('pin', '1234'); set('rtMock', 'ws://localhost:8787/rt'); set('deviceName', n); }, name);
  const p = await ctx.newPage(); p.errs = []; p.on('pageerror', (e) => p.errs.push(e.message));
  await p.goto('http://localhost:8787/');
  await p.waitForFunction(() => /\d{5}/.test(document.getElementById('roomChip').textContent) && /เพลง/.test(document.getElementById('libCount').textContent) && !document.getElementById('libCount').textContent.startsWith('0'), null, { timeout: 60000 });
  return p;
}
const q = (p) => p.evaluate(() => window.__karaoke.queue.map((x) => x.uid).join(','));
(async () => {
  const browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
  const A = await dev(browser, { viewport: { width: 1366, height: 860 } }, 'คอม');
  const code = (await A.textContent('#roomChip')).match(/\d{5}/)[0];
  const B = await dev(browser, { ...devices['iPad (gen 7)'] }, 'ไอแพด');
  await B.evaluate((c) => window.__karaoke.room.joinCopy(c), code); await B.waitForTimeout(3500);
  const ci = await B.evaluate(() => window.__karaoke.room.syncInfo());
  console.log('clock:', JSON.stringify(ci)); assert.ok(ci.offset != null && ci.rtt != null, 'clock measured');
  // play something so ticks flow
  await A.evaluate(() => { const K = window.__karaoke; K.act('add', { song: K.library.find((s) => s.kind === 'midi') }); });
  await A.waitForFunction(() => document.getElementById('tCur').textContent !== '0:00', null, { timeout: 60000 });
  // the Copy loses the next 3 'state' messages
  await B.evaluate(() => { const r = window.__karaoke.room; const o = r.onMsg.bind(r); r._drop = 3; r.onMsg = (e, d) => { if (e === 'state' && r._drop > 0) { r._drop--; return; } return o(e, d); }; });
  await A.evaluate(() => { const K = window.__karaoke; const L = K.library; K.act('add', { song: L[1] }); });
  await A.waitForTimeout(300);
  await A.evaluate(() => { const K = window.__karaoke; const L = K.library; K.act('add', { song: L[2] }); });
  await A.waitForTimeout(300);
  await A.evaluate(() => { const K = window.__karaoke; const L = K.library; K.act('add', { song: L[3] }); });
  const t0 = Date.now();
  await B.waitForFunction(() => window.__karaoke.room._drop === 0, null, { timeout: 10000 });
  let light;
  for (let i = 0; i < 40; i++) { if ((await q(A)) === (await q(B))) break; if (!light) light = await B.evaluate(() => { const d = document.getElementById('syncDot'); return d && d.className; }); await B.waitForTimeout(150); }
  const fixed = (await q(A)) === (await q(B));
  console.log('queue repaired:', fixed, 'in', Date.now() - t0, 'ms | master', (await q(A)).split(',').length, 'copy', (await q(B)).split(',').length, '| resyncs', await B.evaluate(() => window.__karaoke.room.syncInfo().resyncs), '| light while broken:', light);
  assert.ok(fixed, 'copy queue matches master after lost messages');
  // timing of the lyrics: copy follow time vs master engine time
  await B.waitForTimeout(2000);
  const tm = await Promise.all([A.evaluate(() => window.__karaoke.engine.time), B.evaluate(() => window.__karaoke.followTime ? window.__karaoke.followTime() : null)]);
  console.log('master', tm[0].toFixed(3), 'copy', tm[1] && tm[1].toFixed(3));
  // sync info panel + green light
  await B.evaluate(() => document.getElementById('roomChip').click()); await B.waitForTimeout(1300);
  console.log('panel:', await B.evaluate(() => document.getElementById('syncInfo').innerText), '| light:', await B.evaluate(() => document.getElementById('syncDot').className));
  await B.screenshot({ path: process.argv[2] + '/sync-panel.png' });
  // master gone -> red
  await A.close(); await B.waitForTimeout(4500);
  console.log('after master gone light:', await B.evaluate(() => document.getElementById('syncDot') && document.getElementById('syncDot').className));
  assert.deepStrictEqual(B.errs, []); console.log('SYNC TEST PASSED'); await browser.close();
})().catch((e) => { console.error(e); process.exit(1); });
