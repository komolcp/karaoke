// Multi-device test: Master (desktop) + Copy (laptop) + Copy (phone) over the mock realtime relay
const { chromium, devices } = require('playwright');
const fs = require('fs');
const OUT = process.argv[2];
const BASE = 'http://localhost:8787/';
const logs = [];
const L = (...a) => { logs.push(a.join(' ')); };
const st = (p) => p.evaluate(() => ({ chip: document.getElementById('roomChip').textContent, t: document.getElementById('tCur').textContent, np: document.getElementById('npTitle').textContent, q: document.getElementById('qCount').textContent, key: document.getElementById('keyVal').textContent, lost: !document.getElementById('lostBar').hidden }));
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
  p.on('console', (m) => { if (m.type() === 'error') L(name, 'console.error', m.text()); });
  await p.goto(BASE);
  await p.waitForFunction(() => /\d{5}/.test(document.getElementById('roomChip').textContent) && !document.getElementById('libCount').textContent.startsWith('–') && !document.getElementById('libCount').textContent.startsWith('0'), null, { timeout: 30000 });
  return { ctx, p };
}
const join = async (p, code) => {
  await p.click('#roomChip'); await p.waitForTimeout(300);
  await p.fill('#joinCode', code); await p.click('#btnJoin');
  await p.waitForFunction(() => { const e = document.getElementById('joinErr'); return !e || !/กำลังค้นหา/.test(e.textContent); }, null, { timeout: 12000 });
  await p.waitForTimeout(500);
  const err = await p.textContent('#joinErr').catch(() => '(joined)');
  await p.click('#roomModal [data-close]').catch(() => { });
  return err;
};
(async () => {
  const browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required', '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] });
  const A = await dev(browser, { viewport: { width: 1280, height: 800 } }, 'คอมห้องนั่งเล่น');
  const B = await dev(browser, { viewport: { width: 1180, height: 760 } }, 'โน้ตบุ๊ก');
  const C = await dev(browser, devices['iPhone 13'], 'มือถือโกมล');
  const codeA = (await A.p.textContent('#roomChip')).match(/\d{5}/)[0];
  L('A code', codeA);
  L('wrong code ->', await join(B.p, '00000'));
  L('B join ->', await join(B.p, codeA));
  L('A', JSON.stringify(await st(A.p))); L('B', JSON.stringify(await st(B.p)));
  // B (copy) adds EMK -> plays on A
  await B.p.fill('#q', 'PM30222'); await B.p.keyboard.press('Enter');
  await A.p.waitForFunction(() => document.getElementById('tCur').textContent !== '0:00', null, { timeout: 60000 });
  await A.p.waitForTimeout(3000);
  // B seeks to 25s (copy command)
  await B.p.evaluate(() => { const s = document.getElementById('seek'); s.value = 88; s.dispatchEvent(new Event('change')); });
  await B.p.waitForTimeout(1500);
  await B.p.keyboard.press('F5'); await B.p.waitForTimeout(1200);
  const tA = await A.p.evaluate(() => document.getElementById('tCur').textContent), tB = await B.p.evaluate(() => document.getElementById('tCur').textContent);
  L('after seek+key: A', JSON.stringify(await st(A.p)), '| B', JSON.stringify(await st(B.p)));
  await A.p.screenshot({ path: OUT + '/r1-master.png' }); await B.p.screenshot({ path: OUT + '/r1-copy.png' });
  // phone joins and adds MP4 via menu
  L('C join ->', await join(C.p, codeA));
  await C.p.fill('#q', 'เอ็มพีสี่'); await C.p.waitForTimeout(300);
  await C.p.tap('.vrow[data-i="0"] .c-title'); await C.p.waitForTimeout(300); await C.p.tap('#smQueue');
  await C.p.waitForTimeout(1200);
  L('queue after C add: A q=', (await st(A.p)).q, 'B q=', (await st(B.p)).q, 'C q=', (await st(C.p)).q);
  await C.p.screenshot({ path: OUT + '/r2-phone-copy.png' });
  // B presses next -> mp4 on A, video on copies
  await B.p.click('#btnNext');
  await A.p.waitForTimeout(4500);
  L('after next: A', JSON.stringify(await st(A.p)), '| B', JSON.stringify(await st(B.p)), '| C', JSON.stringify(await st(C.p)));
  L('copy B media muted/playing', JSON.stringify(await B.p.evaluate(() => { const m = document.getElementById('media'); return { muted: m.muted, paused: m.paused, t: m.currentTime.toFixed(1), src: !!m.src }; })));
  await B.p.screenshot({ path: OUT + '/r3-copy-video.png' });
  // C plays EMK now (long song) so the hand-over happens mid-song
  await C.p.fill('#q', 'PM30222'); await C.p.waitForTimeout(300);
  await C.p.tap('.vrow[data-i="0"] .c-title'); await C.p.waitForTimeout(300); await C.p.tap('#smPlay');
  await A.p.waitForTimeout(6000);
  L('EMK via C: A', JSON.stringify(await st(A.p)), '| C', JSON.stringify(await st(C.p)));
  // B requests master, A accepts
  await B.p.click('#roomChip'); await B.p.waitForTimeout(300); await B.p.click('#btnReqMaster');
  await A.p.waitForSelector('#reqModal:not([hidden])', { timeout: 5000 });
  L('A sees request:', await A.p.textContent('#reqText'));
  await A.p.screenshot({ path: OUT + '/r4-request.png' });
  await A.p.click('#reqYes');
  await B.p.waitForTimeout(3500);
  await B.p.click('#roomModal [data-close]').catch(() => { });
  L('after transfer: A', JSON.stringify(await st(A.p)), '| B', JSON.stringify(await st(B.p)), '| C', JSON.stringify(await st(C.p)));
  L('B playing audio?', await B.p.evaluate(() => document.getElementById('btnPlay').textContent));
  await B.p.screenshot({ path: OUT + '/r4b-new-master.png' });
  // master B disappears -> lost -> C claims
  await B.ctx.close();
  await A.p.waitForTimeout(4500);
  L('after B gone: A lost', (await st(A.p)).lost, 'C lost', (await st(C.p)).lost);
  await C.p.screenshot({ path: OUT + '/r5-lost.png' });
  await C.p.tap('#btnClaim');
  await C.p.waitForTimeout(3500);
  L('after C claim: A', JSON.stringify(await st(A.p)), '| C', JSON.stringify(await st(C.p)));
  // A leaves room -> back to own room (code changes because C now holds it)
  await A.p.click('#roomChip'); await A.p.waitForTimeout(300); await A.p.click('#btnLeave'); await A.p.waitForTimeout(3000);
  await A.p.click('#roomModal [data-close]').catch(() => { });
  L('after A leave: A', JSON.stringify(await st(A.p)), '| C', JSON.stringify(await st(C.p)));
  await A.p.click('#roomChip'); await A.p.waitForTimeout(400);
  await A.p.screenshot({ path: OUT + '/r6-room-modal.png' });
  await browser.close();
  fs.writeFileSync(OUT + '/rooms-log.txt', logs.join('\n'));
})().catch((e) => { fs.writeFileSync(OUT + '/rooms-log.txt', logs.join('\n') + '\nFAIL ' + e.stack); console.error(e); process.exit(1); });
