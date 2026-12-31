// Films the real app into a 1920 x 1080 video. Nothing is mocked: a scripted finger uses the same page a visitor gets.
// Run: node entry/video/record.mjs out.mp4 [only-this-scene]
import { readFile, mkdir, rm, writeFile } from 'node:fs/promises';
import { existsSync, readFileSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch } from '../../tests/browser.mjs';
import { serve } from '../../tests/serve.mjs';
import { along, C } from '../../app/js/cone.js';
import { scenes } from './scenes.mjs';
import { wavFor, seconds } from './voice.mjs';
const here = dirname(fileURLToPath(import.meta.url)), app = join(here, '../../app'), out = resolve(process.argv[2] || 'demo.mp4'), only = process.argv[3], tmp = `${out}.frames`;
const srv = await serve(0, { '/stage.html': join(here, 'stage.html') }), A = srv.url, B = A.replace('127.0.0.1', 'localhost'), D = A.replace('127.0.0.1', 'third.localhost'); // three addresses, so every friend's phone has its own saved data
await rm(tmp, { recursive: true, force: true }); await mkdir(tmp, { recursive: true });
const br = await launch(), ctx = await br.newContext({ viewport: { width: 1920, height: 1080 }, hasTouch: true });
await ctx.addInitScript(() => { // a fingertip that follows the pointer inside each phone
  if (top === self) return; Object.defineProperty(navigator, 'share', { value: undefined }); // the phone's own share menu cannot be filmed
  const real = matchMedia.bind(window); window.matchMedia = (q) => (/pointer: coarse/.test(q) ? { matches: innerWidth < 700, addEventListener() {} } : real(q));
  addEventListener('DOMContentLoaded', () => { const d = document.createElement('div'); d.style.cssText = 'position:fixed;left:0;top:0;width:34px;height:34px;margin:-17px 0 0 -17px;border-radius:50%;background:rgb(58 12 30/.22);border:2px solid rgb(255 255 255/.9);box-shadow:0 0 0 1px rgb(58 12 30/.35);z-index:2147483647;pointer-events:none;opacity:0;transition:opacity .25s,scale .12s';
    const put = () => { const m = [...document.querySelectorAll('dialog[open]')].pop() || document.body; if (m && d.parentNode !== m) m.append(d); }; let t;
    addEventListener('pointermove', (e) => { put(); d.style.translate = `${e.clientX}px ${e.clientY}px`; d.style.opacity = 1; clearTimeout(t); t = setTimeout(() => { d.style.opacity = 0; }, 900); }, true);
    addEventListener('pointerdown', () => { d.style.scale = '.8'; }, true); addEventListener('pointerup', () => { d.style.scale = '1'; }, true); });
});
const p = await ctx.newPage(); p.setDefaultTimeout(8000); p.on('pageerror', (e) => console.log('page error:', e.message)); await p.goto(`${A}/stage.html`); await p.evaluate(() => document.fonts.load('800 74px Archivo'));
const frames = [], cdp = await ctx.newCDPSession(p); let rolling = false, n = 0; const jobs = [];
cdp.on('Page.screencastFrame', ({ data, metadata, sessionId }) => { cdp.send('Page.screencastFrameAck', { sessionId }).catch(() => {}); if (!rolling) return; const name = `${String(n++).padStart(5, '0')}.jpg`; frames.push([name, metadata.timestamp]); jobs.push(writeFile(`${tmp}/${name}`, Buffer.from(data, 'base64'))); });
const sleep = (ms) => p.waitForTimeout(ms); let at = [1840, 1020]; const cues = [], sounds = [], starts = {}, ends = {}; let t0 = 0;
const film = {
  p, A, B, D, sleep, frame: (k) => p.frame({ name: k }), metrics: JSON.parse(readFileSync(join(app, 'models/metrics.json'))),
  // One line. The words on screen may be shorter than what the narrator says. A line waits for the one before it.
  async say(text, note = '', voice = text) { await film.read(); const c = cues[cues.length - 1]; if (c && !c.end) c.end = Date.now() / 1000 - t0; await p.evaluate(([a, b]) => window.say(a, b), [text, note]); cues.push({ text, note, voice, start: Date.now() / 1000 - t0 }); const words = (x) => x.split(/\s+/).filter(Boolean).length, wav = seconds(wavFor(voice)); film.until = Date.now() + Math.max((wav || words(voice) * .36 + .3) * 1000 + 240, 600 + (words(text) + words(note)) * 215); },
  async hush() { await film.read(); const c = cues[cues.length - 1]; if (c && !c.end) c.end = Date.now() / 1000 - t0; await p.evaluate(() => window.say('')); },
  async read(more = 0) { const left = film.until + more - Date.now(); if (left > 0) await sleep(left); },
  now: () => Date.now() / 1000 - t0,
  fx: (type, more = {}) => sounds.push({ type, t: Date.now() / 1000 - t0, ...more }),
  // Fills the picture with exactly one part of the page: from the top of the first element to the end of the last. pad is the white edge around it, in film pixels.
  async near(k, sel, { to = sel, pad = 34, max = 2.6, wait = 350, top = 74, bottom = 74, glide = false, skip = 0, dark = true } = {}) {
    if (!glide) await film.out(); const f = film.frame(k), rect = () => f.evaluate(([a, b, from]) => { const [x, y] = [a, b].map((q) => { const e = document.querySelector(q); if (!e) throw new Error(`nothing here: ${q}`); return e.getBoundingClientRect(); }); return { x: Math.min(x.left, y.left), y: x.top + from * x.height, r: Math.max(x.right, y.right), b: y.bottom, W: innerWidth, H: innerHeight, S: scrollY, M: document.documentElement.scrollHeight - innerHeight }; }, [sel, to, skip]);
    let q = await rect(); const room = q.H - top - bottom, y = Math.min(q.M, Math.max(0, q.S + q.y - top - Math.max(0, (room - (q.b - q.y)) / 2))); if (Math.abs(y - q.S) > 2) { if (glide) film.scroll(k, y, 600); else await f.evaluate((to) => scrollTo({ top: to, behavior: 'instant' }), y); q = glide ? { ...q, y: q.y - (y - q.S), b: q.b - (y - q.S) } : await rect(); }
    const x0 = Math.max(0, q.x), x1 = Math.min(q.W, q.r), y0 = Math.max(0, q.y), y1 = Math.min(q.H, q.b); await p.evaluate(([a, r, m, d]) => window.frameTo(a, r, m, d), [k, { x: x0, y: y0, w: x1 - x0, h: y1 - y0 }, max, pad]); if (!glide) { await sleep(60); await p.evaluate(() => window.dark(false)); } await sleep(wait);
  },
  // A close-up that fills the picture: w parts of the cone's own 400 wide, around the point cx, cy. The page scrolls while the picture moves in.
  async full(k, { cx, cy, w, at = 430 }) {
    const f = film.frame(k), r = await f.locator('#cone svg').evaluate((e) => { const b = e.getBoundingClientRect(); return { x: b.x, y: b.y + scrollY, z: b.width / 400, S: scrollY, H: innerHeight, M: document.documentElement.scrollHeight - innerHeight }; }), W = w * r.z, H = W * 9 / 16, top = r.y + cy * r.z - H / 2, now = r.S, y = top >= now && top + H <= now + r.H ? now : Math.min(r.M, Math.max(0, r.y + cy * r.z - at));
    if (y !== now) film.scroll(k, y, 700); await p.evaluate(([a, q]) => window.fullTo(a, q), [k, { x: r.x + cx * r.z - W / 2, y: r.y - y + cy * r.z - H / 2, w: W, h: H }]);
  },
  // Plays a chart's own entrance again, now that the film is looking at it.
  replay: (k, sel) => film.frame(k).evaluate((q) => { const e = document.querySelector(q); e.classList.remove('grow', 'go'); e.getBoundingClientRect(); e.classList.add('grow', 'go'); }, sel),
  // The whole phone, filmed without a cut.
  async phone(k, glide) { if (!glide) await film.out(); await p.evaluate((a) => window.frameTo(a, { x: 0, y: 0, w: 390, h: 844 }, 2.6, 16, true), k); await sleep(60); await p.evaluate(() => window.dark(false)); await sleep(350); },
  // Something made for the film (small cones, bars, arrows), not a picture of the app.
  async made(fn, ...args) { await film.out(); await p.evaluate(([f, a]) => window[f](...a), [fn, args]); await sleep(60); await p.evaluate(() => window.dark(false)); await sleep(200); },
  fill(from, to, cls, each, sound) { for (let i = from; i < to; i++) film.fx(sound, { t: Date.now() / 1000 - t0 + (i - from) * each / 1000, soft: 1 }); return p.evaluate((a) => window.fill(...a), [from, to, cls, each]); },
  do: (fn, ...args) => p.evaluate(([f, a]) => window[f](...a), [fn, args]),
  cone: (k = 'a', o = {}) => film.near(k, '#cone svg', { pad: 0, max: 2.6, ...o }), // The picture leaves. If its line has been read, the words leave with it, so no headline stands beside the next picture.
  out: async () => { if (await p.evaluate(() => document.body.classList.contains('dark'))) return; const c = cues[cues.length - 1]; if (c && Date.now() >= film.until - 40) { if (!c.end) c.end = Date.now() / 1000 - t0; p.evaluate(() => window.say('')); } await p.evaluate(() => window.dark(true)); await sleep(210); },
  two: async () => { await film.out(); const tops = await Promise.all(['a', 'b'].map((k) => film.frame(k).evaluate(() => { scrollTo(0, 0); return Math.round(document.querySelector('header').getBoundingClientRect().top); }))); await p.evaluate((t) => { window.two(t); }, tops); await sleep(60); await p.evaluate(() => window.dark(false)); await sleep(500); }, card: async (rows) => { await film.out(); await p.evaluate((x) => { window.card(x); window.row(0); }, rows); await sleep(60); await p.evaluate(() => window.dark(false)); await sleep(250); }, row: async (n) => { await p.evaluate((x) => window.row(x), n); film.fx('tap', { soft: 1 }); }, show: (k, url) => p.evaluate(([a, b]) => window.show(a, b), [k, url]),
  look: (x) => p.evaluate((l) => window.look(l), x),
  async go(k, hash, wait = 'main h1') { await film.out(); const f = film.frame(k); await f.evaluate((h) => { location.hash = h; }, hash); await f.waitForSelector(wait); await sleep(120); },
  async spot(k, sel, fx = .5, fy = .5) { const f = film.frame(k), r = await f.locator(sel).first().evaluate((e) => { const b = e.getBoundingClientRect(); return [b.x, b.y, b.width, b.height, innerWidth]; }), v = await p.locator(`#${k} iframe`).boundingBox(), z = v.width / r[4]; return [v.x + (r[0] + r[2] * fx) * z, v.y + (r[1] + r[3] * fy) * z]; },
  async glide(to, ms = 420) { const from = at, k = Math.max(4, Math.round(ms / 14)); for (let i = 1; i <= k; i++) { const u = i / k, e = u < .5 ? 2 * u * u : 1 - (-2 * u + 2) ** 2 / 2; await p.mouse.move(from[0] + (to[0] - from[0]) * e, from[1] + (to[1] - from[1]) * e); await sleep(11); } at = to; },
  async tap(k, sel, fx, fy) { await film.glide(await film.spot(k, sel, fx, fy)); await sleep(120); film.fx('tap'); await p.mouse.down(); await sleep(70); await p.mouse.up(); },
  // Presses and lets go only when the picture has left, so nobody sees a slice of the page that opens.
  async leave(k, sel) { await film.glide(await film.spot(k, sel)); await sleep(120); film.fx('tap'); await p.mouse.down(); await sleep(160); await film.out(); await p.mouse.up(); },
  async scroll(k, y, ms = 700) { await film.frame(k).evaluate(([to, T]) => new Promise((ok) => { const from = scrollY, t = performance.now(), go = (now) => { const u = Math.min(1, (now - t) / T), e = u < .5 ? 2 * u * u : 1 - (-2 * u + 2) ** 2 / 2; scrollTo({ top: from + (to - from) * e, behavior: 'instant' }); if (u < 1) requestAnimationFrame(go); else ok(); }; requestAnimationFrame(go); }), [y, ms]); },
  scrollTo: async (k, sel, off = 90, ms) => film.scroll(k, await film.frame(k).locator(sel).first().evaluate((e, o) => Math.max(0, e.getBoundingClientRect().top + scrollY - o), off), ms),
  // Writes on the cone like a hand: slower in curves, a pause between letters.
  async write(k, strokes, pace = 1) {
    const f = film.frame(k), r = await f.locator('#cone svg').evaluate((e) => { const b = e.getBoundingClientRect(); return [b.x, b.y, b.width, innerWidth]; }), v = await p.locator(`#${k} iframe`).boundingBox(), z = v.width / r[3], to = ([x, y]) => [v.x + (r[0] + x / 400 * r[2]) * z, v.y + (r[1] + y / 400 * r[2]) * z];
    for (const s of strokes) {
      const q = []; for (let i = 1; i < s.length; i++) { const d = Math.hypot(s[i][0] - s[i - 1][0], s[i][1] - s[i - 1][1]), m = Math.max(1, Math.round(d / 3)); for (let j = 0; j < m; j++) q.push([s[i - 1][0] + (s[i][0] - s[i - 1][0]) * j / m, s[i - 1][1] + (s[i][1] - s[i - 1][1]) * j / m]); } q.push(s[s.length - 1]);
      await film.glide(to(q[0]), 130 + 60 * Math.random()); await p.mouse.down(); const s0 = Date.now() / 1000 - t0;
      for (let i = 0; i < q.length; i++) { const a = q[i - 2], b = q[i - 1], c = q[i]; let turn = 0; if (a && b) { const u = Math.atan2(b[1] - a[1], b[0] - a[0]), w = Math.atan2(c[1] - b[1], c[0] - b[0]); turn = Math.abs(Math.atan2(Math.sin(w - u), Math.cos(w - u))); } await p.mouse.move(...to(c)); await sleep((6 + turn * 26 + (i < 2 || i > q.length - 3 ? 9 : 0) + Math.random() * 4) * pace); }
      await p.mouse.up(); at = to(q[q.length - 1]); film.fx('pen', { t: s0, end: Date.now() / 1000 - t0 });
    }
  },
  // Plays back one real person's writing (entry/video/hand.json, made with hand.mjs), move for move and at the same speed.
  async hand(k, strokes) { const f = film.frame(k), r = await f.locator('#cone svg').evaluate((e) => { const b = e.getBoundingClientRect(); return [b.x, b.y, b.width, innerWidth]; }), v = await p.locator(`#${k} iframe`).boundingBox(), z = v.width / r[3], to = ([x, y]) => [v.x + (r[0] + x / 400 * r[2]) * z, v.y + (r[1] + y / 400 * r[2]) * z]; await film.glide(to(strokes[0][0]), 300); const s0 = performance.now(); for (const s of strokes) { for (let i = 0; i < s.length; i++) { const wait = s[i][2] - (performance.now() - s0); if (wait > 1) await new Promise((ok) => setTimeout(ok, wait)); await p.mouse.move(...to(s[i])); if (!i) { await p.mouse.down(); film.fx('pen'); } } await p.mouse.up(); sounds[sounds.length - 1].end = Date.now() / 1000 - t0; at = to(s[s.length - 1]); } },
  real: existsSync(join(here, 'hand.json')) ? JSON.parse(readFileSync(join(here, 'hand.json'))) : null,
  // A script's drawing: straight lines, constant speed, no pause to think.
  async robot(k) { film.fx('robot', { end: Date.now() / 1000 - t0 + 1.6 }); const f = film.frame(k), r = await f.locator('#cone svg').evaluate((e) => { const b = e.getBoundingClientRect(); return [b.x, b.y, b.width, innerWidth]; }), v = await p.locator(`#${k} iframe`).boundingBox(), z = v.width / r[3], to = (x, y) => [v.x + (r[0] + x / 400 * r[2]) * z, v.y + (r[1] + y / 400 * r[2]) * z]; for (let s = 0; s < 4; s++) { await p.mouse.move(...to(150 + s * 26, 322)); await p.mouse.down(); for (let i = 1; i <= 14; i++) { await p.mouse.move(...to(150 + s * 26 + i, 322 + i * 2.4)); await sleep(16); } await p.mouse.up(); } at = to(260, 360); },
  along, C, live: existsSync(join(here, 'live.txt')) ? readFileSync(join(here, 'live.txt'), 'utf8').trim() : '',
};
const list = Object.keys(scenes).filter((x) => !only || only.split(',').includes(x));
await film.show('a', `${A}/`); await film.frame('a').waitForSelector('.cone'); 
if (list.includes('four') && !list.includes('ink')) await film.frame('a').evaluate(async () => { const st = await import('/js/store.js'); const r = st.pay({ id: st.newPaymentId(), billId: 'kopi', line: st.bill('kopi').lines.findIndex((l) => l.paid < l.rm), rm: 10 }); if (!r.ok) throw new Error(r.why); }); // the gift of the first minute, when that minute is filmed somewhere else
await film.show('w', `${A}/#/pool`); await film.frame('w').waitForSelector('.versus');
if (scenes[list[0]].look) await film.look(scenes[list[0]].look); await scenes[list[0]].before?.(film); await scenes[list[0]].first?.(film); await sleep(900);
await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 94, maxWidth: 1920, maxHeight: 1080 }); await sleep(300); rolling = true; t0 = Date.now() / 1000;
await p.evaluate(() => { document.title = 'rolling'; });
// Where two parts meet, both keep their picture a moment longer, so the film can melt one into the other. scenes.x.first puts up the first picture of x.
const joins = (process.argv[4] || '').split(','), stops = (process.argv[5] || '').split(',');
for (const name of list) {
  const S = scenes[name]; await film.read();
  if (joins.includes(name) && name !== list[0]) { await film.hush(); if (S.look !== undefined) await film.look(S.look); await S.first?.(film); await sleep(800); } else { if (S.look !== undefined) await film.look(S.look); if (name === list[0]) await sleep(350); }
  const s = Date.now(); starts[name] = s / 1000 - t0; await S(film).catch(async (e) => { await p.screenshot({ path: `${out}.${name}.png` }); throw e; }); await film.read();
  ends[name] = Date.now() / 1000 - t0; if (stops.includes(name)) await sleep(350); console.log(name.padEnd(10), ((Date.now() - s) / 1000).toFixed(1), 's');
}
await sleep(300); rolling = false; const end = Date.now() / 1000; await cdp.send('Page.stopScreencast'); await Promise.all(jobs); await br.close(); srv.close();
await writeFile(`${out}.cues.json`, JSON.stringify({ starts, ends, end: end - t0, cues, sounds }, null, 1));
// The browser sends a picture only when something moved. Each of the 30 pictures a second is the newest one at that moment, so the film keeps true time.
const ff = spawn('ffmpeg', ['-y', '-v', 'error', '-f', 'image2pipe', '-c:v', 'mjpeg', '-framerate', '30', '-i', '-', '-vf', 'format=yuv420p', '-c:v', 'libx264', '-crf', '17', '-preset', 'fast', '-movflags', '+faststart', out], { stdio: ['pipe', 'inherit', 'inherit'] }), closed = new Promise((ok) => ff.on('close', ok));
let at2 = 0, pic = await readFile(`${tmp}/${frames[0][0]}`); for (let k = 0; k < (end - t0) * 30; k++) { const now = t0 + k / 30, was = at2; while (at2 + 1 < frames.length && frames[at2 + 1][1] <= now) at2++; if (at2 !== was) pic = await readFile(`${tmp}/${frames[at2][0]}`); if (!ff.stdin.write(pic)) await new Promise((ok) => ff.stdin.once('drain', ok)); }
ff.stdin.end(); const r = { status: await closed };
await rm(tmp, { recursive: true, force: true }); console.log(r.status ? 'ffmpeg failed' : `${out}: ${(end - t0).toFixed(1)} s, ${frames.length} frames (${(frames.length / (end - t0)).toFixed(0)} a second)`);
