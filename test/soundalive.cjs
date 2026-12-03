const { chromium } = require('playwright');
const assert = require('assert');
(async () => {
  const browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 820 } });
  await ctx.addInitScript(() => { const set = (k, v) => localStorage.setItem('k.' + k, JSON.stringify(v)); set('driveBase', 'http://localhost:8787/drive/v3/files'); set('devAllowAnyUrl', true); set('url', 'http://localhost:8787/exec'); set('pin', '1234'); set('rtMock', 'ws://localhost:8787/rt'); });
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto('http://localhost:8787/');
  await p.waitForFunction(() => !document.getElementById('libCount').textContent.startsWith('0') && /เพลง/.test(document.getElementById('libCount').textContent), null, { timeout: 30000 });
  for (const q of ['PM30222', 'เอ็มพีสาม']) {
    await p.fill('#q', q); await p.waitForTimeout(300); await p.click('.vrow[data-i="0"]', { button: 'right' }); await p.waitForTimeout(200); await p.click('#smPlay');
    await p.waitForFunction(() => document.getElementById('tCur').textContent !== '0:00', null, { timeout: 60000 });
    // 1) system suspends audio -> comes back by itself
    await p.evaluate(() => window.__karaoke.engine.ctx.suspend()); await p.waitForTimeout(3000);
    const st1 = await p.evaluate(() => window.__karaoke.engine.ctx.state);
    // 2) resume refused (Safari wants a tap) -> button shows; tap -> sound back
    await p.evaluate(() => { const c = window.__karaoke.engine.ctx; c._r = c.resume; c.resume = () => Promise.resolve(); return c.suspend(); });
    await p.waitForFunction(() => !document.getElementById('audioGate').hidden, null, { timeout: 8000 });
    const txt = await p.textContent('#audioGate');
    await p.evaluate(() => { const c = window.__karaoke.engine.ctx; c.resume = c._r; });
    await p.click('#audioGate'); await p.waitForTimeout(1500);
    const st2 = await p.evaluate(() => [window.__karaoke.engine.ctx.state, document.getElementById('audioGate').hidden]);
    console.log(q, 'auto:', st1, '| gate:', txt, '| after tap:', JSON.stringify(st2));
    assert.strictEqual(st1, 'running'); assert.deepStrictEqual(st2, ['running', true]);
  }
  assert.deepStrictEqual(errs, []); console.log('SOUND ALIVE TEST PASSED'); await browser.close();
})().catch((e) => { console.error(e); process.exit(1); });
