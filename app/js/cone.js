// The cone: its shape, the writing on it, and the link that carries the writing. No page code here, so tests can run it directly.
// Everything is drawn on a 400 x 400 sheet. The seam is at the top. A point on the cone keeps its place when the cone turns or opens flat.
import { write, writable } from './hand.js';
export const C = 200, R0 = 94, R1 = 190, MAX_MARKS = 10, LINK_ROOM = 520;
const TAU = Math.PI * 2, MID = (R0 + R1) / 2, FLAT = (210 / 360) * TAU, FIT = .674;
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));

// ---------- shape ----------
export const angleOf = ([x, y]) => (Math.atan2(y - C, x - C) + Math.PI / 2 + TAU) % TAU; // 0 at the seam, clockwise
export const radiusOf = ([x, y]) => Math.hypot(x - C, y - C);
export const onCone = (p, slack = 0) => { const r = radiusOf(p); return r >= R0 - slack && r <= R1 + slack; };
// open: 0 = a cone seen from the front, 1 = unclipped and laid flat. The width of the writing is kept, so nothing is stretched.
export function place(a, r, open = 0) {
  const span = TAU + (FLAT - TAU) * open, k = TAU / span, s = 1 + (FIT - 1) * open;
  const psi = Math.PI / 2 + (a / TAU - .5) * span, q = (MID * k + (r - MID)) * s;
  return [C + q * Math.cos(psi), C - 6 * open + q * Math.sin(psi)];
}
const f1 = (x) => Math.round(x * 10) / 10;
export function smooth(pts) {
  if (!pts.length) return '';
  if (pts.length === 1) return `M${f1(pts[0][0])} ${f1(pts[0][1])}h.1`;
  let d = `M${f1(pts[0][0])} ${f1(pts[0][1])}`;
  for (let i = 1; i < pts.length - 1; i++) d += `Q${f1(pts[i][0])} ${f1(pts[i][1])} ${f1((pts[i][0] + pts[i + 1][0]) / 2)} ${f1((pts[i][1] + pts[i + 1][1]) / 2)}`;
  const z = pts[pts.length - 1]; return `${d}L${f1(z[0])} ${f1(z[1])}`;
}
// One path per stroke. A stroke that crosses the seam is cut there, because the cone is.
export function strokePaths(strokes, open = 0) {
  const out = [];
  for (const s of strokes) {
    if (!open) { out.push(smooth(s)); continue; }
    let run = [], last = null;
    for (const p of s) { const a = angleOf(p); if (last !== null && Math.abs(a - last) > Math.PI) { out.push(smooth(run)); run = []; } run.push(place(a, radiusOf(p), open)); last = a; }
    out.push(smooth(run));
  }
  return out;
}
// Lays a line of handwriting along the ring. `at` is the angle of its middle. Outside is down, so it reads upright at the bottom.
export function along(text, at, size = 24, r = MID) {
  return write(text, size).map((s) => s.map(([u, v]) => { const psi = at - Math.PI / 2 - u / r, q = r - size * .35 + v; return [C + q * Math.cos(psi), C + q * Math.sin(psi)]; }));
}
// Small drawings, one unit wide, for the invented people of the demo. Same place and direction as a line of handwriting.
const turnOf = (n, x) => Array.from({ length: n + 1 }, (_, i) => x((i / n) * TAU)), ring = (x, y, p, q) => turnOf(12, (t) => [x + p * Math.cos(t), y + q * Math.sin(t)]);
const DOODLES = {
  heart: [turnOf(26, (t) => [.47 * Math.sin(t) ** 3, -(13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t)) / 34])],
  paw: [ring(0, .2, .27, .22), ring(-.36, -.08, .09, .13), ring(-.13, -.32, .09, .14), ring(.13, -.32, .09, .14), ring(.36, -.08, .09, .13)],
  star: [[0, 2, 4, 1, 3, 0].map((k) => [.48 * Math.sin((k * TAU) / 5), -.48 * Math.cos((k * TAU) / 5)])],
  sun: [ring(0, 0, .22, .22), ...[0, 1, 2, 3, 4, 5, 6].map((k) => [.32, .5].map((q) => [q * Math.cos((k * TAU) / 7), q * Math.sin((k * TAU) / 7)]))],
};
export const doodle = (name, at, r, size) => DOODLES[name].map((s) => s.map(([u, v]) => { const psi = at - Math.PI / 2 - (u * size) / r, q = r + v * size; return [C + q * Math.cos(psi), C + q * Math.sin(psi)]; }));
export const strokesOf = (m) => m.s || (writable(m.t) ? along(m.t, m.a, m.z || 25, m.r) : []);

// Where is the most room? Returns the angle that should be turned to the bottom.
export function roomiest(marks) {
  const N = 120, busy = new Array(N).fill(false), hit = (a) => { for (let k = -2; k <= 2; k++) busy[(Math.floor((a / TAU) * N) + k + 2 * N) % N] = true; };
  hit(0); hit(.1); hit(TAU - .1);
  for (const m of marks) { const s = strokesOf(m); (s.length ? s.flat() : inkOf(m)).forEach((p) => hit(angleOf(p))); }
  let best = [0, N / 2];
  for (let i = 0; i < N; i++) { if (busy[i] || !busy[(i + N - 1) % N]) continue; let n = 0; while (n < N && !busy[(i + n) % N]) n++; if (n > best[0]) best = [n, i + n / 2]; }
  return { angle: ((best[1] / N) * TAU) % TAU, room: (best[0] / N) * TAU };
}
// ----- a seat for typed words: it keeps clear of everything that is really drawn there -----
const G = 160, CELL = (2 * C) / G, SMALLEST = 10, EARS = 124, wideChar = (c) => (/\p{M}/u.test(c) ? .25 : /[\u0000-\u024f\u1e00-\u1eff]/.test(c) ? .62 : 1);
// The points of a line of text in a flat frame: x along the ring, y outward. Letters our hand cannot write are set as type, so their whole band counts.
function points(text, z) {
  if (writable(text)) return write(text, z).flatMap(dense);
  const half = ([...text].reduce((a, c) => a + wideChar(c), 0) * z) / 2, out = []; for (let u = -half; u <= half; u += 3) for (let v = -.15 * z; v <= .95 * z; v += 3) out.push([u, v]); return out;
}
function dense(st) { const out = [st[0]]; for (let i = 1; i < st.length; i++) { const [x, y] = st[i - 1], [p, q] = st[i], n = Math.max(1, Math.ceil(Math.hypot(p - x, q - y) / 3)); for (let k = 1; k <= n; k++) out.push([x + ((p - x) * k) / n, y + ((q - y) * k) / n]); } return out; }
const seated = (pts, a, z, r) => pts.map(([u, v]) => { const psi = a - Math.PI / 2 - u / r, q = r - z * .35 + v; return [C + q * Math.cos(psi), C + q * Math.sin(psi), q]; });
export const inkOf = (m) => (strokesOf(m).length ? strokesOf(m).flatMap(dense) : seated(points(m.t || '', m.z || 25), m.a, m.z || 25, m.r || MID));
// How far every place is from the nearest line. The strap and the sponsor's name on the edge count as lines.
function airMap(marks) {
  const d = new Float32Array(G * G).fill(999), put = ([x, y]) => { const u = Math.floor(x / CELL), v = Math.floor(y / CELL); if (u >= 0 && v >= 0 && u < G && v < G) d[v * G + u] = 0; };
  for (const m of marks) inkOf(m).forEach(put);
  for (let q = R0; q <= R1; q += 3) for (let a = -.1; a <= .2; a += .02) put([C + q * Math.sin(a), C - q * Math.cos(a)]);
  for (let q = R1 - 19; q <= R1; q += 3) for (let a = .22; a <= 1.68; a += .02) put([C + q * Math.sin(a), C - q * Math.cos(a)]);
  const see = (i, j, w) => { if (d[j] + w < d[i]) d[i] = d[j] + w; };
  for (let v = 0; v < G; v++) for (let u = 0; u < G; u++) { const i = v * G + u; if (u) see(i, i - 1, 1); if (v) { see(i, i - G, 1); if (u) see(i, i - G - 1, 1.4); if (u < G - 1) see(i, i - G + 1, 1.4); } }
  for (let v = G - 1; v >= 0; v--) for (let u = G - 1; u >= 0; u--) { const i = v * G + u; if (u < G - 1) see(i, i + 1, 1); if (v < G - 1) { see(i, i + G, 1); if (u < G - 1) see(i, i + G + 1, 1.4); if (u) see(i, i + G - 1, 1.4); } }
  return (x, y) => d[Math.floor(y / CELL) * G + Math.floor(x / CELL)] * CELL;
}
// The largest letters that fit, and the place for them with the most air around it. free: nothing is crossed. On a full cone it gives the place that crosses the fewest lines.
export function seat(marks, text, most = 26) {
  const air = airMap(marks); let best = null;
  for (const [z, inner] of [26, 22, 18, 15, 12, SMALLEST].flatMap((z) => (z > SMALLEST ? [[z, EARS]] : [[z, EARS], [15, R0], [12, R0], [z, R0]])).filter(([x]) => x <= most)) { // the ears of a cat or a dog reach over the inside of the ring, so that part is used last
    const pts = points(text, z), near = z > 12 ? 8 : 6.5; let tops = -Infinity, low = Infinity;
    for (const [, v] of pts) { tops = Math.max(tops, v); low = Math.min(low, v); }
    for (let r = MID; r; r = r > MID ? 2 * MID - r : r === MID ? MID + 6 : 2 * MID - r + 6) { // the middle of the ring first, then a little further out and in each time
      if (Math.abs(r - MID) > 42) break; if (r - z * .35 + tops > R1 - 3 || r - z * .35 + low < inner + (inner === R0 ? 3 : 0)) continue;
      for (let k = 0; k < 120; k++) {
        const a = (k / 120) * TAU; let bad = 0, least = 60;
        for (const [x, y] of seated(pts, a, z, r)) { const w = air(x, y); if (w < near) bad++; if (w < least) least = w; if (best && !best.bad && bad) break; }
        const good = least - Math.abs(r - MID) / 6; if (!best || (bad ? best.bad > bad : best.bad > 0 || good > best.good + .5)) best = { a, z, r, bad, good };
      }
    }
    if (best && !best.bad) break;
  }
  return { a: best.a, z: best.z, r: best.r, free: !best.bad };
}
export const isFull = (marks) => !seat(marks, 'friend', SMALLEST).free;
// Drawn writing that lies on somebody else's goes to the nearest free place round the ring, and keeps its shape. null: there is none.
export function slideTo(strokes, marks) {
  const air = airMap(marks), pts = strokes.flatMap(dense), spin = ([x, y], t) => { const a = x - C, b = y - C; return [C + a * Math.cos(t) - b * Math.sin(t), C + a * Math.sin(t) + b * Math.cos(t)]; };
  for (const near of [9, 5]) for (let k = 1; k <= 60; k++) for (const side of [1, -1]) { const t = (side * k * TAU) / 120; if (pts.every((p) => air(...spin(p, t)) >= near)) return strokes.map((s) => s.map((p) => spin(p, t))); }
  return null;
}
// Two people wrote in the same place at the same moment.
export function collides(m, marks) { const air = airMap(marks); return inkOf(m).filter(([x, y]) => air(x, y) < 1).length > 1; }
// The middle of one mark, going round the ring.
export function middleOf(m) { const s = strokesOf(m).flat(); if (!s.length) return m.a ?? Math.PI; let x = 0, y = 0; for (const p of s) { const a = angleOf(p); x += Math.cos(a); y += Math.sin(a); } return (Math.atan2(y, x) + TAU) % TAU; }
export const turnFor = (angle) => 180 - (angle * 180) / Math.PI; // degrees that bring this angle to the bottom
export function unturn([x, y], turn) { const t = (-turn * Math.PI) / 180, a = x - C, b = y - C; return [C + a * Math.cos(t) - b * Math.sin(t), C + a * Math.sin(t) + b * Math.cos(t)]; }

// A stroke that leaves the plastic slides along its edge.
export function onRing(p) { const r = radiusOf(p), q = Math.min(R1 - 4, Math.max(R0 + 4, r)); return r === q || !r ? p : [C + ((p[0] - C) * q) / r, C + ((p[1] - C) * q) / r]; }

// ---------- thinning ----------
export function thin(pts, tol) {
  if (pts.length < 3) return pts.slice();
  const [ax, ay] = pts[0], [bx, by] = pts[pts.length - 1], L = Math.hypot(bx - ax, by - ay); let far = 0, at = 0;
  for (let i = 1; i < pts.length - 1; i++) { const [x, y] = pts[i], d = L ? Math.abs((bx - ax) * (ay - y) - (ax - x) * (by - ay)) / L : Math.hypot(x - ax, y - ay); if (d > far) { far = d; at = i; } }
  return far <= tol ? [pts[0], pts[pts.length - 1]] : [...thin(pts.slice(0, at + 1), tol).slice(0, -1), ...thin(pts.slice(at), tol)];
}

// ---------- the link ----------
// Letters and digits only, so no chat app breaks it. Two characters per point: how far it moved, up to 30 either way.
const AB = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz', IX = Object.fromEntries([...AB].map((c, i) => [c, i]));
const LIFT = AB[61], enc = (n, w) => { let s = ''; for (let i = 0; i < w; i++) { s = AB[n % 62] + s; n = Math.floor(n / 62); } return s; };
const dec = (s) => [...s].reduce((a, c) => a * 62 + IX[c], 0);
export const newId = () => Array.from({ length: 5 }, () => AB[Math.floor(Math.random() * 62)]).join('');
const packPoint = (v) => clamp(Math.round((v / 400) * 3843), 0, 3843), openPoint = (n) => (n / 3843) * 400;
function packStrokes(strokes, tol) {
  return strokes.map((s) => {
    const q = thin(s, tol), a = [packPoint(q[0][0]), packPoint(q[0][1])]; let out = enc(a[0], 2) + enc(a[1], 2), [x, y] = a.map(openPoint);
    for (const [px, py] of q.slice(1)) { const n = Math.max(1, Math.ceil(Math.max(Math.abs(px - x), Math.abs(py - y)) / 30)), sx = x, sy = y;
      for (let k = 1; k <= n; k++) { const dx = clamp(Math.round(sx + ((px - sx) * k) / n - x), -30, 30), dy = clamp(Math.round(sy + ((py - sy) * k) / n - y), -30, 30); out += AB[dx + 30] + AB[dy + 30]; x += dx; y += dy; } }
    return out;
  }).join(LIFT);
}
function packOne(m) {
  if (m.t !== undefined) return `${m.ink ? 3 : 2}${m.id}${enc(Math.round((m.a / TAU) * 3843), 2)}${enc(clamp(Math.round(m.z || 25), 8, 40), 1)}${enc(clamp(Math.round(((m.r || MID) - R0) / 2), 0, 48), 1)}${[...m.t].slice(0, 14).map((c) => enc(c.codePointAt(0) % 238328, 3)).join('')}`;
  let body = ''; for (const tol of [.9, 1.3, 1.8, 2.5, 3.5, 5, 7]) { body = packStrokes(m.s, tol); if (body.length <= 200) break; }
  return `${m.ink ? 1 : 0}${m.id}${body}`;
}
// Your own marks go first, then the newest others, until the link is as long as a chat message should be.
export function pack(marks, mine = []) {
  const own = (m) => mine.includes(m.id), order = [...marks.filter(own).reverse(), ...marks.filter((m) => !own(m)).reverse()]; let out = '1';
  for (const m of order) { const one = packOne(m); if (one.length < 3843 && (out === '1' || out.length + one.length + 2 <= LINK_ROOM)) out += enc(one.length, 2) + one; }
  return out;
}
// Reads anything without failing. A link can add drawings to this one picture and nothing else: no amount, no stamp, no news.
export function unpack(str) {
  const out = []; if (typeof str !== 'string' || str[0] !== '1' || str.length > 4000 || /[^0-9A-Za-z]/.test(str)) return out;
  for (let i = 1; i + 2 <= str.length && out.length < MAX_MARKS;) {
    const n = dec(str.slice(i, i + 2)), one = str.slice(i + 2, i + 2 + n); i += 2 + n; if (n < 9 || one.length !== n) break;
    const kind = Number(one[0]), id = one.slice(1, 6), body = one.slice(6); if (!(kind >= 0 && kind <= 3)) continue;
    if (kind > 1) { const a = (dec(body.slice(0, 2)) / 3843) * TAU, z = clamp(dec(body.slice(2, 3)), 8, 40), r = R0 + 2 * clamp(dec(body.slice(3, 4)), 0, 48), t = (body.slice(4).match(/.../g) || []).map((c) => { const p = dec(c); return p >= 32 && p <= 0x10ffff && !(p >= 0xd800 && p <= 0xdfff) ? String.fromCodePoint(p) : ''; }).join('').slice(0, 28);
      if (t.trim()) out.push({ id, a, z, r, t, ink: kind === 3 }); continue; }
    const s = [];
    for (let j = 0; j + 4 <= body.length && s.length < 60;) {
      let x = openPoint(dec(body.slice(j, j + 2))), y = openPoint(dec(body.slice(j + 2, j + 4))); j += 4; const st = [[x, y]];
      while (j < body.length && body[j] !== LIFT) { if (j + 1 >= body.length || IX[body[j + 1]] > 60) { j = body.length; break; } x += IX[body[j]] - 30; y += IX[body[j + 1]] - 30; st.push([x, y]); j += 2; }
      j++; const ok = st.filter((p) => onCone(p, 6)); if (ok.length === st.length) s.push(st);
    }
    if (s.length) out.push({ id, s, ink: kind === 1 });
  }
  return out;
}
// Same result in any order. Ink never goes back to pencil.
export function merge(a, b) {
  const by = new Map(a.map((m) => [m.id, m])); let added = 0;
  for (const m of b) { const o = by.get(m.id); if (o) { if (m.ink && !o.ink && !o.mine) by.set(m.id, { ...o, ink: true }); } else if (by.size < 24) { by.set(m.id, m); added++; } }
  return { marks: [...by.values()], added };
}

// ---------- what the hand guard reads ----------
// points: strokes of [x, y, ms]. Same order and same edge cases as hand_features() in the notebook.
export function calendarFile(title, date, url, note) {
  const d = (x) => `${x.getFullYear()}${String(x.getMonth() + 1).padStart(2, '0')}${String(x.getDate()).padStart(2, '0')}`, next = new Date(date); next.setDate(next.getDate() + 1);
  const t = (s) => String(s).replace(/[\\;,]/g, (c) => `\\${c}`).replace(/\r?\n/g, '\\n');
  return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Cukup//EN', 'BEGIN:VEVENT', `UID:${newId()}${date.getTime()}@cukup`, `DTSTAMP:${new Date().toISOString().replace(/[-:]|\.\d{3}/g, '')}`,
    `DTSTART;VALUE=DATE:${d(date)}`, `DTEND;VALUE=DATE:${d(next)}`, `SUMMARY:${t(title)}`, `DESCRIPTION:${t(note)}\\n${t(url)}`, `URL:${url}`, 'END:VEVENT', 'END:VCALENDAR'].join('\r\n');
}

// Typed words only. A drawing cannot be read here, so visitors can hide one and the rescuer can remove it.
const ANYWHERE = ['fuck', 'pukimak', 'motherf', 'asshole', 'lanjiao', 'lanciau', 'cibai', 'chibai', 'cheebye', '\u50bb\u903c', '\u64cd\u4f60', '\u5988\u7684', '\u53bb\u6b7b', '\u738b\u516b', '\u5e9f\u7269'];
const WHOLE = ['shit', 'bitch', 'cunt', 'dick', 'slut', 'whore', 'bastard', 'faggot', 'fag', 'retard', 'babi', 'bodoh', 'bodo', 'sial', 'puki', 'kimak', 'lancau', 'celaka', 'haram', 'jadah', 'bangsat', 'mampus', 'mati', 'pondan', 'bapok', 'sundal', 'jalang', 'butoh', 'burit', 'pundai', 'thevidiya', 'nigger', 'keling'];
export function rude(text) {
  const t = String(text).normalize('NFKC').toLowerCase().replace(/[013457@$]|!(?=\p{L})/gu, (c) => ({ 0: 'o', 1: 'i', 3: 'e', 4: 'a', 5: 's', 7: 't', '@': 'a', $: 's', '!': 'i' })[c]);
  const one = t.replace(/[^\p{L}]/gu, ''); return ANYWHERE.some((w) => one.includes(w)) || /(^|[^\p{L}])kill (it|her|him)([^\p{L}]|$)/u.test(t) || [one, ...t.split(/[^\p{L}]+/u)].some((w) => WHOLE.includes(w));
}
const PAY_ME = [/(?:^|[^\w ] ?|\b(?!(?:the|a|at|my) )\w+ )bank[ -]?in\b/, /\b(?:pm|dm|inbox|whats ?app|wasap|telegram|msg|mesej|hubungi)(?: \w+){0,2} (?:me|saya|aku|kami)\b/, // "call me" alone is harmless: a number is never let through
  /\b(?:pay|transfer|bayar) (?:me|saya|aku|kami)\b/, /\b(?:pay|transfer|send|bayar|hantar)(?: (?:it|the|your|any|money|cash|gift|gifts|donation|donations|rm ?0*|duit|wang|directly|direct|terus|straight|to|kepada|ke)){1,6} (?:me|saya|aku|kami|us)\b/];
// A phone, an account number, a link or "bank in to me" beside a sad story is how rescue scams work. Gifts go to the clinic, so none of them is needed here.
export function contact(text) {
  const t = String(text).normalize('NFKC').toLowerCase().replace(/\p{Nd}/gu, '0');
  return PAY_ME.some((x) => x.test(t)) || /0{6,}|(?:0[ .()+-]*){9,}|https?:|www\.|\b(?:wa|t|fb|m)\.me\b|\p{L}\.(?:com|net|org|ly|link)\b|@[\p{L}0_.]{3,}/u.test(t);
}
const WALLET = /maybank|duitnow|grabpay|touch ?n ?go|paypal|\b(?:tng|cimb|rhb|bsn|ambank)\b/;
const ELSEWHERE = /\b(?:pm|dm|fb|ig|whats ?app|wasap|telegram|facebook|instagram)\b/;
export const unkind = (t) => rude(t) || contact(t) || WALLET.test(String(t).toLowerCase()) || ELSEWHERE.test(String(t).toLowerCase()); // for the few letters on a cone, or a name
// Words that may be harmless in a longer story, so a person reads it first: another place to pay, or to talk.
export const elsewhere = (t) => [WALLET, ELSEWHERE, /\b(?:transfer|akaun|bank account|account number)\b/].some((x) => x.test(String(t).toLowerCase().replace(/\d ?pm\b/g, '')));
