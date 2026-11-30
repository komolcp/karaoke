// Browser end-to-end test against the local mock server (desktop + phone viewport)
const { chromium, devices } = require('playwright');
const fs = require('fs');
const OUT = process.argv[2];
const BASE = 'http://localhost:8787/';
const logs = [];
const shot = (page, n) => page.screenshot({ path: `${OUT}/${n}.png` });
const state = (page) => page.evaluate(() => ({ t: document.getElementById('tCur').textContent, d: document.getElementById('tDur').textContent, np: document.getElementById('npTitle').textContent, q: document.getElementById('qCount').textContent, count: document.getElementById('libCount').textContent, key: document.getElementById('keyVal').textContent }));

async function setup(ctx) {
  await ctx.addInitScript(() => {
    localStorage.setItem('k.driveBase', JSON.stringify('http://localhost:8787/drive/v3/files'));
    localStorage.setItem('k.devAllowAnyUrl', 'true');
    localStorage.setItem('k.rtMock', JSON.stringify('ws://localhost:8787/rt'));
    if (!localStorage.getItem('k.url')) localStorage.setItem('k.url', JSON.stringify('http://localhost:8787/exec'));
  });
}

(async () => {
  const browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required', '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] });
  // ---------- desktop ----------
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 860 }, permissions: ['microphone'] });
  await setup(ctx);
  const page = await ctx.newPage();
  page.on('console', (m) => logs.push('D ' + m.type() + ': ' + m.text()));
  page.on('pageerror', (e) => logs.push('D PAGEERROR: ' + e.message));
  await page.goto(BASE);
  await page.waitForSelector('#connect:not([hidden])');
  await shot(page, 'w0-connect');
  await page.fill('#cPin', '9999');
  await page.click('#btnConnect');
  await page.waitForTimeout(800);
  logs.push('wrong pin msg: ' + (await page.textContent('#cErr')));
  await page.fill('#cPin', '1234');
  await page.click('#btnConnect');
  await page.waitForFunction(() => /เพลง/.test(document.getElementById('libCount').textContent) && !document.getElementById('libCount').textContent.startsWith('0'), null, { timeout: 30000 });
  await page.waitForTimeout(1500);
  await shot(page, 'w1-library');
  logs.push('lib: ' + JSON.stringify(await state(page)));
  // play EMK
  await page.fill('#q', 'PM30222');
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => document.getElementById('npTitle').textContent.includes('ใจสั่ง') && document.getElementById('tCur').textContent !== '0:00', null, { timeout: 60000 });
  await page.waitForTimeout(1000);
  await page.evaluate(() => { const s = document.getElementById('seek'); s.value = 95; s.dispatchEvent(new Event('change')); });
  await page.waitForTimeout(1500);
  await page.keyboard.press('F5');
  await page.waitForTimeout(300);
  await shot(page, 'w2-emk');
  logs.push('emk: ' + JSON.stringify(await state(page)));
  // queue NCN + mp3 + mp4 + avi
  await page.fill('#q', 'T00001'); await page.keyboard.press('Enter');
  await page.fill('#q', 'เอ็มพีสาม'); await page.keyboard.press('Enter');
  await page.fill('#q', 'เอ็มพีสี่'); await page.keyboard.press('Enter');
  await page.fill('#q', 'วิดีโอทดสอบ'); await page.keyboard.press('Enter');
  await page.fill('#q', '');
  await page.waitForTimeout(500);
  await shot(page, 'w3-queue');
  await page.keyboard.press('F2'); // NCN
  await page.waitForTimeout(4000);
  await page.evaluate(() => { const s = document.getElementById('seek'); s.value = 95; s.dispatchEvent(new Event('change')); });
  await page.waitForTimeout(1500);
  await shot(page, 'w4-ncn');
  logs.push('ncn: ' + JSON.stringify(await state(page)));
  await page.keyboard.press('F2'); // mp3 + lrc
  await page.waitForTimeout(3500);
  await shot(page, 'w5-mp3');
  logs.push('mp3: ' + JSON.stringify(await state(page)));
  await page.keyboard.press('F2'); // mp4
  await page.waitForTimeout(3500);
  await shot(page, 'w6-mp4');
  logs.push('mp4: ' + JSON.stringify(await state(page)));
  await page.keyboard.press('F2'); // avi -> error toast
  await page.waitForTimeout(1500);
  logs.push('avi toast: ' + (await page.evaluate(() => [...document.querySelectorAll('.toast')].map((t) => t.textContent).join(' | '))));
  // recording
  await page.fill('#q', 'PM30222'); await page.keyboard.press('Control+Enter'); await page.fill('#q', '');
  await page.waitForTimeout(3000);
  const dl = page.waitForEvent('download', { timeout: 15000 }).catch(() => null);
  await page.click('#btnRec'); await page.waitForTimeout(2500); await page.click('#btnRec');
  const d = await dl;
  logs.push('download: ' + (d ? d.suggestedFilename() : 'none'));
  if (d) { await d.saveAs(OUT + '/rec.webm'); }
  // settings
  await page.click('#btnSettings'); await page.waitForTimeout(600);
  await shot(page, 'w7-settings');
  await ctx.close();

  // ---------- phone (cached songs + offline-ish reload) ----------
  const ph = await browser.newContext({ ...devices['iPhone 13'], permissions: ['microphone'] });
  await setup(ph);
  await ph.addInitScript(() => {
    localStorage.setItem('k.url', JSON.stringify('http://localhost:8787/exec'));
    localStorage.setItem('k.pin', JSON.stringify('1234'));
  });
  const m = await ph.newPage();
  m.on('console', (x) => logs.push('M ' + x.type() + ': ' + x.text()));
  m.on('pageerror', (e) => logs.push('M PAGEERROR: ' + e.message));
  await m.goto(BASE);
  await m.waitForFunction(() => /เพลง/.test(document.getElementById('libCount').textContent) && !document.getElementById('libCount').textContent.startsWith('0'), null, { timeout: 30000 });
  await m.waitForTimeout(1200);
  await shot(m, 'm1-library');
  await m.tap('.vrow[data-i="1"] .c-title');
  await m.waitForTimeout(400);
  await shot(m, 'm2-menu');
  await m.tap('#smPlay');
  await m.waitForFunction(() => document.getElementById('tCur').textContent !== '0:00', null, { timeout: 60000 });
  await m.evaluate(() => { const s = document.getElementById('seek'); s.value = 95; s.dispatchEvent(new Event('change')); });
  await m.waitForTimeout(1500);
  await m.tap('#mtabs button[data-p="queue"]');
  await m.tap('#mtabs button[data-p="lib"]');
  await m.waitForTimeout(300);
  await shot(m, 'm3-playing');
  logs.push('phone: ' + JSON.stringify(await state(m)));
  await m.tap('#mtabs button[data-p="ctl"]');
  await m.waitForTimeout(300);
  await shot(m, 'm4-controls');
  await m.tap('#mtabs button[data-p="queue"]');
  await m.waitForTimeout(300);
  await shot(m, 'm5-queue');
  await m.tap('#mtabs button[data-p="stage"]');
  await m.waitForTimeout(400);
  await shot(m, 'm5b-stage');
  await m.tap('#btnFull');
  await m.waitForTimeout(600);
  await shot(m, 'm6-full');
  await ph.close();
  await browser.close();
  fs.writeFileSync(OUT + '/e2e-log.txt', logs.join('\n'));
})().catch((e) => { fs.writeFileSync(OUT + '/e2e-log.txt', logs.join('\n') + '\nFAIL ' + e.stack); console.error(e); process.exit(1); });
