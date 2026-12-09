// v3.9 Hi-Fi music player: Drive songs (cover art, DSP, VU), queue, radio (with / without DSP permission), YouTube, karaoke output option
const { chromium, devices } = require('playwright'); const assert = require('assert'); const fs = require('fs');
const OUT = process.argv[2], RADIO = fs.readFileSync(process.argv[3]);
const FAKE_YT = fs.readFileSync(__dirname + '/youtube.cjs', 'utf8').match(/const FAKE_YT = `([\s\S]*?)`;/)[1];
async function setup(ctx) {
  await ctx.route('https://www.youtube.com/iframe_api', (r) => r.fulfill({ status: 200, contentType: 'text/javascript', body: FAKE_YT }));
  await ctx.route('https://*.api.radio-browser.info/**', (r) => r.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify([
    { stationuuid: 'a1', name: 'สถานีทดสอบ เปิด DSP', url: 'https://radio.test/cors.mp3', url_resolved: 'https://radio.test/cors.mp3', favicon: '', tags: 'pop,thai', countrycode: 'TH', codec: 'MP3', bitrate: 128, hls: 0 },
    { stationuuid: 'a2', name: 'สถานีไม่อนุญาต DSP', url: 'https://radio.test/nocors.mp3', url_resolved: 'https://radio.test/nocors.mp3', favicon: '', tags: 'luktung', countrycode: 'TH', codec: 'MP3', bitrate: 64, hls: 0 },
    { stationuuid: 'a3', name: 'สถานี http (ข้าม)', url: 'http://radio.test/x.mp3', url_resolved: 'http://radio.test/x.mp3', hls: 0 }]) }));
  await ctx.route('https://radio.test/cors.mp3', (r) => r.fulfill({ status: 200, contentType: 'audio/mpeg', headers: { 'access-control-allow-origin': '*' }, body: RADIO }));
  // a real browser refuses a station without CORS headers when we ask to process it; simulate that
  await ctx.route('https://radio.test/nocors.mp3', (r) => (r.request().headers().origin ? r.fulfill({ status: 403, body: '' }) : r.fulfill({ status: 200, contentType: 'audio/mpeg', body: RADIO })));
  await ctx.addInitScript(() => { const set = (k, v) => localStorage.setItem('k.' + k, JSON.stringify(v)); set('driveBase', 'http://localhost:8787/drive/v3/files'); set('devAllowAnyUrl', true); set('url', 'http://localhost:8787/exec'); set('pin', '1234'); set('rtMock', 'ws://localhost:8787/rt'); });
}
(async () => {
  const b = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
  const ctx = await b.newContext({ viewport: { width: 1366, height: 900 } }); await setup(ctx);
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto('http://localhost:8787/'); await p.waitForFunction(() => window.__karaoke && window.__karaoke.library.filter((s) => s.kind === 'audio').length >= 2, null, { timeout: 60000 }); await p.waitForTimeout(800);
  const H = (fn) => p.evaluate(fn);
  await p.click('#btnHifi'); await p.waitForSelector('#hifi:not([hidden])'); await p.click('#hifi [data-ml="v:songs"]'); await p.waitForTimeout(300);
  const lib = await p.$$eval('#hifi .hf-item .hf-it b', (x) => x.map((e) => e.textContent)); console.log('library:', JSON.stringify(lib)); assert.ok(lib.length >= 2);
  // play the song that has a cover picture
  await p.click('#hifi .hf-item:has-text("เพลงมีปก")');
  await p.waitForFunction(() => window.__karaoke.hifi.playing && window.__karaoke.hifi.active && window.__karaoke.hifi.active.a.currentTime > 0.3, null, { timeout: 20000 });
  console.log('now:', await p.textContent('#hifi .hf-title'), '|', await p.textContent('#hifi .hf-src'), '| cover:', /blob:/.test(await p.$eval('#hifi .hf-cover', (e) => e.style.backgroundImage)));
  await p.waitForTimeout(1200);
  const vu = await H(() => window.__karaoke.hifi.vu.map((v) => +v.toFixed(1))); console.log('VU dB:', JSON.stringify(vu)); assert.ok(vu[0] > -24, 'VU moves');
  // DSP
  await p.click('#hifi [data-field="hall"]'); await p.click('#hifi [data-t="enhancer"]'); await p.click('#hifi [data-t="loudness"]');
  await p.click('#hifi [data-a="eq"]'); await p.click('#hifi [data-preset="luktung"]'); await p.waitForTimeout(400);
  const d = await H(() => { const D = window.__karaoke.hifiDsp; return { field: D.field, wet: +D.wet.gain.value.toFixed(2), ex: +D.exGain.gain.value.toFixed(2), b6: +D.bands[5].gain.value.toFixed(1), loud: +D.loudLo.gain.value.toFixed(1) }; });
  console.log('DSP:', JSON.stringify(d), '| chips:', await p.textContent('#hifi .hf-chips')); assert.strictEqual(d.field, 'hall'); assert.ok(d.wet > 0.2 && d.ex > 0.1 && d.b6 === 3);
  await p.screenshot({ path: OUT + '/hifi-champagne.png' });
  await p.click('#hifi [data-t="vocalCut"]'); await p.waitForTimeout(300); console.log('vocal cut mid gain:', await H(() => +window.__karaoke.hifiDsp.midFull.gain.value.toFixed(2)));
  await p.click('#hifi [data-t="vocalCut"]'); await p.click('#hifi [data-t="pure"]'); await p.waitForTimeout(300);
  console.log('pure direct:', await H(() => [+window.__karaoke.hifiDsp.direct.gain.value.toFixed(2), +window.__karaoke.hifiDsp.proc.gain.value.toFixed(2)].join('/'))); await p.click('#hifi [data-t="pure"]');
  // queue + next
  await p.click('#hifi .hf-item:has-text("เพลงเอ็มพีสาม") [data-act="add"]');
  await p.click('#hifi [data-htab="queue"]'); const q = await p.$$eval('#hifi .hf-item b', (x) => x.map((e) => e.textContent)); console.log('queue:', JSON.stringify(q));
  await p.click('#hifi [data-a="next"]'); await p.waitForTimeout(1500); console.log('after next:', await p.textContent('#hifi .hf-title'));
  // radio
  await p.click('#hifi [data-htab="radio"]'); await p.waitForSelector('#hifi .hf-item:has-text("สถานีทดสอบ")', { timeout: 10000 });
  const st = await p.$$eval('#hifi .hf-item b', (x) => x.map((e) => e.textContent)); console.log('stations:', JSON.stringify(st)); assert.strictEqual(st.length, 2, 'http station hidden');
  await p.click('#hifi .hf-item:has-text("เปิด DSP")'); await p.waitForFunction(() => window.__karaoke.hifi.playing && window.__karaoke.hifi.radioCors === true && window.__karaoke.hifi.radio.a.currentTime > 0.2, null, { timeout: 15000 });
  console.log('radio with DSP: ok | chips:', await p.textContent('#hifi .hf-chips'));
  await p.click('#hifi .hf-item:has-text("ไม่อนุญาต") [data-act="fav"]');
  await p.click('#hifi .hf-item:has-text("ไม่อนุญาต")');   await p.click('#hifi .hf-item:has-text("ไม่อนุญาต")'); await p.waitForFunction(() => window.__karaoke.hifi.radioCors === false && !window.__karaoke.hifi.radioPlain.paused, null, { timeout: 15000 });
  console.log('radio without DSP permission plays directly | chips:', await p.textContent('#hifi .hf-chips')); assert.ok(/ไม่ได้/.test(await p.textContent('#hifi .hf-chips')));
  // YouTube by link
  await p.click('#hifi [data-htab="yt"]'); await p.fill('#hifi .hf-search input', 'https://youtu.be/aaaaaaaaaa1'); await p.waitForTimeout(300);
  await p.click('#hifi .hf-item'); await p.waitForFunction(() => window.__karaoke.hifi.cur && window.__karaoke.hifi.cur.src === 'yt' && window.__karaoke.hifi.playing && !document.querySelector('#hifi .hf-yt').hidden, null, { timeout: 10000 });
  const ytVis = await p.isVisible('#hifi .hf-yt'); console.log('youtube plays, small player visible:', ytVis); assert.ok(ytVis);
  // black theme screenshot
  await p.selectOption('#hifi [data-x="theme"]', 'black'); await p.waitForTimeout(400); await p.screenshot({ path: OUT + '/hifi-black.png' });
  // use the Hi-Fi sound for karaoke too
  await p.check('#hifi [data-x="karaoke"]'); console.log('karaoke chain:', await H(() => !!window.__karaoke.engine.kOut && JSON.parse(localStorage.getItem('k.hifiKaraoke'))));
  // close -> chip; karaoke song pauses the player
  await p.click('#hifi [data-a="close"]'); await p.waitForTimeout(300); console.log('chip:', await p.isVisible('#hifiChip'), await p.textContent('#hifiChip'));
  await p.fill('#q', 'PM30222'); await p.waitForTimeout(300); await p.dblclick('.vrow[data-i="0"]');
  await p.waitForFunction(() => window.__karaoke.engine.kind === 'midi', null, { timeout: 60000 });
  console.log('player after karaoke started:', await H(() => window.__karaoke.hifi.playing ? 'still playing' : 'paused'));
  assert.ok(!(await H(() => window.__karaoke.hifi.playing)));
  // phone layout
  const pc = await b.newContext({ ...devices['iPhone 13'] }); await setup(pc); const ph = await pc.newPage(); ph.on('pageerror', (e) => errs.push('phone: ' + e.message));
  await ph.goto('http://localhost:8787/'); await ph.waitForFunction(() => window.__karaoke && window.__karaoke.library.length > 0, null, { timeout: 60000 });
  await ph.evaluate(() => document.getElementById('btnHifi').click()); await ph.waitForTimeout(800); await ph.screenshot({ path: OUT + '/hifi-phone.png' });
  console.log('phone page width:', await ph.evaluate(() => document.getElementById('hifi').scrollWidth + '/' + innerWidth));
  console.log('errors', JSON.stringify(errs)); assert.strictEqual(errs.length, 0);
  console.log('HIFI TEST PASSED'); await b.close();
})().catch((e) => { console.error('FAIL', e); process.exit(1); });
