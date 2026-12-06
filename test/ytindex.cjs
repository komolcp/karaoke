const { chromium } = require('playwright');
const assert = require('assert'), fs = require('fs');
const OUT = process.argv[2];
const FAKE_YT = `window.YT = { Player: class {
  constructor(el, o) { this.o = o; this.t = 0; this.st = -1; this.rate = 1; this.vol = 100; const f = document.createElement('iframe'); f.style.background = '#300'; el.replaceWith(f); setTimeout(() => o.events.onReady(), 50); }
  loadVideoById({ videoId, startSeconds }) { clearInterval(this.iv); this.v = videoId; this.t = startSeconds || 0;
    if (videoId.startsWith('BLOCKED')) { setTimeout(() => this.o.events.onError({ data: 150 }), 200); return; }
    this.st = 1; this.last = performance.now(); this.o.events.onStateChange({ data: 1 });
    this.iv = setInterval(() => { const n = performance.now(); if (this.st === 1) { this.t += (n - this.last) / 1000 * this.rate; if (this.t >= 12) { this.st = 0; clearInterval(this.iv); this.o.events.onStateChange({ data: 0 }); } } this.last = n; }, 100); }
  getDuration() { return 12; } getCurrentTime() { return this.t; } getPlayerState() { return this.st; }
  playVideo() { this.st = 1; this.last = performance.now(); this.o.events.onStateChange({ data: 1 }); } pauseVideo() { this.st = 2; this.o.events.onStateChange({ data: 2 }); }
  stopVideo() { this.st = 5; clearInterval(this.iv); } seekTo(t) { this.t = t; } setVolume(v) { this.vol = v; } mute() { this.muted = true; } unMute() { this.muted = false; } isMuted() { return !!this.muted; } getPlaybackRate() { return this.rate; } setPlaybackRate(r) { this.rate = r; } getAvailablePlaybackRates() { return [0.5, 0.75, 1, 1.25, 1.5]; } } };
  window.onYouTubeIframeAPIReady && window.onYouTubeIframeAPIReady();`;
(async () => {
  const browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
  const ctx = await browser.newContext({ viewport: { width: 1366, height: 860 } });
  await ctx.route('https://www.youtube.com/iframe_api', (r) => r.fulfill({ status: 200, contentType: 'text/javascript', body: FAKE_YT }));
  await ctx.addInitScript(() => { const set = (k, v) => localStorage.setItem('k.' + k, JSON.stringify(v)); set('driveBase', 'http://localhost:8787/drive/v3/files'); set('devAllowAnyUrl', true); set('url', 'http://localhost:8787/exec'); set('pin', '1234'); set('rtMock', 'ws://localhost:8787/rt'); });
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto('http://localhost:8787/');
  await p.waitForFunction(() => window.__karaoke && window.__karaoke.library.some((s) => s.title === 'ใจสั่งมาว่าฮักเจ้า'), null, { timeout: 90000 });
  // build the index from settings
  await p.click('#btnSettings'); await p.waitForTimeout(800);
  await p.click('#ytIdxRun');
  await p.waitForFunction(() => /อัปเดตสารบัญ YouTube แล้ว/.test([...document.querySelectorAll('.toast')].map((x) => x.textContent).join(' ')), null, { timeout: 60000 });
  await p.waitForTimeout(800);
  console.log('settings:', await p.textContent('#ytIdxInfo'), '|', await p.$$eval('#ytChList .lib-row', (r) => r.map((x) => x.innerText.replace(/\s+/g, ' '))));
  await p.screenshot({ path: OUT + '/ytidx-settings.png' });
  await p.click('#settings [data-close]').catch(() => p.evaluate(() => (document.getElementById('settings').hidden = true)));
  // library: badge + menu item
  await p.fill('#q', 'ใจสั่ง'); await p.waitForTimeout(400);
  const badges = await p.$$eval('.vrow', (r) => r.filter((x) => x.style.display !== 'none').map((x) => x.querySelector('.c-type').innerText.replace(/\s+/g, '')));
  console.log('rows type column:', JSON.stringify(badges)); assert.ok(badges.some((b) => /EMK.*▶/.test(b)), 'badge on the EMK');
  await p.click('.vrow[data-i="0"]', { button: 'right' }); await p.waitForTimeout(300);
  console.log('menu:', await p.textContent('#smYt'), 'hidden', await p.evaluate(() => document.getElementById('smYt').hidden));
  await p.click('#smYt'); await p.waitForTimeout(800);
  const q = await p.evaluate(() => [window.__karaoke.current && window.__karaoke.current.title, window.__karaoke.queue.map((x) => x.title)]);
  console.log('after play-as-youtube:', JSON.stringify(q));
  assert.ok(/ใจสั่งมาว่าฮักเจ้า/.test(JSON.stringify(q)) && /Karaoke|คาราโอเกะ/.test(JSON.stringify(q)));
  // YouTube tab: index search (no quota), then a real search on request
  const s0 = JSON.parse(fs.readFileSync(OUT + '/st.json', 'utf8')).props;
  await p.fill('#q', ''); await p.click('[data-f="yt"]'); await p.fill('#ytQ', 'ศิลปิน 7'); await p.press('#ytQ', 'Enter'); await p.waitForTimeout(600);
  console.log('index search:', await p.textContent('#libCount'), '| first:', await p.evaluate(() => document.querySelector('.ytitem .ti') && document.querySelector('.ytitem .ti').textContent));
  assert.ok(/พบในสารบัญ \d+ คลิป/.test(await p.textContent('#libCount')));
  const yq = (pr) => Object.entries(pr).filter(([k]) => /^yt:\d/.test(k)).map(([, v]) => +v).reduce((a, b) => a + b, 0);
  assert.strictEqual(yq(JSON.parse(fs.readFileSync(OUT + '/st.json', 'utf8')).props), yq(s0), 'no web search used');
  await p.click('#ytWeb'); await p.waitForFunction(() => /ผลค้นหา YouTube 3/.test(document.getElementById('libCount').textContent), null, { timeout: 10000 });
  console.log('web search:', await p.textContent('#libCount'));
  await p.screenshot({ path: OUT + '/ytidx-tab.png' });
  // clips in the main list when searching in "all"
  await p.click('[data-f="all"]'); await p.fill('#q', 'ศิลปิน 11'); await p.waitForTimeout(500);
  const rows = await p.$$eval('.vrow', (r) => r.filter((x) => x.style.display !== 'none').map((x) => [x.querySelector('.c-type').innerText.trim(), x.querySelector('.c-title').textContent, !!x.querySelector('.rth'), x.querySelector('.c-key').textContent]));
  console.log('all + clips:', await p.textContent('#libCount'), JSON.stringify(rows.slice(0, 3)));
  assert.ok(rows.length && rows.every((r) => r[0] === 'YT' && r[2] && /\d:\d\d/.test(r[3])), 'clip rows with cover + length');
  await p.fill('#q', 'ใจสั่ง'); await p.waitForTimeout(500);
  const r2 = await p.$$eval('.vrow', (r) => r.filter((x) => x.style.display !== 'none').map((x) => x.querySelector('.c-type').innerText.replace(/\s+/g, '')));
  console.log('matched song not duplicated:', JSON.stringify(r2)); assert.ok(!r2.includes('YT'), 'clips that match a MIDI song are not repeated');
  await p.fill('#q', 'ศิลปิน 11'); await p.waitForTimeout(400); await p.dblclick('.vrow[data-i="0"]'); await p.waitForTimeout(800);
  console.log('double-click clip -> queue:', JSON.stringify(await p.evaluate(() => window.__karaoke.queue.map((x) => x.kind + ':' + x.title))));
  await p.evaluate(() => { document.getElementById('chkYtInAll').checked = false; document.getElementById('chkYtInAll').dispatchEvent(new Event('change')); }); await p.waitForTimeout(300);
  console.log('switched off:', await p.textContent('#libCount'));
  await p.screenshot({ path: OUT + '/ytidx-all.png' });
  assert.deepStrictEqual(errs, []); console.log('YT INDEX TEST PASSED'); await browser.close();
})().catch((e) => { console.error(e); process.exit(1); });
