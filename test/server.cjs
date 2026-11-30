// Local test server: static web app + mock Apps Script (/exec) + mock Drive API (/drive/v3/files)
'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');
const { makeDrive, makeGas } = require('./mock.cjs');

const ROOT = process.argv[2];
const PORT = +process.argv[3] || 8787;
const STATE = process.argv[4] || null;
const WEB = path.join(__dirname, '../web');
const drive = makeDrive(ROOT);
const gas = makeGas(path.join(__dirname, '../gas/Code.gs'), drive, STATE);
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.png': 'image/png', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json', '.sf2': 'application/octet-stream' };
const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'Authorization, Range', 'Access-Control-Expose-Headers': 'Content-Length, Content-Range' };

const server = http.createServer((req, res) => {
  const u = new URL(req.url, 'http://x');
  if (req.method === 'OPTIONS') { res.writeHead(204, cors); return res.end(); }
  if (u.pathname === '/rt-kill') { // test hook: make a device's realtime link half-dead
    let n = 0;
    for (const set of topics.values()) for (const c of set) if (c.meta && c.meta.id === u.searchParams.get('id')) { c.dead = true; n++; }
    res.writeHead(200); return res.end(String(n));
  }
  if (u.pathname === '/exec' && req.method === 'POST') {
    let body = '';
    req.on('data', (c) => (body += c));
    req.on('end', () => { const out = gas.doPost(body); res.writeHead(200, { ...cors, 'Content-Type': 'application/json' }); res.end(out); });
    return;
  }
  if (u.pathname === '/exec') {
    const out = gas.doGet(Object.fromEntries(u.searchParams));
    res.writeHead(200, { ...cors, 'Content-Type': 'application/json' });
    return res.end(out);
  }
  if (u.pathname.startsWith('/drive/v3/files')) {
    const r = drive.handle('GET', req.url, req.headers);
    res.writeHead(r.status, { ...cors, 'Content-Type': r.type || 'application/octet-stream', 'Content-Length': r.body.length, ...(r.headers || {}) });
    return res.end(r.body);
  }
  let p = path.join(WEB, decodeURIComponent(u.pathname));
  if (u.pathname.endsWith('/')) p = path.join(p, 'index.html');
  if (!p.startsWith(WEB) || !fs.existsSync(p)) { res.writeHead(404); return res.end('nf'); }
  const st = fs.statSync(p);
  res.writeHead(200, { 'Content-Type': TYPES[path.extname(p)] || 'application/octet-stream', 'Content-Length': st.size });
  fs.createReadStream(p).pipe(res);
});
// mock realtime relay (broadcast + presence), stands in for Supabase Realtime
const { WebSocketServer } = require(require.resolve('ws', { paths: ['/home/claude/karaoke/node_modules'] }));
const wss = new WebSocketServer({ server, path: '/rt' });
const topics = new Map();
const presence = (topic) => {
  const set = topics.get(topic); if (!set) return;
  const members = [...set].filter((c) => c.meta).map((c) => c.meta);
  for (const c of set) c.send(JSON.stringify({ t: 'presence', members }));
};
wss.on('connection', (ws) => {
  ws.on('message', (raw) => {
    const m = JSON.parse(raw);
    if (m.t === 'join') {
      ws.topic = m.topic; ws.meta = m.meta;
      if (!topics.has(m.topic)) topics.set(m.topic, new Set());
      topics.get(m.topic).add(ws);
      ws.send(JSON.stringify({ t: 'joined' }));
      presence(m.topic);
    } else if (m.t === 'track') { ws.meta = m.meta; presence(ws.topic); }
    else if (m.t === 'msg') {
      if (ws.dead) return; // half-dead link: messages silently vanish
      for (const c of topics.get(ws.topic) || []) if (c !== ws && !c.dead && c.readyState === 1) c.send(JSON.stringify({ t: 'msg', e: m.e, d: m.d }));
    }
  });
  ws.on('close', () => { const set = topics.get(ws.topic); if (set) { set.delete(ws); presence(ws.topic); } });
});
server.listen(PORT, () => console.log('listening ' + PORT));
