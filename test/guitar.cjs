const { chromium } = require('playwright');
const fs = require('fs'), path = require('path'), assert = require('assert');
const OUT = process.argv[2];
(async () => {
  const browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required', '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'] });
  const ctx = await browser.newContext({ viewport: { width: 1366, height: 860 }, permissions: ['microphone'] });
  await ctx.addInitScript(() => {
    const set = (k, v) => localStorage.setItem('k.' + k, JSON.stringify(v));
    set('driveBase', 'http://localhost:8787/drive/v3/files'); set('devAllowAnyUrl', true);
    set('url', 'http://localhost:8787/exec'); set('pin', '1234'); set('rtMock', 'ws://localhost:8787/rt'); set('deviceName', 'คอม');
  });
  const p = await ctx.newPage(); const errs = [];
  p.on('pageerror', (e) => errs.push(e.message)); p.on('console', (m) => { if (m.type() === 'error') errs.push('console: ' + m.text().slice(0, 160)); });
  await p.goto('http://localhost:8787/');
  await p.waitForFunction(() => /เพลง/.test(document.getElementById('libCount').textContent) && !document.getElementById('libCount').textContent.startsWith('0'), null, { timeout: 30000 });
  await p.fill('#q', 'PM30222'); await p.waitForTimeout(300);
  await p.click('.vrow[data-i="0"]', { button: 'right' }); await p.waitForTimeout(200); await p.click('#smPlay');
  await p.waitForFunction(() => document.getElementById('tCur').textContent !== '0:00', null, { timeout: 60000 });
  await p.click('#btnGuitar'); await p.waitForTimeout(200);
  await p.check('#gtOn'); await p.waitForTimeout(300);
  console.log('info:', await p.textContent('#gtInfo'));
  console.log('capo options:', await p.$$eval('#gtCapo option', (o) => o.map((x) => x.textContent).slice(0, 2)));
  await p.screenshot({ path: OUT + '/g0-modal.png' });
  await p.click('#guitarModal [data-close]');
  await p.evaluate(() => window.__karaoke.act('seek', { t: 48 })); await p.waitForTimeout(2500);
  await p.screenshot({ path: OUT + '/g1-stage.png' });
  const G = await p.evaluate(() => { const g = window.__karaoke.stage && window.__karaoke.stage.guitar; return g ? { n: g.chords.length, capo: g.capo, shift: g.shift } : null; });
  console.log('guitar state', JSON.stringify(G));
  // key +2 -> chords move
  await p.evaluate(() => { window.__karaoke.act('key', { d: 2 }); }); await p.waitForTimeout(800);
  // editor: set first chord box to "Am" and save
  await p.click('#btnGuitar'); await p.waitForTimeout(200); await p.click('#gtEdit'); await p.waitForTimeout(500);
  await p.screenshot({ path: OUT + '/g2-editor.png' });
  const fb = await p.evaluate(() => [...document.querySelectorAll('#ceBars input')].find((x) => x.value).dataset.b);
  const first = await p.$(`#ceBars input[data-b="${fb}"]`); const fv = await first.inputValue();
  await first.fill('Amaj7'); await p.click('#ceSave'); await p.waitForTimeout(1500);
  const st = JSON.parse(fs.readFileSync(OUT + '/st.json', 'utf8'));
  const row = (st.sheets.Chords || [])[1];
  console.log('was', fv, 'saved row', row && row[2].split(' ').slice(0, 4).join(' '), 'by', row && row[3]);
  assert.ok(row && row[2].includes(fb + ':Amaj7'), 'chord saved to sheet');
  // tuner with the fake mic
  console.log('tuner btn', JSON.stringify(await p.evaluate(() => { const b = document.getElementById('btnTuner').getBoundingClientRect(); const e = document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2); return { b: [b.x, b.y, b.width, b.height], hit: e && (e.id || e.className) }; })));
  await p.screenshot({ path: OUT + '/g-dbg.png' });
  await p.click('#btnTuner'); await p.waitForTimeout(2500);
  console.log('tuner:', await p.textContent('#tnNote'), await p.textContent('#tnHz'), '|', await p.textContent('#tnMsg'));
  await p.screenshot({ path: OUT + '/g3-tuner.png' });
  await p.click('#tunerModal [data-close]'); await p.waitForTimeout(300);
  await p.screenshot({ path: OUT + '/g4-panel.png', clip: { x: 0, y: 860 - 170, width: 1366, height: 170 } });
  console.log('errors', JSON.stringify(errs));
  assert.deepStrictEqual(errs.filter((e) => !/favicon/.test(e)), []);
  console.log('GUITAR TEST PASSED');
  await browser.close();
})().catch((e) => { console.error(e); process.exit(1); });
