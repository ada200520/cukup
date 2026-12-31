// The two jobs that must not be trusted to a browser: deciding which marks a sponsor pays for, and believing a payment.
// The contest demo does not call this. It is the reference for a live version, with tests in tests/server.test.mjs.
// store: { get(key), put(key, value), putIfAbsent(key, value) -> boolean }. Any database with a unique key will do.
import { setModels, guardScore, handFeatures, tidyHand } from '../app/js/models.js';

const reply = (status, body) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const enc = new TextEncoder();
async function hmacOk(secret, body, given) {
  if (!/^[0-9a-f]{64}$/i.test(given || '')) return false;
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['verify']);
  return crypto.subtle.verify('HMAC', key, Uint8Array.from(given.match(/../g), (x) => parseInt(x, 16)), enc.encode(body));
}
// How far the pen is from the middle of the drawing at 32 moments, and how long it took. Moving, turning or delaying a copy changes none of it.
const MOMENTS = 32, CLOSE = 3, SHAPES = 2000;
export function profile(strokes) {
  const q = strokes.flat(), t0 = q[0][2], T = Math.max(1, q[q.length - 1][2] - t0), at = []; let i = 0;
  for (let k = 0; k < MOMENTS; k++) { const t = t0 + (T * k) / (MOMENTS - 1); while (i < q.length - 2 && q[i + 1][2] < t) i++; const a = q[i], b = q[i + 1] || a, u = b[2] > a[2] ? Math.min(1, Math.max(0, (t - a[2]) / (b[2] - a[2]))) : 0; at.push([a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u]); }
  const mx = at.reduce((s, p) => s + p[0], 0) / MOMENTS, my = at.reduce((s, p) => s + p[1], 0) / MOMENTS; return [Math.round(T), ...at.map(([x, y]) => Math.round(Math.hypot(x - mx, y - my)))];
}
const same = (a, b) => Math.abs(a[0] - b[0]) <= 40 && a.every((v, k) => !k || Math.abs(v - b[k]) <= CLOSE);
async function hash(text) { return [...new Uint8Array(await crypto.subtle.digest('SHA-256', enc.encode(text)))].map((x) => x.toString(16).padStart(2, '0')).join(''); }

export function makeServer({ models, store, secret, salt, dailyMarks = 2000, now = () => Date.now() }) {
  setModels(models);
  const day = () => new Date(now() + 8 * 36e5).toISOString().slice(0, 10), hour = () => new Date(now()).toISOString().slice(0, 13); // the day is the Malaysian date

  // The browser sends the raw drawing. The numbers the guard reads are worked out here, and marks from one network are counted here.
  async function mark(req, user) {
    if (!user) return reply(401, { error: 'Sign in so the sponsor can count your mark.' });
    const body = await req.text(); if (body.length > 400000) return reply(413, { error: 'This drawing is too large.' });
    let s; try { s = JSON.parse(body); } catch { return reply(400, { error: 'Not JSON.' }); }
    const num = (x, lo, hi) => Number.isFinite(x) && x >= lo && x <= hi, start = s?.start_ms;
    const ok = typeof s?.animal === 'string' && /^[\w-]{1,40}$/.test(s.animal) && num(start, 0, 864e5) && Array.isArray(s.strokes) && s.strokes.length > 0 && s.strokes.length <= 60
      && s.strokes.every((k) => Array.isArray(k) && k.length > 0 && k.length <= 4000 && k.every((p) => Array.isArray(p) && p.length === 3 && num(p[0], 0, 400) && num(p[1], 0, 400) && num(p[2], 0, 1e13)));
    if (!ok) return reply(400, { error: 'This drawing is incomplete.' });
    if (!(await store.putIfAbsent(`mark:${user.id}:${s.animal}`, now()))) return reply(409, { error: 'You have already written on this cone.' });
    const shape = profile(tidyHand(s.strokes)), known = (await store.get('shapes')) || [], copy = known.some((k) => same(k, shape)); // the same recording sent again
    if (!copy) await store.put('shapes', [...known, shape].slice(-SHAPES));
    const net = `net:${await hash(`${salt}:${hour()}:${req.headers.get('cf-connecting-ip') || ''}`)}`, seen = ((await store.get(net)) || 0) + 1; await store.put(net, seen); // the address itself is never stored
    const { held } = guardScore(handFeatures(tidyHand(s.strokes), start, seen)), key = `sponsor:${day()}`, spent = (await store.get(key)) || 0;
    const counted = !held && !copy && spent < dailyMarks; if (counted) await store.put(key, spent + 1); // the sponsor can never lose more than one day's limit
    return reply(200, { counted });
  }

  // A gift counts only when the payment provider says so, once, for the amount it says.
  async function payment(req) {
    const body = await req.text();
    if (!(await hmacOk(secret, body, req.headers.get('x-signature')))) return reply(401, { error: 'Bad signature.' });
    let e; try { e = JSON.parse(body); } catch { return reply(400, { error: 'Not JSON.' }); }
    if (e.status !== 'paid') return reply(200, { ignored: true });
    if (typeof e.id !== 'string' || typeof e.bill !== 'string' || !Number.isInteger(e.sen) || e.sen < 100) return reply(400, { error: 'This payment is incomplete.' });
    const first = await store.putIfAbsent(`gift:${e.id}`, { bill: e.bill, line: e.line, sen: e.sen, at: now() });
    return reply(200, { recorded: first, repeat: !first });
  }

  return async (req, user) => {
    const { pathname } = new URL(req.url);
    if (req.method === 'POST' && pathname === '/api/mark') return mark(req, user);
    if (req.method === 'POST' && pathname === '/api/payment') return payment(req);
    return reply(404, { error: 'Not found.' });
  };
}
