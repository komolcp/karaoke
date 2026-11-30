// Half-dead connection on the Master: copy's commands must still arrive after auto-rejoin
const { chromium } = require('playwright');
const fs = require('fs');
const OUT = process.argv[2];
const BASE = 'http://localhost:8787/';
const logs = []; const L = (...a) => logs.push(a.join(' '));
async function dev(browser, name) {
  const ctx = await browser.newContext({ viewport: { width: 1200, height: 780 } });
  await ctx.addInitScript((n) => {
    const set = (k, v) => localStorage.setItem('k.' + k, JSON.stringify(v));
    set('driveBase', 'http://localhost:8787/drive/v3/files'); set('devAllowAnyUrl', true);
    set('url', 'http://localhost:8787/exec'); set('pin', '1234'); set('rtMock', 'ws://localhost:8787/rt');
    if (!localStorage.getItem('k.deviceName')) set('deviceName', n);
  }, name);
  const p = await ctx.newPage();
  p.on('pageerror', (e) => L(name, 'PAGEERROR', e.message));
  await p.goto(BASE);
  await p.waitForFunction(() => /\d{5}/.test(document.getElementById('roomChip').textContent) && /เพลง/.test(document.getElementById('libCount').textContent) && !document.getElementById('libCount').textContent.startsWith('0'), null, { timeout: 30000 });
  return { ctx, p };
}
const Q = (p) => p.evaluate(() => window.__karaoke.queue.map((x) => x.title));
(async () => {
  const browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
  const A = await dev(browser, 'Master'), B = await dev(browser, 'Copy');
  const code = (await A.p.textContent('#roomChip')).match(/\d{5}/)[0];
  await B.p.click('#roomChip'); await B.p.fill('#joinCode', code); await B.p.click('#btnJoin');
  await B.p.waitForFunction(() => /Copy/.test(document.getElementById('roomChip').textContent), null, { timeout: 12000 });
  await B.p.click('#roomModal [data-close]');
  const add = async (q) => { await B.p.fill('#q', q); await B.p.waitForTimeout(200); await B.p.keyboard.press('Shift+Enter'); };
  await A.p.evaluate(() => { window.__karaoke.act('add', { song: { id: 'x', ext: 'avi', kind: 'video', title: 'blocker' } }); }); // keep master "busy" irrelevant
  await add('PM30222'); await A.p.waitForTimeout(2500);
  L('before drop, master queue/current:', JSON.stringify(await Q(A.p)), await A.p.textContent('#npTitle'));
  // kill master link silently
  const idA = await A.p.evaluate(() => window.__karaoke.room.id);
  L('killed', await (await fetch('http://localhost:8787/rt-kill?id=' + idA)).text(), 'link(s)');
  const t0 = Date.now();
  await add('เอ็มพีสาม');
  await A.p.waitForFunction(() => window.__karaoke.queue.some((x) => /เอ็มพีสาม/.test(x.title)), null, { timeout: 45000 }).then(() => L('command arrived after', ((Date.now() - t0) / 1000).toFixed(1), 's'), () => L('command LOST'));
  await B.p.waitForTimeout(3000);
  L('copy sees queue:', JSON.stringify(await Q(B.p)), '| master:', JSON.stringify(await Q(A.p)));
  L('master log:', JSON.stringify((await A.p.evaluate(() => window.__karaoke.log.filter((x) => x[1] === 'rejoin')))));
  L('copy log:', JSON.stringify((await B.p.evaluate(() => window.__karaoke.log.filter((x) => x[1] === 'rejoin')))));
  // duplicate protection: queue should contain the song once
  L('dup count:', (await Q(A.p)).filter((t) => /เอ็มพีสาม/.test(t)).length);
  await browser.close();
  fs.writeFileSync(OUT + '/drop-log.txt', logs.join('\n'));
})().catch((e) => { fs.writeFileSync(OUT + '/drop-log.txt', logs.join('\n') + '\nFAIL ' + e.stack); process.exit(1); });
