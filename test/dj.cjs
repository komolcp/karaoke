// v3.3 DJ mixer: sampler pads, filter/echo/talk-over on the music bus, own sound from a file, Copy -> Master
const { chromium, devices } = require('playwright'); const assert = require('assert');
const OUT = process.argv[2], WAV = process.argv[3];
async function dev(b, opts, name) {
  const ctx = await b.newContext(opts);
  await ctx.addInitScript((n) => { const set = (k, v) => localStorage.setItem('k.' + k, JSON.stringify(v)); set('driveBase', 'http://localhost:8787/drive/v3/files'); set('devAllowAnyUrl', true); set('url', 'http://localhost:8787/exec'); set('pin', '1234'); set('rtMock', 'ws://localhost:8787/rt'); set('deviceName', n); }, name);
  const p = await ctx.newPage(); p.errs = []; p.on('pageerror', (e) => p.errs.push(e.message));
  await p.goto('http://localhost:8787/');
  await p.waitForFunction(() => /\d{5}/.test(document.getElementById('roomChip').textContent) && window.__karaoke && window.__karaoke.library.length > 0, null, { timeout: 30000 });
  await p.waitForTimeout(1200); return p;
}
(async () => {
  const b = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
  const A = await dev(b, { viewport: { width: 1280, height: 860 } }, 'คอม');
  // play an MP3 so music runs through the bus
  await A.fill('#q', 'เอ็มพีสาม'); await A.waitForTimeout(300); await A.dblclick('.vrow[data-i="0"]');
  await A.waitForFunction(() => document.getElementById('tCur').textContent !== '0:00', null, { timeout: 30000 });
  await A.click('#btnDj'); await A.waitForTimeout(300);
  const pads = await A.$$eval('#djPads .djpad', (x) => x.map((e) => e.querySelector('b').textContent)); console.log('pads:', pads.length, pads.join(' | '));
  assert.strictEqual(pads.length, 16);
  for (let i = 0; i < 12; i++) { await A.click(`#djPads .djpad:nth-child(${i + 1})`); await A.waitForTimeout(60); }
  const playing = await A.evaluate(() => [...window.__karaoke.sampler.voices.keys()]); console.log('sounding now:', playing.join(' '));
  await A.screenshot({ path: OUT + '/dj-pc.png' });
  await A.click('#djPads .djpad:nth-child(2)'); // siren again = stop
  console.log('siren stopped:', !(await A.evaluate(() => window.__karaoke.sampler.isPlaying('siren'))));
  // filter, echo (hold), talk-over (hold)
  await A.evaluate(() => { const r = document.getElementById('djFilter'); r.value = -0.8; r.dispatchEvent(new Event('input')); });
  await A.waitForTimeout(500);
  const lp = await A.evaluate(() => Math.round(window.__karaoke.djBus.lp.frequency.value)); console.log('low-pass Hz after -80%:', lp, '|', await A.textContent('#djFilterVal')); assert.ok(lp < 1500);
  const eb = await A.$eval('#djEcho', (e) => { const r = e.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; });
  await A.mouse.move(...eb); await A.mouse.down(); await A.waitForTimeout(150);
  const echoOn = await A.evaluate(() => window.__karaoke.djBus.echoOn); await A.mouse.up(); await A.waitForTimeout(100);
  const echoOff = await A.evaluate(() => window.__karaoke.djBus.echoOn); console.log('echo while held:', echoOn, 'after release:', echoOff);
  assert.ok(echoOn && !echoOff);
  await A.click('#djFilterReset');
  // own sound from a file
  await A.click('#djPads .djpad:nth-child(13)'); await A.waitForSelector('#djEdit:not([hidden])');
  await A.setInputFiles('#djFile', WAV); await A.waitForFunction(() => /พร้อมใช้/.test(document.getElementById('djEditInfo').textContent), null, { timeout: 10000 });
  console.log('editor:', await A.textContent('#djEditInfo')); await A.fill('#djEditName', 'บี๊บ'); await A.click('#djSave'); await A.waitForTimeout(400);
  await A.click('#djPads .djpad:nth-child(13)'); await A.waitForTimeout(100);
  console.log('own pad:', await A.$eval('#djPads .djpad:nth-child(13)', (e) => e.innerText.replace(/\s+/g, ' ')), 'playing', await A.evaluate(() => window.__karaoke.sampler.isPlaying('my0')));
  await A.reload(); await A.waitForFunction(() => window.__karaoke && window.__karaoke.library.length > 0, null, { timeout: 30000 }); await A.waitForTimeout(1000);
  await A.click('#btnDj'); await A.waitForTimeout(300);
  const kept = await A.$eval('#djPads .djpad:nth-child(13) b', (e) => e.textContent); console.log('own pad after reload:', kept); assert.strictEqual(kept, 'บี๊บ');
  await A.click('#djModal [data-close]');
  // phone joins as Copy and sends pads to the Master
  const code = (await A.textContent('#roomChip')).match(/\d{5}/)[0];
  const P = await dev(b, { ...devices['iPhone 13'] }, 'มือถือ');
  await P.click('#roomChip'); await P.waitForTimeout(300); await P.fill('#joinCode', code); await P.click('#btnJoin');
  await P.waitForFunction(() => /Copy|สำเนา/i.test(document.getElementById('roomChip').className + document.getElementById('roomChip').textContent) || document.getElementById('roomChip').classList.contains('copy'), null, { timeout: 15000 }).catch(() => { });
  await P.click('#roomModal [data-close]').catch(() => { });
  await P.evaluate(() => document.getElementById('btnDj').click()); await P.waitForTimeout(300);
  console.log('phone send row visible:', await P.isVisible('#djSendRow'));
  await P.check('#djToMaster'); await P.tap('#djPads .djpad:nth-child(1)'); await P.waitForTimeout(600);
  const got = await A.evaluate(() => window.__karaoke.sampler.isPlaying('horn')); console.log('Master plays the horn from the phone:', got);
  await P.screenshot({ path: OUT + '/dj-phone.png' });
  assert.ok(got);
  console.log('errors', JSON.stringify(A.errs.concat(P.errs))); assert.strictEqual(A.errs.length + P.errs.length, 0);
  console.log('DJ TEST PASSED'); await b.close();
})().catch((e) => { console.error('FAIL', e); process.exit(1); });
