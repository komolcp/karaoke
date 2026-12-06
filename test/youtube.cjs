// YouTube tab + favourites shared through the sheet. The real YouTube player is replaced by a stand-in with the same API.
const { chromium, devices } = require('playwright');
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
async function dev(browser, opts, name) {
  const ctx = await browser.newContext(opts);
  await ctx.route('https://www.youtube.com/iframe_api', (r) => r.fulfill({ status: 200, contentType: 'text/javascript', body: FAKE_YT }));
  await ctx.addInitScript((n) => { const set = (k, v) => localStorage.setItem('k.' + k, JSON.stringify(v)); set('driveBase', 'http://localhost:8787/drive/v3/files'); set('devAllowAnyUrl', true); set('url', 'http://localhost:8787/exec'); set('pin', '1234'); set('rtMock', 'ws://localhost:8787/rt'); set('deviceName', n); }, name);
  const p = await ctx.newPage(); p.errs = []; p.on('pageerror', (e) => p.errs.push(e.message));
  await p.goto('http://localhost:8787/');
  await p.waitForFunction(() => /\d{5}/.test(document.getElementById('roomChip').textContent) && /เพลง/.test(document.getElementById('libCount').textContent) && !document.getElementById('libCount').textContent.startsWith('0'), null, { timeout: 60000 });
  return p;
}
const sheet = () => JSON.parse(fs.readFileSync(OUT + '/st.json', 'utf8')).sheets;
const titles = (p) => p.evaluate(() => (!document.getElementById('ytGrid').hidden ? [...document.querySelectorAll('.ytitem .ti')].map((x) => x.textContent) : [...document.querySelectorAll('.vrow')].filter((x) => x.style.display !== 'none').map((x) => x.querySelector('.c-title').textContent)));
(async () => {
  const browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
  const A = await dev(browser, { viewport: { width: 1366, height: 860 } }, 'คอม');
  // 1) a star on a library song is saved to the sheet
  await A.waitForFunction(() => window.__karaoke.library.some((s) => s.title === 'ใจสั่งมาว่าฮักเจ้า'), null, { timeout: 60000 });
  await A.fill('#q', 'PM30222'); await A.waitForTimeout(300); await A.click('.vrow[data-i="0"] .c-fav'); await A.waitForTimeout(1200);
  assert.ok((sheet().Favorites || []).some((r) => r[3] === 'midi'), 'library star in sheet'); await A.fill('#q', '');
  // 2) YouTube search
  await A.click('[data-f="yt"]'); await A.fill('#ytQ', 'ลำเพลิน'); await A.press('#ytQ', 'Enter');
  await A.waitForFunction(() => /ผลค้นหา YouTube 3/.test(document.getElementById('libCount').textContent), null, { timeout: 10000 });
  console.log('search:', JSON.stringify(await titles(A)));
  assert.strictEqual(await A.$$eval('.ytitem img', (i) => i.filter((x) => /i\.ytimg\.com\/vi\/aaaaaaaaaa1/.test(x.src)).length), 1, 'cover image shown');
  const det = await A.evaluate(() => [...document.querySelectorAll('.ytitem')].map((c) => [c.querySelector('.dur') && c.querySelector('.dur').textContent, c.querySelector('.meta').textContent, c.querySelector('.cn').textContent, c.querySelector('.desc').textContent]));
  console.log('details:', JSON.stringify(det[0])); assert.strictEqual(det[0][0], '4:10'); assert.ok(/ดู 1.2 แสน ครั้ง • \d+ ปีที่แล้ว/.test(det[0][1]), 'views + age');
  await A.screenshot({ path: OUT + '/yt-grid.png' });
  await A.click('.ytitem .fav'); await A.waitForTimeout(1200);
  assert.ok((sheet().Favorites || []).some((r) => r[0] === 'yt:aaaaaaaaaa1'), 'youtube star in sheet');
  // 2b) clicking a clip adds it to the END of the queue (does not play it now)
  await A.evaluate(() => { const K = window.__karaoke; K.act('add', { song: K.library.find((s) => s.kind === 'midi') }); });
  await A.waitForFunction(() => window.__karaoke.engine.kind === 'midi', null, { timeout: 60000 });
  await A.evaluate(() => { const K = window.__karaoke; K.act('add', { song: K.library.find((s) => s.kind === 'audio') }); });
  await A.waitForTimeout(500);
  await A.click('.ytitem:nth-child(2) .th'); await A.waitForTimeout(800);
  const qq = await A.evaluate(() => [window.__karaoke.engine.kind, window.__karaoke.queue.map((x) => x.title)]);
  console.log('after click:', JSON.stringify(qq)); assert.strictEqual(qq[0], 'midi'); assert.ok(/& 2/.test(qq[1][qq[1].length - 1]), 'clip at the end of the queue');
  await A.click('.ytitem:nth-child(3) .n'); await A.waitForTimeout(800);
  const q2 = await A.evaluate(() => window.__karaoke.queue.map((x) => x.title)); console.log('after insert:', JSON.stringify(q2)); assert.ok(/& 3/.test(q2[0]), 'insert = next');
  await A.evaluate(() => { const K = window.__karaoke; K.act('clear', {}); K.act('stop', {}); }); await A.waitForTimeout(500);
  // 3) paste a link
  await A.fill('#ytQ', 'https://youtu.be/dQw4w9WgXcQ?si=x'); await A.click('#ytGo');
  await A.waitForFunction(() => /ผลค้นหา YouTube 1/.test(document.getElementById('libCount').textContent), null, { timeout: 10000 });
  console.log('link:', JSON.stringify(await titles(A)));
  // 4) queue: link clip, a blocked clip, then an MP3 -> play through
  await A.evaluate(() => { const K = window.__karaoke; const yt = (v, t) => ({ id: 'yt:' + v, ytId: v, kind: 'yt', ext: 'yt', title: t, artist: 'ช่อง' });
    K.act('add', { song: yt('dQw4w9WgXcQ', 'คลิปลิงก์') }); K.act('add', { song: yt('BLOCKEDxxxx', 'คลิปถูกปิด') }); K.act('add', { song: K.library.find((s) => s.kind === 'audio') }); });
  await A.waitForFunction(() => window.__karaoke.engine.kind === 'yt' && !document.getElementById('ytBox').hidden, null, { timeout: 15000 });
  await A.waitForTimeout(1500);
  await A.click('#btnPlay'); await A.waitForTimeout(500); const paused = await A.evaluate(() => window.__karaoke.engine.paused);
  await A.click('#btnPlay'); await A.waitForTimeout(500);
  await A.evaluate(() => window.__karaoke.act('key', { d: 1 })); await A.evaluate(() => window.__karaoke.act('rate', { d: 0.25 }));
  const st = await A.evaluate(() => ({ kind: window.__karaoke.engine.kind, t: window.__karaoke.engine.time, dur: window.__karaoke.engine.duration, key: window.__karaoke.engine.key, rate: window.__karaoke.engine.d.yt.rate }));
  console.log('playing yt:', JSON.stringify(st), 'paused after click:', paused);
  assert.ok(paused && st.key === 0 && st.rate === 1.25);
  await A.click('#btnBig'); await A.waitForTimeout(400); await A.screenshot({ path: OUT + '/yt-A.png' });
  console.log('big stage width:', await A.evaluate(() => document.getElementById('previewBox').getBoundingClientRect().width));
  await A.click('#btnBig');
  // 5) copy device: sees the clip, can queue a YouTube clip, its star shows on the master
  const code = (await A.textContent('#roomChip')).match(/\d{5}/)[0];
  const B = await dev(browser, { ...devices['iPad (gen 7)'] }, 'ไอแพด');
  await B.evaluate((c) => window.__karaoke.room.joinCopy(c), code); await B.waitForTimeout(3000);
  console.log('copy sees:', await B.evaluate(() => window.__karaoke.follow && window.__karaoke.follow.song && window.__karaoke.follow.song.title), '| copy ytBox hidden:', await B.evaluate(() => document.getElementById('ytBox').hidden));
  await B.evaluate(() => window.__karaoke.act('add', { song: { id: 'yt:cccccccccc3', ytId: 'cccccccccc3', kind: 'yt', ext: 'yt', title: 'จากไอแพด', artist: 'ช่อง3' } }));
  await B.waitForTimeout(2000);
  const mq = await A.evaluate(() => window.__karaoke.queue.map((x) => x.title)); console.log('master queue:', JSON.stringify(mq));
  assert.ok(mq.includes('จากไอแพด'));
  await B.evaluate(() => { const s = window.__karaoke.library.find((x) => x.kind === 'audio'); document.querySelector('[data-f="all"]').click(); return s.title; });
  // 5b) copy shows the same clip, muted, in step with the master; pause and seek follow
  await A.evaluate(() => { const K = window.__karaoke; K.act('add', { now: true, song: { id: 'yt:eeeeeeeeee5', ytId: 'eeeeeeeeee5', kind: 'yt', ext: 'yt', title: 'ใจสั่งมาว่าฮักเจ้า - เบียร์ พร้อมพงษ์ คาราโอเกะ (Official)', artist: 'ช่องดัง' } }); });
  await B.waitForTimeout(4000);
  console.log('DBG master:', await A.evaluate(() => [window.__karaoke.current && window.__karaoke.current.title, window.__karaoke.engine.kind]), 'copy:', await B.evaluate(() => [window.__karaoke.follow.song && window.__karaoke.follow.song.title, window.__karaoke.follow.yt && window.__karaoke.follow.yt.v, document.getElementById('ytBox').hidden, [...document.querySelectorAll('.toast')].map((x) => x.textContent).join('|')]));
  await B.waitForFunction(() => !document.getElementById('ytBox').hidden && window.__karaoke.follow.yt && window.__karaoke.follow.yt.v === 'eeeeeeeeee5', null, { timeout: 15000 });
  await B.waitForTimeout(2500);
  const sy = async () => ({ a: await A.evaluate(() => window.__karaoke.engine.time), b: await B.evaluate(() => window.__karaoke.follow.yt.getCurrentTime()), muted: await B.evaluate(() => window.__karaoke.follow.yt.isMuted()), bst: await B.evaluate(() => window.__karaoke.follow.yt.getPlayerState()) });
  let x = await sy(); console.log('copy clip:', JSON.stringify(x)); assert.ok(x.muted && Math.abs(x.a - x.b) < 1.5, 'copy muted and in step');
  await A.click('#btnPlay'); await B.waitForTimeout(2500); x = await sy(); console.log('after pause:', JSON.stringify(x)); assert.strictEqual(x.bst, 2);
  await A.click('#btnPlay'); await A.evaluate(() => window.__karaoke.act('seek', { t: 1 })); await B.waitForTimeout(3000); x = await sy(); console.log('after seek:', JSON.stringify(x)); assert.ok(Math.abs(x.a - x.b) < 1.5);
  // lyrics sheet from the MIDI song with the same name
  await B.evaluate(() => { document.body.dataset.pane = 'stage'; });
  assert.ok(!(await B.evaluate(() => document.getElementById('btnLyr').hidden)), 'lyrics button shown for a clip');
  await B.evaluate(() => document.getElementById('btnLyr').click());
  await B.waitForFunction(() => document.querySelectorAll('#lyText p').length > 5, null, { timeout: 15000 });
  console.log('lyrics sheet:', await B.evaluate(() => [document.getElementById('lyPick').innerText, [...document.querySelectorAll('#lyText p')].slice(0, 3).map((p) => p.textContent).join(' / ')]));
  await B.screenshot({ path: OUT + '/yt-lyrics.png' });
  await B.evaluate(() => (document.getElementById('lyricsModal').hidden = true));
  await A.evaluate(() => { const K = window.__karaoke; K.act('clear', {}); K.act('add', { song: { id: 'yt:BLOCKEDxxxx', ytId: 'BLOCKEDxxxx', kind: 'yt', ext: 'yt', title: 'คลิปถูกปิด', artist: 'ช่อง' } }); K.act('add', { song: K.library.find((s) => s.kind === 'audio') }); K.act('next', {}); });
  // 6) clip ends -> blocked clip is skipped with a message -> MP3 plays
  await A.waitForFunction(() => window.__karaoke.engine.kind === 'audio' && window.__karaoke.current, null, { timeout: 30000 });
  const msgs = await A.evaluate(() => [...document.querySelectorAll('.toast')].map((x) => x.textContent).join(' | '));
  console.log('after clip end:', await A.evaluate(() => window.__karaoke.current.title), '| toasts:', msgs.slice(0, 200));
  assert.ok(/ไม่อนุญาตให้เล่นนอก YouTube/.test(msgs)); assert.ok(await A.evaluate(() => document.getElementById('ytBox').hidden), 'player hidden for MP3');
  // 7) favourites tab shows the YouTube favourite on both devices
  await A.click('[data-f="fav"]'); await A.waitForTimeout(500); const favA = await titles(A);
  await B.evaluate(() => document.querySelector('[data-f="fav"]').click()); await B.waitForTimeout(1500); const favB = await titles(B);
  console.log('fav A:', JSON.stringify(favA), '| fav B:', JSON.stringify(favB));
  assert.ok(favB.includes('ใจสั่งมาว่าฮักเจ้า') && favB.some((t) => /ลำเพลิน/.test(t)), 'copy sees stars made on the master');
  console.log('errors', JSON.stringify([...A.errs, ...B.errs])); assert.deepStrictEqual([...A.errs, ...B.errs], []);
  console.log('YOUTUBE TEST PASSED'); await browser.close();
})().catch((e) => { console.error(e); process.exit(1); });
