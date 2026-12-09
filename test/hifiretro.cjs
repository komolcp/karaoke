// v4.0 retro faceplates: skin switch, 7-seg clock, visualizer, EQ window (ON/preamp/bands), balance, playlist window, YouTube visible in retro skin, screenshots
const { chromium, devices } = require('playwright'); const assert = require('assert'); const fs = require('fs');
const OUT = process.argv[2];
const FAKE_YT = fs.readFileSync(__dirname + '/youtube.cjs', 'utf8').match(/const FAKE_YT = `([\s\S]*?)`;/)[1];
async function setup(ctx) {
  await ctx.route('https://www.youtube.com/iframe_api', (r) => r.fulfill({ status: 200, contentType: 'text/javascript', body: FAKE_YT }));
  await ctx.addInitScript(() => { const set = (k, v) => localStorage.setItem('k.' + k, JSON.stringify(v)); set('driveBase', 'http://localhost:8787/drive/v3/files'); set('devAllowAnyUrl', true); set('url', 'http://localhost:8787/exec'); set('pin', '1234'); set('rtMock', 'ws://localhost:8787/rt'); });
}
(async () => {
  const b = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
  const ctx = await b.newContext({ viewport: { width: 1366, height: 900 } }); await setup(ctx);
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto('http://localhost:8787/'); await p.waitForFunction(() => window.__karaoke && window.__karaoke.library.filter((s) => s.kind === 'audio').length >= 2, null, { timeout: 60000 }); await p.waitForTimeout(800);
  const H = (fn, a) => p.evaluate(fn, a);
  await p.click('#btnHifi'); await p.waitForSelector('#hifi:not([hidden])'); await p.click('#hifi [data-ml="v:songs"]'); await p.waitForTimeout(300);
  await p.click('#hifi [data-a="eq"]'); await p.selectOption('#hifi [data-x="skin"]', 'classic'); await p.waitForTimeout(300);
  assert.ok(await p.isVisible('#hifi .rt-main') && !(await p.isVisible('#hifi .hf-amp')), 'retro shown, amp hidden');
  await p.click('#hifi .hf-item:has-text("เพลงมีปก")');
  await p.click('#hifi .hf-item:has-text("เพลงเอ็มพีสาม") [data-act="add"]');
  await p.waitForFunction(() => window.__karaoke.hifi.playing && window.__karaoke.hifi.active && window.__karaoke.hifi.active.a.currentTime > 1, null, { timeout: 20000 });
  await p.waitForTimeout(600);
  const info = await H(() => ({ mq: document.querySelector('.rt-mq span').textContent, kbps: document.querySelector('.rt-info .kbps').textContent, pl: [...document.querySelectorAll('.rt-pl [data-qi]')].map((e) => e.textContent), tot: document.querySelector('.rt-tot').textContent, state: document.querySelector('.rt-state').className,
    lit: (() => { const c = document.querySelector('.rt-vis'), d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i]) n++; return n; })() }));
  console.log('retro:', JSON.stringify(info)); assert.ok(/เพลงมีปก/.test(info.mq) && info.pl.length === 2 && info.lit > 200 && /play/.test(info.state));
  // EQ window: preset, band, preamp, ON switch
  await p.selectOption('#hifi .rt-preset', 'rock'); await p.waitForTimeout(300);
  const b0 = await H(() => +window.__karaoke.hifiDsp.bands[0].gain.value.toFixed(1));
  await p.click('#hifi [data-r="eqon"]'); await p.waitForTimeout(400);
  const off = await H(() => [+window.__karaoke.hifiDsp.bands[0].gain.value.toFixed(1), document.querySelector('[data-r="eqon"]').classList.contains('on')]);
  await p.click('#hifi [data-r="eqon"]');
  await p.$eval('#hifi [data-pre]', (e) => { e.value = 6; e.dispatchEvent(new Event('input')); }); await p.waitForTimeout(300);
  const pre = await H(() => [window.__karaoke.hifi.opt.preamp, +window.__karaoke.hifi.vol.gain.value.toFixed(2)]);
  await p.$eval('#hifi .rt-bal', (e) => { e.value = -0.5; e.dispatchEvent(new Event('input')); }); await p.waitForTimeout(300);
  const pan = await H(() => +window.__karaoke.hifi.pan.pan.value.toFixed(2));
  console.log('EQ rock 60Hz:', b0, '| EQ off ->', JSON.stringify(off), '| preamp/vol gain:', JSON.stringify(pre), '| balance:', pan);
  assert.ok(b0 > 0 && off[0] === 0 && !off[1] && pan < -0.4);
  await p.$eval('#hifi [data-pre]', (e) => { e.value = 0; e.dispatchEvent(new Event('input')); }); await p.$eval('#hifi .rt-bal', (e) => { e.value = 0; e.dispatchEvent(new Event('input')); });
  // transport: pause / play / next, playlist double-click
  await p.click('#hifi [data-r="pause"]'); await p.waitForTimeout(200); assert.ok(!(await H(() => window.__karaoke.hifi.playing)));
  await p.click('#hifi [data-r="pause"]'); await p.waitForTimeout(300); assert.ok(await H(() => window.__karaoke.hifi.playing));
  await p.dblclick('#hifi .rt-pl [data-qi="1"]'); await p.waitForTimeout(1500);
  console.log('after playlist dblclick:', await p.textContent('#hifi .rt-mq span'));
  await p.click('#hifi .rt-time'); await p.waitForTimeout(200); console.log('remaining-time mode:', await H(() => window.__karaoke.hifi.retro.remain));
  // screenshots of several skins
  for (const sk of ['classic', 'steel', 'gold', 'neon', 'matrix', 'wood', 'ice', 'candy', 'carbon']) { await H((s) => window.__karaoke.hifi.setSkin(s), sk); await p.waitForTimeout(450); await p.screenshot({ path: `${OUT}/retro-${sk}.png` }); }
  // skin menu
  await p.click('#hifi [data-r="skin"]'); await p.waitForTimeout(200); await p.screenshot({ path: OUT + '/retro-menu.png' });
  await p.click('#hifi .rt-skins [data-skin="neon"]'); console.log('skin via menu:', await H(() => document.getElementById('hifi').dataset.skin));
  // YouTube stays visible in a retro skin, and moves back to the amp
  await p.click('#hifi [data-htab="yt"]'); await p.fill('#hifi .hf-search input', 'https://youtu.be/aaaaaaaaaa1'); await p.waitForTimeout(300); await p.click('#hifi .hf-item');
  await p.waitForFunction(() => window.__karaoke.hifi.cur && window.__karaoke.hifi.cur.src === 'yt' && window.__karaoke.hifi.playing, null, { timeout: 10000 });
  const ytv = await p.isVisible('#hifi .rt-main .hf-yt'); console.log('youtube visible in retro skin:', ytv); assert.ok(ytv);
  await p.screenshot({ path: OUT + '/retro-yt.png' });
  await H(() => window.__karaoke.hifi.setSkin('amp')); await p.waitForFunction(() => window.__karaoke.hifi.playing && window.__karaoke.hifi.yt, null, { timeout: 10000 });
  const ampYt = await p.isVisible('#hifi .hf-display .hf-yt'); console.log('back to amp, youtube visible:', ampYt); assert.ok(ampYt);
  console.log('saved skin:', await H(() => JSON.parse(localStorage.getItem('k.hifiOpt')).skin));
  await H(() => window.__karaoke.hifi.setSkin('classic'));
  // phone
  const ph = await b.newContext({ ...devices['iPhone 13'] }); await setup(ph); const pp = await ph.newPage(); pp.on('pageerror', (e) => errs.push(e.message));
  await pp.addInitScript(() => localStorage.setItem('k.hifiOpt', JSON.stringify({ skin: 'gold', crossfade: 4, repeat: 'all' })));
  await pp.goto('http://localhost:8787/'); await pp.waitForFunction(() => window.__karaoke && window.__karaoke.library.length > 0, null, { timeout: 60000 });
  await pp.evaluate(() => document.getElementById('btnHifi').click()); await pp.waitForTimeout(800);
  const ov = await pp.evaluate(() => document.querySelector('#hifi').scrollWidth > document.querySelector('#hifi').clientWidth + 1); console.log('phone horizontal overflow:', ov); assert.ok(!ov);
  await pp.screenshot({ path: OUT + '/retro-phone.png' });
  console.log('page errors:', JSON.stringify(errs)); assert.strictEqual(errs.length, 0);
  await b.close(); console.log('RETRO OK');
})().catch((e) => { console.error('FAIL', e); process.exit(1); });
