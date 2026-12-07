// Multi-device rooms: every device is Master of its own 5-digit room; "Copy" joins another device's room.
// Transport: Supabase Realtime (broadcast + presence) in production, a local WebSocket relay in tests.
import { RealtimeClient } from '@supabase/realtime-js';
import { LS } from './drive.js';

export const SUPABASE_URL = 'https://jmkummbkiydmsmfnvomo.supabase.co';
export const SUPABASE_KEY = 'sb_publishable_LRKl8c2wv-VDA11htpcwnw_0a34aTlE';
const TOPIC = (code) => 'karaoke-room-' + code;

/* ---------------- transports ---------------- */
class SupabaseTransport {
  constructor() {
    // worker: heartbeats run in a Web Worker so background tabs / dimmed screens don't get dropped
    this.client = new RealtimeClient(SUPABASE_URL.replace(/^http/, 'ws') + '/realtime/v1', {
      params: { apikey: SUPABASE_KEY }, heartbeatIntervalMs: 15000, worker: typeof Worker !== 'undefined',
      reconnectAfterMs: (n) => [500, 1000, 2000, 4000][n - 1] || 5000,
    });
  }
  ensureSocket() { try { if (!this.client.isConnected()) this.client.connect(); } catch { }
  }
  join(code, id, meta, { onMsg, onPresence, onStatus }) {
    const ch = this.client.channel(TOPIC(code), { config: { broadcast: { self: false, ack: false }, presence: { key: id } } });
    ch.on('broadcast', { event: 'm' }, ({ payload }) => onMsg(payload.e, payload.d));
    const sync = () => {
      const st = ch.presenceState();
      onPresence(Object.values(st).map((arr) => arr[arr.length - 1]).filter(Boolean));
    };
    ch.on('presence', { event: 'sync' }, sync);
    ch.on('presence', { event: 'join' }, sync);
    ch.on('presence', { event: 'leave' }, sync);
    let cur = meta;
    const handle = {
      send: (e, d) => ch.send({ type: 'broadcast', event: 'm', payload: { e, d } }),
      track: (m) => { cur = m; return ch.track(m).catch(() => { }); },
      leave: () => { try { ch.untrack(); } catch { } return this.client.removeChannel(ch); },
    };
    return new Promise((resolve) => {
      let done = false;
      const finish = () => { if (!done) { done = true; resolve(handle); } };
      // never fail hard: if the server is slow we still return the handle; the channel keeps retrying
      setTimeout(finish, 15000);
      ch.subscribe((status) => {
        onStatus && onStatus(status);
        if (status === 'SUBSCRIBED') {
          ch.track(cur).catch(() => { }); // (re)announce this device; don't wait for the reply
          finish();
        }
      });
    });
  }
}

class WsTransport {
  // test relay: {t:'join'|'track'|'msg'|'leave'}
  constructor(url) { this.url = url; }
  join(code, id, meta, { onMsg, onPresence, onStatus }) {
    return new Promise((resolve, reject) => {
      const ws = new WebSocket(this.url);
      let ok = false;
      ws.onopen = () => { ws.send(JSON.stringify({ t: 'join', topic: TOPIC(code), id, meta })); };
      ws.onmessage = (ev) => {
        const m = JSON.parse(ev.data);
        if (m.t === 'joined' && !ok) {
          ok = true; onStatus && onStatus('SUBSCRIBED');
          resolve({
            send: (e, d) => ws.readyState === 1 && ws.send(JSON.stringify({ t: 'msg', e, d })),
            track: (mm) => ws.readyState === 1 && ws.send(JSON.stringify({ t: 'track', meta: mm })),
            leave: () => { try { ws.close(); } catch { } },
          });
        } else if (m.t === 'presence') onPresence(m.members);
        else if (m.t === 'msg') onMsg(m.e, m.d);
      };
      ws.onerror = () => { if (!ok) reject(new Error('ติดต่อระบบห้องไม่ได้')); };
      ws.onclose = () => { onStatus && onStatus('CLOSED'); };
    });
  }
}

export function makeTransport() {
  const mock = LS.get('rtMock', null);
  return mock ? new WsTransport(mock) : new SupabaseTransport();
}

/* ---------------- identity ---------------- */
export function deviceIdentity() {
  let id = LS.get('deviceId', null);
  if (!id) { id = (crypto.randomUUID ? crypto.randomUUID() : String(Math.random()).slice(2) + Date.now()); LS.set('deviceId', id); }
  let code = LS.get('code', null);
  if (!/^\d{5}$/.test(code || '')) { code = newCode(); LS.set('code', code); }
  let name = LS.get('deviceName', '');
  if (!name) name = guessName();
  return { id, code, name };
}
export function newCode() { return String(10000 + Math.floor(Math.random() * 90000)); }
function guessName() {
  const ua = navigator.userAgent;
  if (/iPad|Macintosh/.test(ua) && navigator.maxTouchPoints > 1) return 'iPad';
  if (/iPhone/.test(ua)) return 'iPhone';
  if (/Android/.test(ua)) return /Mobile/.test(ua) ? 'มือถือ Android' : 'แท็บเล็ต Android';
  if (/Windows/.test(ua)) return 'คอมพิวเตอร์ Windows';
  if (/Mac/.test(ua)) return 'Mac';
  return 'อุปกรณ์';
}

/* ---------------- room protocol ---------------- */
/**
 * app hooks:
 *  snapshot() -> {queue, current, pos, playing, rate, key, melodyOn}
 *  applySnapshot(snap, {becomeMaster})   follower/new-master applies master state
 *  onCmd(action, args, fromName)         master executes a copy's command
 *  onChange()                            role/members/lost changed -> refresh UI
 *  onRequest(fromId, fromName)           master: someone asks to become master
 *  onDenied()                            copy: request refused
 *  demote()                              master lost its role -> stop audio
 *  tick(t)                               follower: playback position update
 */
const epochNow = () => performance.timeOrigin + performance.now();
/** fingerprint of what a Copy must show: current song + every queued song, in order */
export function queueHash(snap) {
  let h = 5381;
  const str = (snap.current ? snap.current.uid : '-') + '|' + (snap.queue || []).map((x) => x.uid).join(',');
  for (let i = 0; i < str.length; i++) h = ((h * 33) ^ str.charCodeAt(i)) >>> 0;
  return h.toString(36) + ':' + (snap.queue || []).length;
}

export class Room {
  constructor(app) {
    this.app = app;
    this.tr = makeTransport();
    const me = deviceIdentity();
    Object.assign(this, me);
    this.role = 'master'; this.roomCode = me.code; this.term = 0;
    this.members = []; this.conn = null; this.status = 'connecting'; this.lost = false;
    this.knownTerm = 0; this.lostTimer = null; this.tickTimer = null; this.stateTimer = null; this.pendingReq = false;
    this.lastIn = Date.now(); this.lastOk = Date.now(); this.pending = new Map(); this.seenCids = [];
    this.rejoining = false;
    // watchdog: notice a silent / half-dead connection and rejoin by itself
    setInterval(() => this.watch(), 3000);
    const wake = () => { if (document.visibilityState !== 'hidden') this.check('wake'); };
    document.addEventListener('visibilitychange', wake);
    window.addEventListener('online', () => this.check('online'));
    window.addEventListener('pageshow', wake);
    window.addEventListener('focus', wake);
  }

  /* ---------------- connection health ---------------- */
  watch() {
    if (!this.conn || this.rejoining) return;
    const now = Date.now();
    if (this.status === 'SUBSCRIBED') this.lastOk = now;
    // copies ping the master so both sides can tell the link is alive
    if (this.isCopy) { this.send('ping', {}); if (Date.now() - (this.lastClock || 0) > 5000) this.clockPing(); }
    const others = this.members.filter((m) => m.id !== this.id).length;
    let why = null;
    if (this.status !== 'SUBSCRIBED' && now - this.lastOk > 10000) why = 'status ' + this.status;
    else if (this.isCopy && this.masterMember() && now - this.lastIn > 9000) why = 'no data from master';
    else if (!this.isCopy && others > 0 && now - this.lastIn > 10000 && now - (this.lastRejoin || 0) > 30000) why = 'no data from copies';
    if (why) this.rejoin(why);
  }
  check(reason) {
    if (this.tr.ensureSocket) this.tr.ensureSocket();
    if (!this.conn || this.rejoining) return;
    const others = this.members.filter((m) => m.id !== this.id).length;
    if (this.status !== 'SUBSCRIBED' || ((this.isCopy || others > 0) && Date.now() - this.lastIn > 5000)) this.rejoin(reason);
    else if (this.isCopy) this.send('hello', {});
  }
  async rejoin(why) {
    if (this.rejoining) return;
    this.rejoining = true; this.lastRejoin = Date.now();
    try { console.warn('[room] rejoin:', why); const L = window.__karaoke && window.__karaoke.log; if (L) { L.push([Date.now() % 100000, 'rejoin', why]); if (L.length > 200) L.shift(); } } catch { }
    try {
      if (this.tr.ensureSocket) this.tr.ensureSocket();
      const role = this.role, code = this.roomCode, term = this.term;
      await this.enter(code, role);
      this.term = Math.max(this.term, term);
      if (this.conn) this.conn.track(this.meta());
      this.lastIn = Date.now();
      if (this.isCopy) this.send('hello', {}); else this.stateChanged();
      for (const [cid, p] of this.pending) this.send('cmd', p.msg); // resend unanswered commands
    } catch (e) { /* next watchdog round retries */ }
    finally { this.rejoining = false; }
  }

  meta() { return { id: this.id, name: this.name, role: this.role, term: this.term, since: this.since || Date.now() }; }
  get isCopy() { return this.role === 'copy'; }
  get online() { return this.status === 'SUBSCRIBED'; }

  async start() { await this.enter(this.code, 'master'); }

  async enter(code, role) {
    await this.close();
    this.clockSamples = []; this.offset = null; this.ver = undefined; this.qh = undefined; // a new room / Master: measure again
    const same = this.since && role === this.role && code === this.roomCode;
    this.roomCode = code; this.role = role; this.since = same ? this.since : Date.now(); this.members = [];
    this.lastIn = Date.now();
    if (role === 'master') { this.term = Math.max(this.term, 1); }
    const gen = (this.gen = (this.gen || 0) + 1);
    const h = {
      onMsg: (e, d) => { if (gen === this.gen) this.onMsg(e, d); },
      onPresence: (m) => { if (gen === this.gen) this.onPresence(m); },
      onStatus: (s) => { if (gen === this.gen) { this.status = s; this.app.onChange(); } },
    };
    this.status = 'connecting';
    this.conn = await this.tr.join(code, this.id, this.meta(), h);
    if (role === 'master') this.startTicks();
    this.app.onChange();
  }

  async close() {
    clearInterval(this.tickTimer); this.tickTimer = null;
    clearTimeout(this.lostTimer); this.lostTimer = null;
    if (this.conn) { try { await this.conn.leave(); } catch { } this.conn = null; }
    this.lost = false;
  }

  /** join another device's room as Copy. throws if no master with that code is online */
  async joinCopy(code) {
    if (!/^\d{5}$/.test(code)) throw new Error('รหัสต้องเป็นตัวเลข 5 หลัก');
    if (code === this.roomCode && !this.isCopy) throw new Error('นี่คือรหัสของเครื่องนี้เอง');
    const prev = this.roomCode;
    this.app.demote();
    await this.enter(code, 'copy');
    const found = await this.waitFor(() => this.masterMember(), 5000);
    if (!found) {
      await this.enter(this.code, 'master');
      throw new Error('ไม่พบเครื่องรหัส ' + code + ' (ตรวจรหัส และเครื่องนั้นต้องเปิดโปรแกรมอยู่)');
    }
    this.knownTerm = found.term || 0;
    this.send('hello', {});
    return found;
  }

  /** leave the room and go back to being master of my own code */
  async leave() {
    this.app.demote();
    await this.enter(this.code, 'master');
    // someone else took over my code earlier? get a new one
    const other = await this.waitFor(() => this.members.find((m) => m.role === 'master' && m.id !== this.id), 1500);
    if (other) {
      this.code = newCode(); LS.set('code', this.code);
      await this.enter(this.code, 'master');
    }
    this.app.applySnapshot(null, { becomeMaster: true, fresh: true });
  }

  waitFor(fn, ms) {
    return new Promise((res) => {
      const t0 = Date.now();
      const iv = setInterval(() => { const v = fn(); if (v || Date.now() - t0 > ms) { clearInterval(iv); res(v || null); } }, 100);
    });
  }

  masterMember() {
    const ms = this.members.filter((m) => m.role === 'master' && m.id !== this.id);
    ms.sort((a, b) => (b.term || 0) - (a.term || 0) || String(a.id).localeCompare(String(b.id)));
    return ms[0] || null;
  }

  send(e, d) {
    if (!this.conn) return;
    try { const L = window.__karaoke && window.__karaoke.log; if (L && e !== 'tick' && e !== 'drum' && e !== 'dj') { L.push([Date.now() % 100000, 'out', e]); if (L.length > 200) L.shift(); } } catch { }
    const r = this.conn.send(e, { ...d, from: this.id, fromName: this.name });
    if (r && r.then) r.then((x) => { if (x && x !== 'ok') { try { const L = window.__karaoke.log; L.push([Date.now() % 100000, 'sendResult', e, String(x)]); if (L.length > 200) L.shift(); } catch { } } });
  }

  /* ---- clock: how far this device's clock is from the Master's (NTP-style ping / pong) ---- */
  clockPing() { this.lastClock = Date.now(); this.send('tping', { t0: epochNow() }); }
  clockSample(d) {
    const t1 = epochNow(), rtt = t1 - d.t0;
    if (rtt < 0 || rtt > 10000) return;
    (this.clockSamples = this.clockSamples || []).push({ rtt, off: d.tm - (d.t0 + rtt / 2), at: Date.now() });
    if (this.clockSamples.length > 10) this.clockSamples.shift();
    const best = this.clockSamples.reduce((a, b) => (b.rtt < a.rtt ? b : a)); // the fastest round trip is the most exact
    this.offset = best.off; this.rtt = rtt; this.bestRtt = best.rtt;
    if (this.clockSamples.length < 4) setTimeout(() => this.isCopy && this.clockPing(), 400); // a few quick samples at the start
  }
  /** a Master time (ms since 1970 on the Master) as performance.now() on this device; null if not known yet */
  localPerf(atMaster) {
    if (atMaster == null || this.offset == null) return null;
    return atMaster - this.offset - performance.timeOrigin;
  }
  resync(why) {
    if (Date.now() - (this.lastResync || 0) < 1500) return;
    this.lastResync = Date.now(); this.resyncs = (this.resyncs || 0) + 1; this.lastResyncWhy = why;
    const L = window.__karaoke && window.__karaoke.log; if (L) { L.push([Date.now() % 100000, 'resync', why]); if (L.length > 200) L.shift(); }
    this.send('hello', {});
  }
  syncInfo() {
    return { offset: this.offset, rtt: this.bestRtt, tickAge: this.lastTickAt ? Date.now() - this.lastTickAt : null, resyncs: this.resyncs || 0, lastResync: this.lastResync || 0, why: this.lastResyncWhy || '' };
  }

  /* ---- master side ---- */
  /** every change of state gets a new version number; ticks repeat the number + a fingerprint of the queue,
   *  so a Copy that missed a 'state' message notices and asks again */
  stateChanged() {
    if (this.isCopy || !this.conn) return;
    clearTimeout(this.stateTimer);
    this.stateTimer = setTimeout(() => {
      this.ver = (this.ver || 0) + 1;
      const snap = this.app.snapshot();
      this.lastQh = queueHash(snap);
      this.send('state', { snap, term: this.term, v: this.ver, qh: this.lastQh, at: epochNow() });
    }, 80);
  }
  startTicks() {
    clearInterval(this.tickTimer);
    this.tickTimer = setInterval(() => {
      if (this.isCopy || !this.conn || (this.members.length < 2 && Date.now() - this.lastIn > 10000)) return;
      const s = this.app.snapshot();
      this.send('tick', { uid: s.current && s.current.uid, pos: s.pos, playing: s.playing, rate: s.rate, key: s.key, term: this.term, v: this.ver || 0, qh: queueHash(s), at: epochNow() });
    }, 500);
  }
  respond(toId, accept) {
    if (!accept) { this.send('deny', { to: toId }); return; }
    const snap = this.app.snapshot();
    const term = this.term + 1;
    this.send('grant', { to: toId, snap, term });
    // become copy of the same room
    this.app.demote();
    this.role = 'copy'; this.term = term; this.knownTerm = term;
    clearInterval(this.tickTimer);
    this.conn.track(this.meta());
    this.app.applySnapshot(snap, { becomeMaster: false });
    this.app.onChange();
  }

  /* ---- copy side ---- */
  cmd(a, args) {
    const cid = Math.random().toString(36).slice(2, 10);
    const msg = { a, args: args || {}, cid };
    const p = { msg, tries: 1 };
    this.pending.set(cid, p);
    this.send('cmd', msg);
    const retry = () => {
      if (!this.pending.has(cid)) return;
      if (p.tries >= 8) { this.pending.delete(cid); this.app.onCmdFailed && this.app.onCmdFailed(a); this.rejoin('command not acknowledged'); return; }
      p.tries++;
      if (p.tries === 3) this.rejoin('command retry');
      else this.send('cmd', msg);
      p.timer = setTimeout(retry, 2500);
    };
    p.timer = setTimeout(retry, 2500);
  }
  requestMaster() { this.pendingReq = true; this.send('req', {}); this.app.onChange(); }
  claimMaster() {
    const term = Math.max(this.knownTerm, this.term) + 1;
    this.becomeMaster(term, this.lastSnap);
    this.send('claim', { term });
  }
  becomeMaster(term, snap) {
    this.role = 'master'; this.term = term; this.knownTerm = term; this.lost = false; this.pendingReq = false;
    clearTimeout(this.lostTimer);
    this.conn.track(this.meta());
    this.startTicks();
    this.app.applySnapshot(snap, { becomeMaster: true });
    this.app.onChange();
    this.stateChanged();
  }

  /* ---- incoming ---- */
  onMsg(e, d) {
    this.lastIn = Date.now();
    if (e === 'ping') return;
    if (e === 'ack') { if (d.to === this.id) { const p = this.pending.get(d.cid); if (p) { clearTimeout(p.timer); this.pending.delete(d.cid); } } return; }
    try { const L = window.__karaoke && window.__karaoke.log; if (L && e !== 'tick' && e !== 'drum' && e !== 'dj') { L.push([Date.now() % 100000, 'in', e, d.fromName || '']); if (L.length > 200) L.shift(); } } catch { }
    if (e === 'hello' && !this.isCopy) { this.stateChanged(); return; }
    if (e === 'drum') { if (!this.isCopy && this.app.onDrum) this.app.onDrum(d); return; }
    if (e === 'dj') { if (!this.isCopy && this.app.onDj) this.app.onDj(d); return; }
    if (e === 'tping' && !this.isCopy) { this.send('tpong', { to: d.from, t0: d.t0, tm: epochNow() }); return; }
    if (e === 'tpong') { if (d.to === this.id) this.clockSample(d); return; }
    if (e === 'state' && this.isCopy) {
      if ((d.term || 0) < this.knownTerm) return;
      this.knownTerm = d.term || 0;
      this.lastSnap = d.snap; this.ver = d.v; this.qh = d.qh; this.lastTickAt = Date.now();
      this.app.applySnapshot(d.snap, { becomeMaster: false, at: d.at });
      return;
    }
    if (e === 'tick' && this.isCopy) {
      if ((d.term || 0) < this.knownTerm) return;
      this.lastTickAt = Date.now();
      if (d.v !== undefined && (d.v !== this.ver || d.qh !== this.qh)) this.resync(d.v !== this.ver ? 'version' : 'queue');
      if (this.lastSnap) Object.assign(this.lastSnap, { pos: d.pos, playing: d.playing, rate: d.rate, key: d.key });
      this.app.tick(d);
      return;
    }
    if (e === 'cmd' && !this.isCopy) {
      if (d.cid) {
        this.send('ack', { to: d.from, cid: d.cid });
        if (this.seenCids.includes(d.cid)) return; // retry of a command already done
        this.seenCids.push(d.cid); if (this.seenCids.length > 200) this.seenCids.shift();
      }
      this.app.onCmd(d.a, d.args || {}, d.fromName);
      return;
    }
    if (e === 'req' && !this.isCopy) { this.app.onRequest(d.from, d.fromName); return; }
    if (e === 'deny' && d.to === this.id) { this.pendingReq = false; this.app.onDenied(); this.app.onChange(); return; }
    if (e === 'grant') {
      if (d.to !== this.id) { this.clockSamples = []; this.offset = null; } // another device became Master
      this.knownTerm = Math.max(this.knownTerm, d.term);
      if (d.to === this.id) this.becomeMaster(d.term, d.snap);
      return;
    }
    if (!['hello', 'state', 'tick', 'cmd', 'req', 'deny', 'grant', 'claim', 'ping', 'ack', 'tping', 'tpong'].includes(e)) { this.app.onOther && this.app.onOther(e, d); return; }
    if (e === 'claim') {
      if (d.term > this.knownTerm || (d.term === this.knownTerm && !this.isCopy && d.from < this.id)) {
        this.knownTerm = d.term;
        if (!this.isCopy) { // I lose
          this.app.demote(); this.role = 'copy'; clearInterval(this.tickTimer); this.conn.track(this.meta()); this.app.onChange();
        }
        this.send('hello', {});
      }
    }
  }

  onPresence(members) {
    this.members = members;
    if (!this.isCopy) {
      // conflict: another master with a higher term in my room -> step down
      const other = this.masterMember();
      if (other && ((other.term || 0) > this.term || ((other.term || 0) === this.term && String(other.id) < String(this.id)))) {
        this.app.demote(); this.role = 'copy'; this.knownTerm = other.term || 0;
        clearInterval(this.tickTimer); this.conn && this.conn.track(this.meta());
        this.send('hello', {});
      }
    } else {
      const m = this.masterMember();
      if (m) { clearTimeout(this.lostTimer); this.lostTimer = null; if (this.lost) { this.lost = false; this.send('hello', {}); } }
      else if (!this.lostTimer && !this.lost) {
        this.lostTimer = setTimeout(() => { this.lostTimer = null; if (!this.masterMember()) { this.lost = true; this.app.onChange(); } }, 3000);
      }
    }
    this.app.onChange();
  }

  setName(n) { this.name = n; LS.set('deviceName', n); if (this.conn) this.conn.track(this.meta()); }
}
