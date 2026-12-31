// The cone on the page: draws it, listens to the finger, writes strokes out, opens it flat, and makes a picture of it.
import { C, R0, R1, place, radiusOf, strokePaths, strokesOf, smooth, roomiest, turnFor, unturn, along, thin, middleOf, onRing, seat } from './cone.js';
import { head, groundOf, drawingOf } from './pet.js';
import { inkOf } from './store.js';
const TAU = Math.PI * 2, SECTORS = 60, INK = '#3A0C1E', PENCIL = '#81757A';
const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const ns = (n, a = {}) => { const e = document.createElementNS('http://www.w3.org/2000/svg', n); for (const [k, v] of Object.entries(a)) e.setAttribute(k, v); return e; };
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

// Light comes from the upper left and stays there while the cone turns.
function shade(psi) { const l = .5 + .5 * Math.cos(psi + 2.3), m = .5 + .5 * Math.cos(2 * psi + .6), k = .62 * l + .38 * m; const mix = (a, b) => Math.round(a + (b - a) * k); return `rgb(${mix(229, 255)} ${mix(219, 254)} ${mix(216, 253)})`; }
function body(open) {
  let s = ''; const at = (a, r) => place(a, r, open).map((v) => v.toFixed(1)).join(' ');
  for (let i = 0; i < SECTORS; i++) { const a = (i / SECTORS) * TAU, b = ((i + 1) / SECTORS) * TAU - 1e-6, [x, y] = place((a + b) / 2, 140, open), c = shade(Math.atan2(y - C, x - C)); s += `<path d="M${at(a, R0)}L${at(a, R1)}L${at(b, R1)}L${at(b, R0)}Z" fill="${c}" stroke="${c}"/>`; }
  return s;
}
function outline(open, more = 0) { // more: the finger may start a little beside the plastic
  const run = (r, rev) => { const p = []; for (let i = 0; i <= 90; i++) p.push(place(((rev ? 90 - i : i) / 90) * (TAU - 1e-6), r, open).map((v) => v.toFixed(1)).join(' ')); return p.join('L'); };
  return open ? `M${run(R1)}L${run(R0, true)}Z` : `M${run(R1 + more)}ZM${run(R0 - more)}Z`;
}
function seam(open) { // the overlap, with three snaps on each edge
  const l = (a) => `M${place(a, R0, open).map((v) => v.toFixed(1)).join(' ')}L${place(a, R1, open).map((v) => v.toFixed(1)).join(' ')}`, dots = (a) => [112, 142, 172].map((r) => { const [x, y] = place(a, r, open); return `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="3.4" fill="#fff" stroke="${INK}" stroke-width="1.4"/>`; }).join('');
  return `<path d="${l(.17)}" stroke="${INK}" stroke-width="1.1" opacity=".45" fill="none"/>${dots(.085)}${open ? dots(TAU - .085) : `<path d="${l(1e-6)}" stroke="${INK}" stroke-width="1.6" fill="none"/>`}`;
}
function maker(name, open) { // the name printed on the rim, as real cones have
  if (!name) return ''; const p = []; for (let i = 0; i <= 24; i++) p.push(place(.26 + (i / 24) * 1.35, R1 - 13, open).map((v) => v.toFixed(1)).join(' '));
  return `<path id="rim" d="M${p.join('L')}" fill="none"/><text class="rim"><textPath href="#rim">${esc(name)}</textPath></text>`;
}
// Letters our hand cannot write (Tamil, Chinese, accents) are set as type along the ring, on a guide as long as the word.
let pen2d = null; const wide = (t, size) => { pen2d ||= document.createElement('canvas').getContext('2d'); pen2d.font = `700 ${size}px Archivo, sans-serif`; return pen2d.measureText(t).width; };
export const fitType = (t, room) => Math.max(12, Math.min(26, (room * 128 * .84) / Math.max(1, wide(t, 1))));
function typeHtml(m, open) {
  const z = m.z || 25, r = m.r || 142, half = Math.min(2.9, (wide(m.t, z) * .56 + 8) / (r - 14)), p = []; for (let i = 0; i <= 30; i++) p.push(place(((m.a + half - (i / 30) * 2 * half) % TAU + TAU) % TAU, r + z * .3, open).map((v) => v.toFixed(1)).join(' '));
  return `<path class="guide" id="t${m.id}" d="M${p.join('L')}" stroke="none"/><text fill="currentColor" stroke="none" font-size="${z}" font-weight="700" text-anchor="middle"><textPath href="#t${m.id}" startOffset="50%">${esc(m.t)}</textPath></text>`;
}
const strokesHtml = (m, open) => (strokesOf(m).length ? strokePaths(strokesOf(m), open).map((d) => `<path d="${d}" pathLength="1"/>`).join('')
  : typeHtml(m, open));
const markHtml = (m, open) => `<g class="mark${m.ink ? ' inked' : ''}" data-m="${esc(m.id)}" color="${m.ink ? inkOf(m) : PENCIL}">${strokesHtml(m, open)}</g>`;

// One mark on its own, turned upright, for the list where it can be hidden.
export function thumb(m) {
  if (!strokesOf(m).length) return `<span class="thumb">${esc(m.t)}</span>`;
  const t = turnFor(middleOf(m)), up = strokesOf(m).map((s) => s.map((p) => unturn(p, -t))), xs = up.flat().map((p) => p[0]), ys = up.flat().map((p) => p[1]), x = Math.min(...xs) - 6, y = Math.min(...ys) - 6;
  return `<svg class="thumb" viewBox="${[x, y, Math.max(...xs) + 6 - x, Math.max(...ys) + 6 - y].map((v) => v.toFixed(1)).join(' ')}" role="img" aria-label="A drawing" fill="none" stroke="${inkOf(m)}" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round">${up.map((s) => `<path d="${smooth(s)}"/>`).join('')}</svg>`;
}
// state: { pet, marks, sponsor, open, turn }. Used for the page, the small copies and the saved picture.
export function coneSvg({ pet, marks, sponsor = '', open = 0, turn = 0, ink = true, label = '', mood }) {
  return `<svg class="cone" viewBox="0 0 400 400" role="img" aria-label="${esc(label || `${drawingOf(pet)}, ${open ? 'next to the open cone' : 'wearing a cone'}`)}">
    <defs><radialGradient id="deep"><stop offset=".47" stop-color="${INK}" stop-opacity=".34"/><stop offset=".62" stop-color="${INK}" stop-opacity=".07"/><stop offset="1" stop-color="${INK}" stop-opacity="0"/></radialGradient></defs>
    <g class="shade" stroke-width=".9">${body(open)}</g><circle class="deep" cx="200" cy="200" r="190" fill="url(#deep)" opacity="${1 - open}"/>
    <g class="turn" transform="rotate(${turn} 200 200)"><g class="fix">${seam(open)}${maker(sponsor, open)}</g><g class="marks" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round">${ink ? marks.map((m) => markHtml(m, open)).join('') : ''}</g></g>
    <path class="edge" d="${outline(open)}" fill="none" stroke="${INK}" stroke-width="2"/>
    <path class="hit" d="${outline(0, 12)}" fill="transparent" fill-rule="evenodd"/>
    <g class="head" transform="translate(200 ${open ? 192 : 204}) scale(${open ? 2.05 : 2.02}) translate(-60 -60)">${head(pet, mood ?? (open ? 'happy' : pet.cross ? 'cross' : ''))}</g></svg>`;
}

export function mountCone(box, { pet, marks, sponsor, open = false, write = false, label, onStart, onDone, onNothing, hint = '', angle = null, mood, patience = 1100 }) {
  let turn = open ? 0 : turnFor(angle ?? roomiest(marks).angle), list = marks.slice();
  box.innerHTML = coneSvg({ pet, marks, sponsor, open: open ? 1 : 0, turn, label, mood });
  const svg = box.firstElementChild, $ = (q) => svg.querySelector(q), layer = $('.marks');
  const api = { svg, scrolling: () => !!pan, turn: () => turn, strokes: () => live.map((s) => s.map(([x, y]) => [x, y])), raw: () => raw, clear, undo, replay, ink, unclip, show, swap, ask, add: addMark, hide, shift, turnTo, shake, has: (id) => list.some((m) => m.id === id), busy: () => !!cur || waiting, destroy: () => clearTimeout(idle) };
  let waiting = false; // strokes that the page has not been told about yet
  let live = [], raw = [], cur = null, path = null, idle = null, shownAt = performance.now(), pen = null;
  // Dotted letters in the empty place, which is at the bottom. Not when they would touch what others wrote.
  function invite(words, z = Math.min(22, (roomiest(list).room * 142 * .9) / ([...words].length * .8)), r = 142) { $('.hint')?.remove(); if (!write || z < 12) return; const g = ns('g', { class: 'hint', fill: 'none', stroke: PENCIL, 'stroke-width': 1.8, 'stroke-linecap': 'round', 'stroke-dasharray': '1 5', opacity: '.75' }); g.innerHTML = along(words, Math.PI, z, r).map((s) => `<path d="${smooth(s)}"/>`).join(''); svg.insertBefore(g, $('.edge')); }
  if (hint) invite(hint);
  // Turns the cone to a free place for these words, then writes them there in dots.
  function ask(words) { const at = seat(list, words, 22); if (!at.free) return turnTo(roomiest(list).angle); turnTo(at.a); setTimeout(() => { if (!api.busy() && !live.length) invite(words, at.z, at.r); }, 1050); }

  // ----- the finger -----
  const at = (e) => { const r = svg.getBoundingClientRect(); return [((e.clientX - r.left) / r.width) * 400, ((e.clientY - r.top) / r.height) * 400]; };
  // The animal watches the finger.
  let rest = null; const eyes = $('.eyes');
  function look(p) { if (!eyes) return; const x = p[0] - C, y = p[1] - C, d = Math.hypot(x, y) || 1, k = Math.min(1, d / 90) * 2.6; eyes.style.transform = `translate(${(x / d) * k}px, ${(y / d) * k}px)`; clearTimeout(rest); rest = setTimeout(() => { eyes.style.transform = ''; }, 1600); }
  // A quick, straight swipe up or down that leaves the ring is somebody scrolling, not writing. The page then follows the finger.
  let pan = null, tip = null, way = []; // way: where the finger really went, before it is kept on the ring
  const swipe = (e) => { if (e.pointerType !== 'touch' || live.length || !way.length) return false; const a = way[0], [x, y] = at(e), dx = x - a[0], dy = y - a[1], d = Math.hypot(dx, dy), out = radiusOf([x, y]); return d > 34 && Math.abs(dy) > 2.2 * Math.abs(dx) && e.timeStamp - a[2] < 420 && (out < R0 - 4 || out > R1 + 4) && way.every((p) => Math.abs((p[0] - a[0]) * dy - (p[1] - a[1]) * dx) / d < 14); };
  function scroll(e) { cur = null; nothing(); pan = { y: e.clientY, t: e.timeStamp, v: 0 }; scrollBy(0, start - e.clientY); }
  function nothing() { clear(); if (tip) { svg.insertBefore(tip, $('.edge')); tip = null; } onNothing?.(); } // the cone is as it was before the finger came
  let start = 0;
  function down(e) {
    if (cur || (e.pointerType === 'mouse' && e.button !== 0) || live.length >= 40) return;
    e.preventDefault(); clearTimeout(idle); pen = e.pointerId; try { svg.setPointerCapture(pen); } catch { /* a scripted event has no pointer to capture */ }
    start = e.clientY; pan = null; if (!live.length) { tip = $('.hint') || tip; tip?.remove(); onStart?.(); }
    cur = []; way = []; raw.push([]); path = ns('path', { d: '' }); let g = $('.live'); if (!g) { g = ns('g', { class: 'mark live', color: PENCIL }); layer.append(g); } g.append(path); add(e);
  }
  function add(e) { for (const x of e.getCoalescedEvents?.().length ? e.getCoalescedEvents() : [e]) { const p = onRing(at(x)); way.push([...at(x), x.timeStamp]); if (raw[raw.length - 1].length < 3000) raw[raw.length - 1].push([...p, x.timeStamp]); const z = cur[cur.length - 1], q = unturn(p, turn); if (!z || Math.hypot(q[0] - z[0], q[1] - z[1]) > 1.4) cur.push(q); } path.setAttribute('d', smooth(cur)); }
  function move(e) {
    if (pan && e.pointerId === pen) { const by = pan.y - e.clientY; pan = { y: e.clientY, t: e.timeStamp, v: by / Math.max(8, e.timeStamp - pan.t) }; scrollBy(0, by); return; }
    look(at(e)); if (cur && e.pointerId === pen) { e.preventDefault(); add(e); if (swipe(e)) scroll(e); }
  }
  function up(e) {
    if (pan) { const far = pan.v * 280; pan = null; if (Math.abs(far) > 30 && !calm()) scrollBy({ top: far, behavior: 'smooth' }); return; }
    if (!cur || e.pointerId !== pen) return; if (!live.length && cur.every((p) => Math.hypot(p[0] - cur[0][0], p[1] - cur[0][1]) < 5)) { cur = null; nothing(); again(e); return; } // a single tap is not writing
    live.push(cur.length > 2 ? thin(cur, .5) : cur); cur = null; waiting = true; idle = setTimeout(done, patience); }
  function done() { waiting = false; tip = null; onDone?.(); }
  // Tap any writing to see it written again.
  function again(e) { let best = null, size = 1e9; for (const g of layer.querySelectorAll('[data-m]')) { const b = g.getBoundingClientRect(), a = b.width * b.height; if (e.clientX > b.left - 8 && e.clientX < b.right + 8 && e.clientY > b.top - 8 && e.clientY < b.bottom + 8 && a < size) { best = g; size = a; } } if (best) replay(best.dataset.m); }
  if (!write) svg.addEventListener('click', again);
  if (!open) svg.addEventListener('pointermove', (e) => { if (!write) look(at(e)); });
  if (write) {
    svg.classList.add('writable'); $('.hit').addEventListener('pointerdown', down); svg.addEventListener('pointermove', move); svg.addEventListener('pointerup', up); svg.addEventListener('pointercancel', up);
    $('.hit').addEventListener('touchstart', (e) => { if (e.touches.length === 1) e.preventDefault(); }, { passive: false }); // the ring takes the finger; the face and the page still scroll
  }
  function clear() { clearTimeout(idle); waiting = false; live = []; raw = []; $('.live')?.remove(); }
  function undo() { clearTimeout(idle); live.pop(); raw.pop(); $('.live')?.lastElementChild?.remove(); waiting = live.length > 0; if (waiting) idle = setTimeout(done, patience); else $('.live')?.remove(); return live.length; }

  // ----- showing -----
  function show(m) { if (m.mine) $('.live')?.remove(); swap(m); } // your own live strokes give way only to your own mark
  function swap(m) { if (!m) return; const o = layer.querySelector(`[data-m="${m.id}"]`), t = ns('g'); t.innerHTML = markHtml(m, 0); if (o) o.replaceWith(t.firstChild); else layer.append(t.firstChild); list = [...list.filter((x) => x.id !== m.id), m]; }
  function addMark(m) { if (!m || layer.querySelector(`[data-m="${m.id}"]`)) return; const t = ns('g'); t.innerHTML = markHtml(m, open ? 1 : 0); layer.append(t.firstChild); list = [...list, m]; $('.hint')?.remove(); } // a friend's, while your own stroke stays
  function hide(m) { if (m) { layer.querySelector(`[data-m="${m.id}"]`)?.remove(); list = list.filter((x) => x.id !== m.id); } }
  // Your writing goes to another place on the ring: the strokes under your finger, or the mark that is already kept.
  function shift(m) { const g = $('.live'); if (!g || !m.s) { swap(m); return; } live = m.s.map((s) => s.map(([x, y]) => [x, y])); g.innerHTML = live.map((s) => `<path d="${smooth(s)}"/>`).join(''); list = list.filter((x) => x.id !== m.id); }
  // Writes a mark out stroke by stroke, in the order it was made. Resolves when the pen lifts.
  function replay(id, { color, keepUnder = false, wait = 0, speed = 1 } = {}) {
    const g = layer.querySelector(`[data-m="${id}"]`), ps = g ? [...g.querySelectorAll('path[pathLength]')] : []; if (!ps.length || calm()) { if (g && color) g.setAttribute('color', color); return Promise.resolve(); }
    let top = g; if (keepUnder) { top = g.cloneNode(true); top.setAttribute('color', color); g.after(top); }
    const qs = [...top.querySelectorAll('path[pathLength]')], len = ps.map((p) => p.getTotalLength()), all = len.reduce((a, b) => a + b, 0), total = Math.min(1700, 420 + all * 1.5) / speed; let t = wait;
    const runs = qs.map((p, i) => { const d = Math.max(50, (len[i] / all) * total), a = p.animate([{ strokeDasharray: '1 1', strokeDashoffset: 1, opacity: 0 }, { strokeDasharray: '1 1', strokeDashoffset: .98, opacity: 1, offset: .02 }, { strokeDasharray: '1 1', strokeDashoffset: 0, opacity: 1 }], { duration: d, delay: t, fill: 'both', easing: 'ease-in-out' }); t += d + 30; return a.finished; });
    return Promise.all(runs).catch(() => {}).then(() => { if (keepUnder && top.isConnected) { g.remove(); } });
  }
  function ink(m) { return replay(m.id, { color: inkOf(m), keepUnder: true }).then(() => { show(m); shake(); }); }
  function shake() { if (!calm()) svg.animate([0, -5, 5, -4, 3, -1.5, 0].map((d) => ({ transform: `rotate(${d}deg)` })), { duration: 620, easing: 'ease-in-out' }); }
  function turnTo(a) { const from = turn, by = (((turnFor(a) - turn) % 360) + 540) % 360 - 180, t0 = performance.now(), T = calm() ? 1 : 1000; const step = (now) => { const k = Math.min(1, (now - t0) / T), e = 1 - (1 - k) ** 3; if (cur) return; turn = from + by * e; $('.turn').setAttribute('transform', `rotate(${turn} 200 200)`); if (k < 1 && svg.isConnected) requestAnimationFrame(step); }; requestAnimationFrame(step); }
  // Turns the seam to the top, unclips it there and lays the cone flat. Only then: the sheet opens at the top, so writing that is still turning would slide off it.
  function unclip() {
    let glad = false;
    const from = ((turn + 540) % 360) - 180, spin = Math.abs(from) < 1 ? 0 : 300 + 3 * Math.abs(from), T = calm() ? 1 : spin + 1900, t0 = performance.now(), soft = (k) => (k < .5 ? 4 * k ** 3 : 1 - (-2 * k + 2) ** 3 / 2); $('.hint')?.remove();
    const frame = (k) => { const e = k === 1 ? 1 : soft(Math.max(0, (k * T - spin) / (T - spin))); turn = k === 1 || !spin ? 0 : from * (1 - soft(Math.min(1, (k * T) / spin))); $('.turn').setAttribute('transform', `rotate(${turn} 200 200)`);
      if (e > 0) { $('.shade').innerHTML = body(e); $('.deep').setAttribute('opacity', 1 - Math.min(1, e * 2)); $('.fix').innerHTML = seam(e) + maker(sponsor, e); layer.innerHTML = list.map((m) => markHtml(m, e)).join(''); $('.edge').setAttribute('d', outline(e)); $('.head').setAttribute('transform', `translate(200 ${204 - 12 * e}) scale(${2.02 + .03 * e}) translate(-60 -60)`); }
      if (e > .45 && !glad) { glad = true; $('.head').innerHTML = head(pet, 'happy'); } };
    return new Promise((done) => { const step = (now) => { const k = Math.min(1, (now - t0) / T); frame(k); if (k < 1 && svg.isConnected) requestAnimationFrame(step); else { svg.classList.remove('writable'); done(); } }; requestAnimationFrame(step); });
  }
  api.shownAt = () => shownAt; api.restart = () => { shownAt = performance.now(); };
  return api;
}

// A square picture of the cone with its writing, made in the browser. The caption is drawn with the same hand, so no font is needed.
export async function picture({ pet, marks, sponsor, open, caption, mine = null, site = '' }) {
  const { write } = await import('./hand.js'), turn = open ? 0 : turnFor(mine ? middleOf(mine) : roomiest(marks).angle), inner = coneSvg({ pet, marks, sponsor, open: open ? 1 : 0, turn }).replace(/^<svg[^>]*>/, '').replace(/<\/svg>$/, '');
  const words = (t, y, size) => write(t, size).map((s) => `<path transform="translate(240 ${y})" d="${smooth(s)}"/>`).join('');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="1080" height="1080" viewBox="0 0 480 480"><style>.rim{font:700 11px Helvetica,Arial,sans-serif;fill:${INK};opacity:.6}.mark path{stroke-width:3.6}</style><rect width="480" height="480" fill="${groundOf(pet)}"/><g transform="translate(48 8) scale(.96)">${inner}</g><g fill="none" stroke="#6B1436" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round">${words(caption, 434, 17)}</g><text x="240" y="468" text-anchor="middle" font-family="Helvetica, Arial, sans-serif" font-size="12.5" font-weight="700" fill="${INK}">Cukup${site ? `, write on the cone at ${esc(site)}` : ''}</text></svg>`;
  const img = new Image(); img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`; await img.decode();
  const cv = document.createElement('canvas'); cv.width = cv.height = 1080; cv.getContext('2d').drawImage(img, 0, 0, 1080, 1080);
  return new Promise((done) => cv.toBlob(done, 'image/png'));
}
