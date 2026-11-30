// v2.2 features: insert-next, queue menu, protected queue, confirm clear, playlists, EQ, Drive soundfonts
const { chromium, devices } = require('playwright');
const fs = require('fs');
const OUT = process.argv[2];
const BASE = 'http://localhost:8787/';
const logs = []; const L = (...a) => logs.push(a.join(' '));
async function dev(browser, opts, name) {
  const ctx = await browser.newContext({ ...opts, permissions: ['microphone'] });
  await ctx.addInitScript((n) => {
    const set = (k, v) => localStorage.setItem('k.' + k, JSON.stringify(v));
    set('driveBase', 'http://localhost:8787/drive/v3/files'); set('devAllowAnyUrl', true);
    set('url', 'http://localhost:8787/exec'); set('pin', '1234'); set('rtMock', 'ws://localhost:8787/rt');
    if (!localStorage.getItem('k.deviceName')) set('deviceName', n);
  }, name);
  const p = await ctx.newPage();
  p.on('pageerror', (e) => L(name, 'PAGEERROR', e.message));
  p.on('console', (m) => { if (m.type() === 'error' && !/เล่นไม่ได้|Error: ไฟล์/.test(m.text())) L(name, 'console.error', m.text().slice(0, 200)); });
  await p.goto(BASE);
  await p.waitForFunction(() => /\d{5}/.test(document.getElementById('roomChip').textContent) && /เพลง/.test(document.getElementById('libCount').textContent) && !document.getElementById('libCount').textContent.startsWith('0'), null, { timeout: 30000 });
  await p.waitForTimeout(1500);
  return { ctx, p };
}
const Q = (p) => p.evaluate(() => window.__karaoke.queue.map((x) => x.title));
const menu = async (p, q, btn) => { await p.fill('#q', q); await p.waitForTimeout(200); await p.click('.vrow[data-i="0"]', { button: 'right' }); await p.waitForTimeout(200); await p.click(btn); await p.waitForTimeout(400); };
(async () => {
  const browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
  const A = await dev(browser, { viewport: { width: 1280, height: 820 } }, 'คอม');
  const p = A.p;
  // 1) queue: play EMK, then add 2 songs, then insert-next
  await menu(p, 'PM30222', '#smPlay');
  await p.waitForFunction(() => document.getElementById('tCur').textContent !== '0:00', null, { timeout: 60000 });
  await menu(p, 'เอ็มพีสาม', '#smQueue');
  await menu(p, 'T00001', '#smQueue');
  await menu(p, 'เอ็มพีสี่', '#smNext');
  L('queue after insert-next:', JSON.stringify(await Q(p)));
  // queue item menu: move 3rd to front
  await p.click('#queue li:nth-child(3)'); await p.waitForTimeout(300);
  await p.screenshot({ path: OUT + '/f1-qmenu.png' });
  await p.click('#qmNext'); await p.waitForTimeout(300);
  L('queue after toFront(3rd):', JSON.stringify(await Q(p)));
  // clear asks first; cancel keeps queue
  await p.click('#btnClearQ'); await p.waitForTimeout(300);
  L('confirm shown:', await p.isVisible('#askModal'), await p.textContent('#askText'));
  await p.screenshot({ path: OUT + '/f2-confirm.png' });
  await p.click('#askCancel'); await p.waitForTimeout(200);
  L('queue after cancel:', (await Q(p)).length);
  // 2) broken files don't drain the queue: queue AVI x1 at front, then press next
  await menu(p, 'วิดีโอทดสอบ', '#smNext');
  await p.click('#btnNext'); await p.waitForTimeout(2500);
  L('after AVI fails: np=', await p.textContent('#npTitle'), 'queue=', JSON.stringify(await Q(p)));
  // 3) EQ
  await p.click('#btnEq'); await p.waitForTimeout(300);
  await p.selectOption('#eqPreset', 'bass'); await p.waitForTimeout(300);
  await p.fill('#micHigh', '6').catch(() => { });
  await p.evaluate(() => { const r = document.getElementById('reverb'); r.value = 40; r.dispatchEvent(new Event('input')); });
  await p.waitForTimeout(300);
  await p.screenshot({ path: OUT + '/f3-eq.png' });
  L('fx saved:', JSON.stringify(JSON.parse(await p.evaluate(() => localStorage.getItem('k.fx')))));
  await p.click('#eqModal [data-close]');
  // 4) playlists
  await p.click('#tabs button[data-f="pl"]'); await p.waitForTimeout(800);
  await p.click('#plNew'); await p.fill('#askInput', 'สงกรานต์'); await p.click('#askOk'); await p.waitForTimeout(1200);
  await p.click('#tabs button[data-f="all"]');
  await menu(p, 'PM30222', '#smPl'); await p.waitForTimeout(800);
  await p.screenshot({ path: OUT + '/f4-plpick.png' });
  await p.click('#ppList button:first-child'); await p.waitForTimeout(1200);
  await menu(p, 'เอ็มพีสาม', '#smPl'); await p.waitForTimeout(800);
  await p.fill('#ppNew', 'ปีใหม่'); await p.click('#ppCreate'); await p.waitForTimeout(1200);
  await p.fill('#q', '');
  await p.click('#tabs button[data-f="pl"]'); await p.waitForTimeout(1200);
  L('playlists:', await p.evaluate(() => [...document.querySelectorAll('#plSel option')].map((o) => o.textContent).join(' | ')), 'view:', await p.textContent('#libCount'));
  await p.screenshot({ path: OUT + '/f5-playlist.png' });
  // second device sees the playlist and queues it into the room
  const B = await dev(browser, devices['iPad Mini'], 'iPad');
  const codeA = (await p.textContent('#roomChip')).match(/\d{5}/)[0];
  await B.p.click('#roomChip'); await B.p.fill('#joinCode', codeA); await B.p.click('#btnJoin');
  await B.p.waitForFunction(() => /Copy/.test(document.getElementById('roomChip').textContent), null, { timeout: 12000 });
  await B.p.click('#roomModal [data-close]');
  await B.p.click('#tabs button[data-f="pl"]'); await B.p.waitForTimeout(1500);
  L('iPad playlists:', await B.p.evaluate(() => [...document.querySelectorAll('#plSel option')].map((o) => o.textContent).join(' | ')));
  const before = (await Q(p)).length;
  await B.p.click('#plQueue'); await B.p.waitForTimeout(1500);
  L('master queue grew by', (await Q(p)).length - before);
  // copy adjusts master EQ
  await B.p.click('#mtabs button[data-p="ctl"]'); await B.p.waitForTimeout(300);
  await B.p.click('#btnEq'); await B.p.waitForTimeout(300);
  await B.p.selectOption('#eqPreset', 'vocal'); await B.p.waitForTimeout(1200);
  L('master fx preset after iPad change:', await p.evaluate(() => JSON.parse(localStorage.getItem('k.fx')).preset));
  await B.p.screenshot({ path: OUT + '/f6-ipad-eq.png' });
  await B.p.click('#eqModal [data-close]');
  // 5) soundfont from Drive (copy selects -> master loads)
  await B.p.click('#btnSettings'); await B.p.waitForTimeout(600);
  const opts = await B.p.evaluate(() => [...document.querySelectorAll('#selSf option')].map((o) => o.value + '=' + o.textContent));
  L('sf options on iPad:', JSON.stringify(opts));
  const drive = opts.find((o) => o.startsWith('drive:'));
  if (drive) await B.p.selectOption('#selSf', drive.split('=')[0]);
  await p.waitForFunction(() => /drive:/.test(localStorage.getItem('k.sfSel') || ''), null, { timeout: 60000 }).catch(() => { });
  L('master sfSel:', await p.evaluate(() => localStorage.getItem('k.sfSel')));
  await B.p.screenshot({ path: OUT + '/f7-sf.png' });
  await browser.close();
  fs.writeFileSync(OUT + '/features-log.txt', logs.join('\n'));
})().catch((e) => { fs.writeFileSync(OUT + '/features-log.txt', logs.join('\n') + '\nFAIL ' + e.stack); console.error(e); process.exit(1); });
