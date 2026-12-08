// v3.7 my own wallpaper pictures: add (resize + Drive), motion effects, second device gets them, delete everywhere
const { chromium } = require('playwright'); const assert = require('assert'); const fs = require('fs'); const path = require('path');
const OUT = process.argv[2], PICS = process.argv[3], DRIVE = process.argv[4];
async function dev(b, name) {
  const ctx = await b.newContext({ viewport: { width: 1280, height: 860 } });
  await ctx.addInitScript(() => { const set = (k, v) => localStorage.setItem('k.' + k, JSON.stringify(v)); set('driveBase', 'http://localhost:8787/drive/v3/files'); set('devAllowAnyUrl', true); set('url', 'http://localhost:8787/exec'); set('pin', '1234'); set('rtMock', 'ws://localhost:8787/rt'); });
  const p = await ctx.newPage(); p.errs = []; p.on('pageerror', (e) => p.errs.push(e.message));
  await p.goto('http://localhost:8787/'); await p.waitForFunction(() => window.__karaoke && window.__karaoke.library.length > 0, null, { timeout: 30000 }); await p.waitForTimeout(800);
  return p;
}
(async () => {
  const b = await chromium.launch();
  const A = await dev(b, 'A');
  await A.click('#btnSettings'); await A.waitForTimeout(300);
  const files = fs.readdirSync(PICS).map((f) => path.join(PICS, f));
  await A.setInputFiles('#wpFiles', files);
  await A.waitForFunction(() => /เพิ่มรูป/.test(document.getElementById('jobTitle').textContent) && /ok|err/.test(document.getElementById('job').className), null, { timeout: 60000 });
  console.log('job:', await A.textContent('#jobText'), '|', await A.textContent('#jobSub'));
  const tiles = await A.$$eval('#wpMine button', (x) => x.map((e) => e.innerText.replace(/\s+/g, ' ')));
  console.log('my pictures:', JSON.stringify(tiles)); assert.strictEqual(tiles.length, 3);
  const wpDir = path.join(DRIVE, 'Karaoke', 'Wallpapers'); const inDrive = fs.existsSync(wpDir) ? fs.readdirSync(wpDir) : [];
  console.log('in Drive/Wallpapers:', inDrive.map((f) => f + ' ' + Math.round(fs.statSync(path.join(wpDir, f)).size / 1024) + 'KB').join(', ')); assert.strictEqual(inDrive.length, 3);
  const wp = await A.evaluate(() => JSON.parse(localStorage.getItem('k.wallpaper'))); console.log('wallpaper now:', wp); assert.ok(wp.startsWith('img:'));
  await A.$eval('#wpMine', (e) => e.scrollIntoView({ block: 'center' })); await A.screenshot({ path: OUT + '/wpimg-settings.png' });
  await A.click('#settings [data-close]'); await A.waitForTimeout(1200);
  await A.screenshot({ path: OUT + '/wpimg-auto.png' });
  for (const fx of ['petals', 'beams', 'rain']) {
    await A.evaluate((v) => { localStorage.setItem('k.imgFx', JSON.stringify(v)); }, fx);
    await A.click('#btnSettings'); await A.selectOption('#wpFx', fx); await A.click('#settings [data-close]'); await A.waitForTimeout(900);
    await A.screenshot({ path: OUT + `/wpimg-${fx}.png`, clip: await A.$eval('#previewBox', (e) => { const r = e.getBoundingClientRect(); return { x: r.x, y: r.y, width: r.width, height: r.height }; }) });
  }
  // a second device gets the same pictures from Drive
  const B = await dev(b, 'B');
  await B.click('#btnSettings');
  await B.waitForFunction(() => document.querySelectorAll('#wpMine button').length === 3, null, { timeout: 30000 });
  console.log('device B pictures:', await B.$$eval('#wpMine button', (x) => x.map((e) => e.innerText.replace(/\s+/g, ' ')).join(' | ')));
  // delete one on A (two taps) -> gone from Drive -> B drops it on next sync
  await A.click('#btnSettings'); await A.waitForTimeout(300);
  await A.click('#wpMine button:nth-child(1) .wp-del'); console.log('first tap:', await A.textContent('#wpMine button:nth-child(1) .wp-del'));
  await A.click('#wpMine button:nth-child(1) .wp-del'); await A.waitForTimeout(800);
  console.log('A after delete:', await A.$$eval('#wpMine button', (x) => x.length), '| Drive:', fs.readdirSync(wpDir).length);
  assert.strictEqual(fs.readdirSync(wpDir).length, 2);
  await B.evaluate(() => document.getElementById('wpDrive').dispatchEvent(new Event('change'))); await B.waitForTimeout(1500);
  const nb = await B.$$eval('#wpMine button', (x) => x.length); console.log('B after sync:', nb); assert.strictEqual(nb, 2);
  console.log('errors', JSON.stringify(A.errs.concat(B.errs))); assert.strictEqual(A.errs.length + B.errs.length, 0);
  console.log('WP IMAGES TEST PASSED'); await b.close();
})().catch((e) => { console.error('FAIL', e); process.exit(1); });
