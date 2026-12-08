// v3.1: add new songs from a .rar pack with duplicate check; then the electronic drums
const { chromium } = require('playwright'); const assert = require('assert');
const OUT = process.argv[2], RAR = process.argv[3];
(async () => {
  const b = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
  const ctx = await b.newContext({ viewport: { width: 1280, height: 860 } });
  await ctx.addInitScript(() => { const set = (k, v) => localStorage.setItem('k.' + k, JSON.stringify(v));
    set('driveBase', 'http://localhost:8787/drive/v3/files'); set('devAllowAnyUrl', true); set('url', 'http://localhost:8787/exec'); set('pin', '1234'); set('rtMock', 'ws://localhost:8787/rt'); });
  // slow the uploads a little so the progress can be watched
  await ctx.route('**/exec**', async (r) => { if (r.request().method() === 'POST' && /"upload"/.test(r.request().postData() || '')) await new Promise((x) => setTimeout(x, 700)); r.continue(); });
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message)); p.on('console', (m) => { if (m.type() === 'error') errs.push('console: ' + m.text().slice(0, 160)); });
  await p.goto('http://localhost:8787/');
  await p.waitForFunction(() => window.__karaoke && window.__karaoke.library.length > 0, null, { timeout: 30000 });
  await p.waitForTimeout(1500);
  const n0 = await p.evaluate(() => window.__karaoke.library.length);
  await p.click('#btnSettings'); await p.click('#btnAddSongs');
  await p.setInputFiles('#addFiles', RAR);
  await p.waitForSelector('#addResult:not([hidden])', { timeout: 60000 });
  console.log('open job:', await p.textContent('#jobTitle'), '|', await p.textContent('#jobText'), '|', await p.textContent('#jobPct'));
  const chips = await p.$$eval('#addSum .achip', (x) => x.map((e) => e.textContent));
  console.log('status:', await p.textContent('#addStatus')); console.log('chips:', JSON.stringify(chips));
  console.log('dest:', await p.inputValue('#addDest'), '| go:', await p.textContent('#addGoLbl'));
  const sample = await p.$$eval('#addList .arow:not(.ahead)', (r) => r.slice(0, 3).concat(r.slice(50, 53)).map((x) => x.innerText.replace(/\s+/g, ' ')));
  console.log('rows:', JSON.stringify(sample, null, 1));
  await p.screenshot({ path: OUT + '/add-1.png' });
  const nNew = await p.evaluate(() => document.querySelectorAll('#addList .arow.on').length);
  assert.ok(nNew >= 45 && nNew <= 50, 'about 50 new songs (EMK chosen over NCN)');
  await p.click('#addGo');
  await p.waitForFunction(() => { const t = +document.getElementById('jobPct').textContent.replace('%', ''); return t > 3 && t < 90; }, null, { timeout: 60000 });
  await p.waitForTimeout(250);
  console.log('mid upload:', await p.textContent('#jobPct'), '|', await p.textContent('#jobText'), '|', await p.textContent('#jobSub'));
  console.log('steps:', await p.$$eval('#jobSteps li', (x) => x.map((l) => l.className + ':' + l.textContent).join(' / ')));
  console.log('rows sent so far:', await p.$$eval('#addList .arow.sent', (x) => x.length), 'sending:', await p.$$eval('#addList .arow.sending', (x) => x.length));
  await p.screenshot({ path: OUT + '/add-progress.png' });
  await p.waitForFunction(() => /เพิ่มเพลงใหม่แล้ว/.test(document.getElementById('addStatus').textContent) || [...document.querySelectorAll('.toast')].some((t) => /ไม่สำเร็จ/.test(t.textContent)), null, { timeout: 120000 });
  console.log('after upload:', await p.textContent('#addStatus'));
  await p.waitForFunction(() => document.getElementById('job').classList.contains('ok'), null, { timeout: 30000 });
  console.log('job done:', await p.textContent('#jobPct'), '|', await p.textContent('#jobText'), '|', await p.textContent('#jobSub'));
  await p.screenshot({ path: OUT + '/add-done.png' });
  const n1 = await p.evaluate(() => window.__karaoke.library.length); console.log('library', n0, '->', n1);
  assert.strictEqual(n1 - n0, nNew);
  const chips2 = await p.$$eval('#addSum .achip', (x) => x.map((e) => e.textContent)); console.log('chips after:', JSON.stringify(chips2));
  await p.screenshot({ path: OUT + '/add-2.png' });
  // pick the same pack again: nothing new
  await p.setInputFiles('#addFiles', RAR);
  await p.waitForFunction(() => /อ่านแล้ว/.test(document.getElementById('addStatus').textContent), null, { timeout: 60000 }); await p.waitForTimeout(300);
  const chips3 = await p.$$eval('#addSum .achip', (x) => x.map((e) => e.textContent)); console.log('again:', JSON.stringify(chips3));
  assert.ok(!chips3.some((c) => /^ใหม่/.test(c)), 'second time nothing is new');
  await p.click('#addModal [data-close]');
  // play a new EMK
  await p.fill('#q', 'กอดฉันคิดถึงเขา'); await p.waitForTimeout(300);
  console.log('search row:', await p.$eval('.vrow[data-i="0"]', (x) => x.innerText.replace(/\s+/g, ' ')));
  await p.dblclick('.vrow[data-i="0"]');
  await p.waitForFunction(() => document.getElementById('tCur') && document.getElementById('tCur').textContent !== '0:00', null, { timeout: 60000 });
  console.log('playing:', await p.textContent('#npTitle'));
  // drums
  await p.click('#btnDrums'); await p.waitForTimeout(300);
  const kitN = await p.$$eval('#drumKit .kp', (x) => x.length); console.log('kit pieces:', kitN); assert.ok(kitN >= 15);
  await p.click('#drumView [data-v="pads"]'); await p.waitForTimeout(200);
  for (const id of ['kick', 'snare', 'hhc', 'hho', 'crash', 'ride', 'tom1', 'tom2', 'floor', 'cow', 'clap', 'rim', 'ching', 'chap']) { await p.click('.pad-' + id); await p.waitForTimeout(40); }
  await p.keyboard.press('Space'); await p.keyboard.press('a'); await p.keyboard.press('3');
  const k = await p.evaluate(() => { const K = window.__karaoke; return { state: K.kit.ctx.state, shared: K.kit.ctx === K.engine.ctx }; });
  console.log('kit:', JSON.stringify(k)); assert.ok(k.shared, 'drums play through the karaoke engine');
  await p.click('#drumMuteSong'); await p.waitForTimeout(200);
  console.log('song drums muted:', await p.evaluate(() => window.__karaoke.engine.mix.mute[9]));
  await p.screenshot({ path: OUT + '/drums-pc.png' });
  console.log('errors', JSON.stringify(errs));
  assert.strictEqual(errs.filter((e) => !/favicon/.test(e)).length, 0);
  console.log('ADD SONGS + DRUMS TEST PASSED'); await b.close();
})().catch((e) => { console.error('FAIL', e); process.exit(1); });
