const { chromium } = require('playwright');
const assert = require('assert');
(async () => {
  const browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 820 } });
  await ctx.addInitScript(() => { const set = (k, v) => localStorage.setItem('k.' + k, JSON.stringify(v)); set('driveBase', 'http://localhost:8787/drive/v3/files'); set('devAllowAnyUrl', true); set('url', 'http://localhost:8787/exec'); set('pin', '1234'); set('rtMock', 'ws://localhost:8787/rt'); });
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto('http://localhost:8787/');
  await p.waitForFunction(() => !document.getElementById('libCount').textContent.startsWith('0') && /เพลง/.test(document.getElementById('libCount').textContent), null, { timeout: 30000 });
  await p.fill('#q', 'PM30222'); await p.waitForTimeout(300); await p.click('.vrow[data-i="0"]', { button: 'right' }); await p.waitForTimeout(200); await p.click('#smPlay');
  await p.waitForFunction(() => document.getElementById('tCur').textContent !== '0:00', null, { timeout: 60000 });
  const r = await p.evaluate(async () => {
    const K = window.__karaoke, eng = K.engine, st = K.stage;
    const t0 = performance.now(); let base = 30, seekAt = null;
    // jittery clock: true time + saw-tooth error that drops 0.3 s every 0.5 s (like an iPad audio clock snapping back)
    Object.defineProperty(eng, 'time', { configurable: true, get() { const el = (performance.now() - t0) / 1000; const trueT = (seekAt != null && el > seekAt ? base - 20 : base) + el; return trueT + ((el % 0.5) / 0.5) * 0.3; }, set(v) { } });
    const seen = []; const orig = st.draw.bind(st); st.draw = (t, s) => { seen.push([(performance.now() - t0) / 1000, t]); return orig(t, s); };
    await new Promise((res) => setTimeout(res, 3000));
    seekAt = 3.0; await new Promise((res) => setTimeout(res, 1500));
    st.draw = orig; delete eng.time;
    let back = 0, maxBack = 0, seekSeen = false;
    for (let i = 1; i < seen.length; i++) { const d = seen[i][1] - seen[i - 1][1]; if (d < -1) seekSeen = true; else if (d < 0) { back++; maxBack = Math.min(maxBack, d); } }
    return { frames: seen.length, back, maxBack, seekSeen, last: seen[seen.length - 1][1] };
  });
  console.log(JSON.stringify(r));
  assert.strictEqual(r.back, 0, 'never steps back'); assert.ok(r.seekSeen, 'real seek applied'); assert.deepStrictEqual(errs, []);
  console.log('SMOOTH TEST PASSED'); await browser.close();
})().catch((e) => { console.error(e); process.exit(1); });
