const { chromium } = require('playwright');
const assert = require('assert');
async function run(browser, mode) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 820 } });
  await ctx.addInitScript(() => { const set = (k, v) => localStorage.setItem('k.' + k, JSON.stringify(v)); set('driveBase', 'http://localhost:8787/drive/v3/files'); set('devAllowAnyUrl', true); set('url', 'http://localhost:8787/exec'); set('pin', '1234'); set('rtMock', 'ws://localhost:8787/rt'); });
  let sfFails = mode === 'sf' ? 3 : 0;
  await ctx.route('**/GeneralUser-GS.sf2', (r) => (sfFails-- > 0 ? r.abort() : r.continue()));
  if (mode === 'worklet') await ctx.addInitScript(() => { const o = AudioWorklet.prototype.addModule; AudioWorklet.prototype.addModule = function (u, ...a) { return /spessasynth/.test(u) ? Promise.reject(new DOMException('The operation is not supported', 'NotSupportedError')) : o.call(this, u, ...a); }; });
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto('http://localhost:8787/');
  await p.waitForFunction(() => !document.getElementById('libCount').textContent.startsWith('0') && /เพลง/.test(document.getElementById('libCount').textContent), null, { timeout: 30000 });
  const play = async (q) => { await p.fill('#q', q); await p.waitForTimeout(300); await p.click('.vrow[data-i="0"]', { button: 'right' }); await p.waitForTimeout(200); await p.click('#smPlay'); };
  await play('เอ็มพีสาม');
  await p.waitForFunction(() => document.getElementById('tCur').textContent !== '0:00', null, { timeout: 30000 });
  console.log(mode, 'mp3 plays');
  await play('PM30222');
  const res = await p.waitForFunction(() => {
    const t = [...document.querySelectorAll('.toast')].map((x) => x.textContent).join(' | ');
    if (window.__karaoke.engine.kind === 'midi' && document.getElementById('tCur').textContent !== '0:00') return 'midi plays';
    if (/เล่นไม่ได้/.test(t)) return t; return false;
  }, null, { timeout: 90000 });
  const out = await res.jsonValue(); console.log(mode, '->', out);
  console.log(mode, 'pageerrors', JSON.stringify(errs));
  assert.deepStrictEqual(errs, []);
  if (mode === 'sf') assert.strictEqual(out, 'midi plays');
  if (mode === 'worklet') assert.ok(/MIDI ไม่ได้/.test(out) && !/synth/.test(out));
  await ctx.close();
}
(async () => {
  const browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
  await run(browser, 'sf'); await run(browser, 'worklet');
  console.log('ENGINE FAIL TESTS PASSED'); await browser.close();
})().catch((e) => { console.error(e); process.exit(1); });
