// PC-folder import: fake folder picker serving the test files; mock Apps Script state with songs still pending
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path'), assert = require('assert');
const { makeDrive, makeGas } = require('./mock.cjs');
const { spawn } = require('child_process');
const S = process.argv[2], ROOT = path.join(S, 'drive-pc'), STATE = path.join(S, 'pc-state.json');
(async () => {
  fs.rmSync(ROOT, { recursive: true, force: true }); fs.cpSync(path.join(S, 'drive'), ROOT, { recursive: true }); fs.rmSync(STATE, { force: true });
  const drive = makeDrive(ROOT);
  const gas = makeGas(path.join(__dirname, '../gas/Code.gs'), drive, STATE);
  let r = JSON.parse(gas.doGet({ pin: '1234', a: 'scan', restart: '1' }));
  while (r.walking) r = JSON.parse(gas.doGet({ pin: '1234', a: 'scan' }));
  // the EMK was "read" earlier but failed: only its file name was saved
  const st = gas.state(); const emk = st.sheets.Songs.find((x) => x[3] === 'emk'); emk[14] = 'ok';
  fs.writeFileSync(STATE, JSON.stringify(st));
  const pendBefore = JSON.parse(gas.doGet({ pin: '1234', a: 'pending' })).total;
  console.log('pending before', pendBefore, '(+1 failed EMK)');
  // files on the "PC": everything under Karaoke except one NCN midi file (to test not-found)
  const files = [...drive.byId.values()].filter((f) => !f.folder && f.rel.startsWith('Karaoke/') && (process.env.ALL || !/\.mid$/i.test(f.rel))).map((f) => ({ rel: f.rel.slice(8), id: f.id, size: f.size }));
  const srv = spawn('node', [path.join(__dirname, 'server.cjs'), ROOT, '8788', STATE], { stdio: 'ignore' });
  await new Promise((res) => setTimeout(res, 1500));
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 820 } });
  await ctx.addInitScript((files) => {
    const set = (k, v) => localStorage.setItem('k.' + k, JSON.stringify(v));
    set('driveBase', 'http://localhost:8788/drive/v3/files'); set('devAllowAnyUrl', true);
    set('url', 'http://localhost:8788/exec'); set('pin', '1234'); set('rtMock', 'ws://localhost:8788/rt'); set('deviceName', 'PC');
    const mkDir = (name, prefix) => {
      const kids = new Map();
      for (const f of files) if (f.rel.startsWith(prefix)) {
        const rest = f.rel.slice(prefix.length); const seg = rest.split('/')[0];
        if (kids.has(seg)) continue;
        kids.set(seg, rest.includes('/') ? mkDir(seg, prefix + seg + '/') : { kind: 'file', name: seg, getFile: async () => new File([await (await fetch('http://localhost:8788/drive/v3/files/' + f.id + '?alt=media', { headers: { Authorization: 'Bearer tok-1' } })).arrayBuffer()], seg) });
      }
      return { kind: 'directory', name, async *entries() { for (const [k, v] of kids) yield [k, v]; } };
    };
    window.showDirectoryPicker = async () => mkDir('Karaoke', '');
  }, files);
  const p = await ctx.newPage();
  const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto('http://localhost:8788/');
  await p.waitForFunction(() => /เพลง/.test(document.getElementById('libCount').textContent) && !document.getElementById('libCount').textContent.startsWith('0'), null, { timeout: 30000 });
  await p.click('#btnSettings').catch(() => p.evaluate(() => (document.getElementById('settings').hidden = false)));
  await p.waitForTimeout(300);
  await p.click('#btnPcImport');
  await p.waitForFunction(() => /อ่านจาก PC/.test(document.body.innerText), null, { timeout: 60000 });
  const msg = await p.evaluate(() => [...document.querySelectorAll('.toast')].map((x) => x.textContent).join(' | '));
  console.log('toast:', msg);
  const lib = await p.evaluate(() => window.__karaoke.library ? window.__karaoke.library.map((s) => s.title) : null);
  const g2 = makeGas(path.join(__dirname, '../gas/Code.gs'), drive, STATE);
  const left = JSON.parse(g2.doGet({ pin: '1234', a: 'pending' }));
  const songs = JSON.parse(g2.doGet({ pin: '1234', a: 'list' }));
  const titles = songs.songs.map((s) => s[4]);
  console.log('pending after', left.total, left.items.map((x) => x[4]), 'titles', JSON.stringify(titles));
  assert.ok(titles.includes('ใจสั่งมาว่าฮักเจ้า'), 'EMK title read from PC');
  assert.strictEqual(left.total, process.env.ALL ? 0 : 1, 'only the file missing on the PC is still pending');
  assert.ok(process.env.ALL ? !/ไม่พบในเครื่อง/.test(msg) && titles.filter((t) => t === 'ใจสั่งมาว่าฮักเจ้า').length === 2 : /ไม่พบในเครื่อง/.test(msg));
  assert.deepStrictEqual(errs, []);
  console.log('PC IMPORT TEST PASSED');
  await browser.close(); srv.kill();
})().catch((e) => { console.error(e); process.exit(1); });
