// Medley: MIDI->MIDI crossfade (second synth), MIDI->MP3 crossfade, status, mixer + knob + jump controls
const { chromium } = require('playwright');
const fs = require('fs');
const OUT = process.argv[2];
const logs = []; const L = (...a) => logs.push(a.join(' '));
(async () => {
  const browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 860 } });
  await ctx.addInitScript(() => { const set = (k, v) => localStorage.setItem('k.' + k, JSON.stringify(v)); set('driveBase', 'http://localhost:8787/drive/v3/files'); set('devAllowAnyUrl', true); set('url', 'http://localhost:8787/exec'); set('pin', '1234'); set('rtMock', 'ws://localhost:8787/rt'); set('medley', { mode: 'fade', fade: 6, short: 75 }); });
  const p = await ctx.newPage();
  p.on('pageerror', (e) => L('PAGEERROR', e.message));
  await p.goto('http://localhost:8787/');
  await p.waitForFunction(() => /\d{5}/.test(document.getElementById('roomChip').textContent) && /เพลง/.test(document.getElementById('libCount').textContent) && !document.getElementById('libCount').textContent.startsWith('0'), null, { timeout: 30000 });
  await p.waitForTimeout(1000);
  const add = async (q, mod = 'Enter') => { await p.fill('#q', q); await p.waitForTimeout(150); await p.keyboard.press(mod); };
  await add('PM30222', 'Control+Enter');
  await p.waitForFunction(() => document.getElementById('tCur').textContent !== '0:00', null, { timeout: 60000 });
  await add('T00001'); await add('เอ็มพีสาม');
  await p.fill('#q', '');
  await p.waitForTimeout(2500); // prefetch next
  // mixer: mute ch 2 via meter tap, solo via mixer modal
  await p.click('.meter[data-ch="1"]'); await p.waitForTimeout(600);
  L('ch2 muted:', JSON.stringify(await p.evaluate(() => window.__karaoke.engine.mix.mute.slice(0, 4))));
  await p.click('#btnMixer'); await p.waitForTimeout(400);
  await p.screenshot({ path: OUT + '/m1-mixer.png' });
  await p.click('.mixrow[data-ch="4"] .s'); await p.waitForTimeout(300);
  L('solo:', JSON.stringify(await p.evaluate(() => window.__karaoke.engine.mix.solo.indexOf(true))));
  await p.click('#mixReset'); await p.click('#mixerModal [data-close]');
  // knob: wheel
  const kb = await p.locator('#knob').boundingBox();
  await p.mouse.move(kb.x + kb.width / 2, kb.y + kb.height / 2); await p.mouse.wheel(0, 300); await p.waitForTimeout(200);
  L('master after wheel down:', await p.textContent('#masterVal'));
  // jump buttons
  const t1 = await p.evaluate(() => window.__karaoke.engine.time); await p.click('#btnFwd'); await p.waitForTimeout(400);
  L('fwd jump ~', ((await p.evaluate(() => window.__karaoke.engine.time)) - t1).toFixed(1));
  // MIDI -> MIDI crossfade: seek close to the end
  await p.evaluate(() => { const e = window.__karaoke.engine; e.time = e.duration - 10; });
  await p.waitForFunction(() => /→/.test(document.getElementById('kpStatus').textContent), null, { timeout: 20000 }).then(() => L('status during fade:', 'ok'), () => L('status during fade: NOT SEEN'));
  const dk = await p.evaluate(() => window.__karaoke.engine.decks.map((d) => d.name + ':' + d.kind + ':' + d.gain.gain.value.toFixed(2)));
  L('decks during fade:', JSON.stringify(dk), 'status:', await p.textContent('#kpStatus'));
  await p.screenshot({ path: OUT + '/m2-fade.png' });
  await p.waitForTimeout(8000);
  L('after fade: np=', await p.textContent('#kpTitle'), 'code', await p.evaluate(() => window.__karaoke.current && window.__karaoke.current.code), 'decks', JSON.stringify(await p.evaluate(() => window.__karaoke.engine.decks.map((d) => d.name + ':' + d.kind))), 'q', JSON.stringify(await p.evaluate(() => window.__karaoke.queue.map((x) => x.title))));
  // MIDI -> MP3 crossfade
  await p.evaluate(() => { const e = window.__karaoke.engine; e.time = e.duration - 9; });
  await p.waitForTimeout(9000);
  L('after 2nd fade: np=', await p.textContent('#kpTitle'), 'kind', await p.evaluate(() => window.__karaoke.engine.kind), 'active', await p.evaluate(() => window.__karaoke.engine.d.name));
  L('meters title:', await p.textContent('#metersTitle'));
  await p.screenshot({ path: OUT + '/m3-mp3.png' });
  // medley modal
  await p.click('#btnMedley'); await p.waitForTimeout(300);
  await p.click('input[name=medMode][value=short]'); await p.waitForTimeout(200);
  L('medley mode now:', await p.evaluate(() => window.__karaoke.medley.mode), 'btn:', await p.textContent('#medleyLbl'));
  await p.screenshot({ path: OUT + '/m4-medley.png' });
  await browser.close();
  fs.writeFileSync(OUT + '/medley-log.txt', logs.join('\n'));
})().catch((e) => { fs.writeFileSync(OUT + '/medley-log.txt', logs.join('\n') + '\nFAIL ' + e.stack); process.exit(1); });
