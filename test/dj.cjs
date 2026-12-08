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
  const pads = await A.$$eval('#djPads .sckey', (x) => x.map((e) => e.querySelector('b').textContent)); console.log('pads:', pads.length, pads.join(' | '));
  const voices = await A.$$eval('#scVoice .sckey', (x) => x.map((e) => e.querySelector('b').textContent)); console.log('voice fx:', voices.join(' | '));
  assert.strictEqual(pads.length, 18); assert.strictEqual(voices.length, 6);
  for (let i = 0; i < 12; i++) { await A.click(`#djPads .sckey:nth-child(${i + 1}) .cap`); await A.waitForTimeout(60); }
  const playing = await A.evaluate(() => [...window.__karaoke.sampler.voices.keys()]); console.log('sounding now:', playing.join(' '));
  await A.click('#scVoice .sckey:nth-child(1) .cap'); await A.waitForTimeout(100); await A.screenshot({ path: OUT + '/dj-pc.png' }); await A.click('#scVoice .sckey:nth-child(1) .cap');
  await A.click('#djPads .sckey:nth-child(2) .cap'); // siren again = stop
  console.log('siren stopped:', !(await A.evaluate(() => window.__karaoke.sampler.isPlaying('siren'))));
  // filter, echo (hold), talk-over (hold)
  const drag = async (sel, dy) => { const r = await A.$eval(sel + ' .kwrap', (e) => { const b = e.getBoundingClientRect(); return [b.x + b.width / 2, b.y + b.height / 2]; }); await A.mouse.move(r[0], r[1]); await A.mouse.down(); await A.mouse.move(r[0], r[1] + dy / 2, { steps: 4 }); await A.mouse.move(r[0], r[1] + dy, { steps: 4 }); await A.mouse.up(); };
  await drag('.scknob[data-k="filter"]', 70);
  await A.waitForTimeout(500);
  const lp = await A.evaluate(() => Math.round(window.__karaoke.djBus.lp.frequency.value)); console.log('low-pass Hz after turning FILTER left:', lp, '|', await A.textContent('.scknob[data-k="filter"] .kval')); assert.ok(lp < 5000);
  await A.dblclick('.scknob[data-k="filter"]'); await A.waitForTimeout(300); console.log('filter after double-click:', await A.textContent('.scknob[data-k="filter"] .kval'));
  const mic0 = await A.evaluate(() => window.__karaoke.engine.micGain.gain.value); await drag('.scknob[data-k="mic"]', -60); const mic1 = await A.evaluate(() => window.__karaoke.engine.micGain.gain.value); console.log('mic gain', mic0.toFixed(2), '->', mic1.toFixed(2), '| settings slider', await A.inputValue('#micVol')); assert.ok(mic1 > mic0);
  await drag('.scknob[data-k="treble"]', -50); await A.waitForTimeout(250); console.log('mic treble dB:', await A.evaluate(() => window.__karaoke.engine.micHigh.gain.value.toFixed(1)));
  for (const [i, m] of [[1, 'robot'], [2, 'giant'], [3, 'kid'], [5, 'mc']]) { await A.click(`#scVoice .sckey:nth-child(${i}) .cap`); await A.waitForTimeout(80); const got = await A.evaluate(() => window.__karaoke.voiceFx && window.__karaoke.voiceFx.mode); console.log('voice', m, '->', got); assert.strictEqual(got, m); }
  await A.click('#scVoice .sckey:nth-child(5) .cap'); console.log('voice off:', JSON.stringify(await A.evaluate(() => window.__karaoke.voiceFx.mode)));
  const eb = await A.$eval('#djPads .sckey:nth-child(17) .cap', (e) => { const r = e.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; });
  await A.mouse.move(...eb); await A.mouse.down(); await A.waitForTimeout(150);
  const echoOn = await A.evaluate(() => window.__karaoke.djBus.echoOn); await A.mouse.up(); await A.waitForTimeout(100);
  const echoOff = await A.evaluate(() => window.__karaoke.djBus.echoOn); console.log('echo while held:', echoOn, 'after release:', echoOff);
  assert.ok(echoOn && !echoOff);
  // own sound from a file
  await A.click('#djPads .sckey:nth-child(13) .cap'); await A.waitForSelector('#djEdit:not([hidden])');
  await A.setInputFiles('#djFile', WAV); await A.waitForFunction(() => /พร้อมใช้/.test(document.getElementById('djEditInfo').textContent), null, { timeout: 10000 });
  console.log('editor:', await A.textContent('#djEditInfo')); await A.fill('#djEditName', 'บี๊บ'); await A.click('#djSave'); await A.waitForTimeout(400);
  await A.click('#djPads .sckey:nth-child(13) .cap'); await A.waitForTimeout(100);
  console.log('own pad:', await A.$eval('#djPads .sckey:nth-child(13)', (e) => e.innerText.replace(/\s+/g, ' ')), 'playing', await A.evaluate(() => window.__karaoke.sampler.isPlaying('my0')));
  await A.reload(); await A.waitForFunction(() => window.__karaoke && window.__karaoke.library.length > 0, null, { timeout: 30000 }); await A.waitForTimeout(1000);
  await A.click('#btnDj'); await A.waitForTimeout(300);
  const kept = await A.$eval('#djPads .sckey:nth-child(13) b', (e) => e.textContent); console.log('own pad after reload:', kept); assert.strictEqual(kept, 'บี๊บ');
  await A.click('#djModal [data-close]');
  // phone joins as Copy and sends pads to the Master
  const code = (await A.textContent('#roomChip')).match(/\d{5}/)[0];
  const P = await dev(b, { ...devices['iPhone 13'] }, 'มือถือ');
  await P.click('#roomChip'); await P.waitForTimeout(300); await P.fill('#joinCode', code); await P.click('#btnJoin');
  await P.waitForFunction(() => /Copy|สำเนา/i.test(document.getElementById('roomChip').className + document.getElementById('roomChip').textContent) || document.getElementById('roomChip').classList.contains('copy'), null, { timeout: 15000 }).catch(() => { });
  await P.click('#roomModal [data-close]').catch(() => { });
  await P.evaluate(() => document.getElementById('btnDj').click()); await P.waitForTimeout(300);
  console.log('phone send row visible:', await P.isVisible('#djSendRow'));
  await P.check('#djToMaster'); await P.tap('#djPads .sckey:nth-child(1) .cap'); await P.waitForTimeout(600);
  const got = await A.evaluate(() => window.__karaoke.sampler.isPlaying('horn')); console.log('Master plays the horn from the phone:', got);
  await P.screenshot({ path: OUT + '/dj-phone.png' });
  assert.ok(got);
  console.log('errors', JSON.stringify(A.errs.concat(P.errs))); assert.strictEqual(A.errs.length + P.errs.length, 0);
  console.log('DJ TEST PASSED'); await b.close();
})().catch((e) => { console.error('FAIL', e); process.exit(1); });
