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
    this.client = new RealtimeClient(SUPABASE_URL.replace(/^http/, 'ws') + '/realtime/v1', { params: { apikey: SUPABASE_KEY, eventsPerSecond: 20 } });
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
export class Room {
  constructor(app) {
    this.app = app;
    this.tr = makeTransport();
    const me = deviceIdentity();
    Object.assign(this, me);
    this.role = 'master'; this.roomCode = me.code; this.term = 0;
    this.members = []; this.conn = null; this.status = 'connecting'; this.lost = false;
    this.knownTerm = 0; this.lostTimer = null; this.tickTimer = null; this.stateTimer = null; this.pendingReq = false;
  }

  meta() { return { id: this.id, name: this.name, role: this.role, term: this.term, since: this.since || Date.now() }; }
  get isCopy() { return this.role === 'copy'; }
  get online() { return this.status === 'SUBSCRIBED'; }

  async start() { await this.enter(this.code, 'master'); }

  async enter(code, role) {
    await this.close();
    this.roomCode = code; this.role = role; this.since = Date.now(); this.members = [];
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
    try { const L = window.__karaoke && window.__karaoke.log; if (L && e !== 'tick') { L.push([Date.now() % 100000, 'out', e]); if (L.length > 200) L.shift(); } } catch { }
    const r = this.conn.send(e, { ...d, from: this.id, fromName: this.name });
    if (r && r.then) r.then((x) => { if (x && x !== 'ok') { try { window.__karaoke.log.push([Date.now() % 100000, 'sendResult', e, String(x)]); } catch { } } });
  }

  /* ---- master side ---- */
  stateChanged() {
    if (this.isCopy || !this.conn) return;
    clearTimeout(this.stateTimer);
    this.stateTimer = setTimeout(() => this.send('state', { snap: this.app.snapshot(), term: this.term }), 80);
  }
  startTicks() {
    clearInterval(this.tickTimer);
    this.tickTimer = setInterval(() => {
      if (this.isCopy || !this.conn || this.members.length < 2) return;
      const s = this.app.snapshot();
      this.send('tick', { uid: s.current && s.current.uid, pos: s.pos, playing: s.playing, rate: s.rate, key: s.key, term: this.term });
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
  cmd(a, args) { this.send('cmd', { a, args: args || {} }); }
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
    try { const L = window.__karaoke && window.__karaoke.log; if (L && e !== 'tick') { L.push([Date.now() % 100000, 'in', e, d.fromName || '']); if (L.length > 200) L.shift(); } } catch { }
    if (e === 'hello' && !this.isCopy) { this.stateChanged(); return; }
    if (e === 'state' && this.isCopy) {
      if ((d.term || 0) < this.knownTerm) return;
      this.knownTerm = d.term || 0;
      this.lastSnap = d.snap;
      this.app.applySnapshot(d.snap, { becomeMaster: false });
      return;
    }
    if (e === 'tick' && this.isCopy) {
      if ((d.term || 0) < this.knownTerm) return;
      if (this.lastSnap) Object.assign(this.lastSnap, { pos: d.pos, playing: d.playing, rate: d.rate, key: d.key });
      this.app.tick(d);
      return;
    }
    if (e === 'cmd' && !this.isCopy) { this.app.onCmd(d.a, d.args || {}, d.fromName); return; }
    if (e === 'req' && !this.isCopy) { this.app.onRequest(d.from, d.fromName); return; }
    if (e === 'deny' && d.to === this.id) { this.pendingReq = false; this.app.onDenied(); this.app.onChange(); return; }
    if (e === 'grant') {
      this.knownTerm = Math.max(this.knownTerm, d.term);
      if (d.to === this.id) this.becomeMaster(d.term, d.snap);
      return;
    }
    if (!['hello', 'state', 'tick', 'cmd', 'req', 'deny', 'grant', 'claim'].includes(e)) { this.app.onOther && this.app.onOther(e, d); return; }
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
