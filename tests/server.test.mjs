import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHmac } from 'node:crypto';
import { makeServer, profile } from '../server/worker.js';
import { tidyHand } from '../app/js/models.js';
import { pack, unpack } from '../app/js/cone.js';
import { room } from '../server/rooms.js';
import live from '../server/live.js';
const models = JSON.parse(readFileSync(new URL('../app/models/models.json', import.meta.url)));
const setup = (dailyMarks) => {
  const m = new Map(), store = { get: async (k) => m.get(k), put: async (k, v) => void m.set(k, v), putIfAbsent: async (k, v) => (m.has(k) ? false : (m.set(k, v), true)) };
  return { m, call: makeServer({ models, store, secret: 'test-secret', salt: 's', dailyMarks, now: () => Date.parse('2027-01-10T04:00:00Z') }) };
};
const post = (path, body, headers = {}) => new Request(`https://x${path}`, { method: 'POST', body: typeof body === 'string' ? body : JSON.stringify(body), headers });
const hand = JSON.parse(readFileSync(new URL('../app/models/parity.json', import.meta.url))).hand.drawings, people = hand.filter((h) => h.y < .1), drawing = (i = 0) => ({ animal: 'kopi', start_ms: people[i].start_ms, strokes: people[i].points }), since = Date.parse('2026-06-01');
const sign = (b) => ({ 'x-signature': createHmac('sha256', 'test-secret').update(b).digest('hex') });
const user = (id) => ({ id, since });
test('a real drawing counts once per person and cone', async () => {
  const { call } = setup(); assert.deepEqual(await (await call(post('/api/mark', drawing()), user('a'))).json(), { counted: true });
  assert.equal((await call(post('/api/mark', drawing(1)), user('a'))).status, 409); assert.equal((await call(post('/api/mark', drawing(1)), null)).status, 401);
});
test('the same recording sent by many accounts counts once', async () => {
  const { call } = setup(); let n = 0; for (let i = 0; i < 40; i++) n += (await (await call(post('/api/mark', drawing(), { 'cf-connecting-ip': `10.0.0.${i}` }), user(`bot${i}`))).json()).counted; assert.equal(n, 1);
});
test('a copy that was moved, turned or sent later still counts once', async () => {
  const { call } = setup(), turned = (d, a, dx, dt) => ({ ...d, strokes: d.strokes.map((s) => s.map(([x, y, t]) => [200 + (x - 200) * Math.cos(a) - (y - 200) * Math.sin(a) + dx, 200 + (x - 200) * Math.sin(a) + (y - 200) * Math.cos(a), t + dt])) }), inside = (d) => d.strokes.flat().every(([x, y]) => x >= 0 && x <= 400 && y >= 0 && y <= 400);
  let n = 0, sent = 0; for (let i = 0; i < 60; i++) { const d = turned(drawing(), i * .1, (i % 5) - 2, i * 1000); if (!inside(d)) continue; sent++; n += (await (await call(post('/api/mark', d, { 'cf-connecting-ip': `10.2.0.${i}` }), user(`copy${i}`))).json()).counted; } assert.ok(sent > 40); assert.equal(n, 1, `${n} of ${sent} copies counted`);
});
test('people who drew different things are never taken for copies', () => { const all = people.map((h) => profile(tidyHand(h.points))); let twins = 0; all.forEach((a, i) => all.forEach((b, j) => { if (i < j && Math.abs(a[0] - b[0]) <= 40 && a.every((v, k) => !k || Math.abs(v - b[k]) <= 3)) twins++; })); assert.ok(all.length > 5); assert.equal(twins, 0); });
test('one network cannot sign without end, and no address is stored', async () => {
  const { call, m } = setup(); let n = 0; for (let i = 0; i < 90; i++) { const d = drawing(i % people.length); d.strokes = d.strokes.map((s) => s.map(([x, y, t]) => [Math.min(400, x + (i * 7) % 40), y, t])); n += (await (await call(post('/api/mark', d, { 'cf-connecting-ip': '1.2.3.4' }), user(`bot${i}`))).json()).counted; }
  assert.ok(n < 45, `${n} of 90 counted`); assert.ok(![...m.keys()].some((k) => k.includes('1.2.3.4')));
});
test('the sponsor never pays more than the daily limit', async () => { const { call } = setup(2); let n = 0; for (let i = 0; i < Math.min(8, people.length); i++) n += (await (await call(post('/api/mark', drawing(i), { 'cf-connecting-ip': `10.1.0.${i}` }), user(`p${i}`))).json()).counted; assert.equal(n, 2); });
test('nonsense drawings are refused', async () => { const { call } = setup(); for (const b of ['{', {}, { ...drawing(), animal: '../x' }, { ...drawing(), strokes: [] }, { ...drawing(), strokes: [[[1, 2]]] }, { ...drawing(), strokes: [[[1, 2, 'x']]] }, { ...drawing(), start_ms: -1 }]) assert.equal((await call(post('/api/mark', b), user('a'))).status, 400); });
test('a payment needs a true signature, counts once, and must be whole', async () => {
  const { call, m } = setup(), b = JSON.stringify({ id: 'p1', status: 'paid', bill: 'milo', line: 2, sen: 5000 });
  assert.equal((await call(post('/api/payment', b))).status, 401); assert.equal((await call(post('/api/payment', b.replace('5000', '9000'), sign(b)))).status, 401);
  assert.deepEqual(await (await call(post('/api/payment', b, sign(b)))).json(), { recorded: true, repeat: false }); assert.deepEqual(await (await call(post('/api/payment', b, sign(b)))).json(), { recorded: false, repeat: true });
  const bad = JSON.stringify({ id: 'p2', status: 'paid', bill: 'milo', sen: 12.5 }); assert.equal((await call(post('/api/payment', bad, sign(bad)))).status, 400); assert.equal([...m.keys()].filter((k) => k.startsWith('gift:')).length, 1);
});
const ROOM = () => { const m = new Map(), store = { get: async (k) => structuredClone(m.get(k)), put: async (k, v) => void m.set(k, structuredClone(v)) }; return { m, store, put: async (b) => { const r = await room(new Request('https://x/api/room/abc', { method: 'PUT', body: typeof b === 'string' ? b : JSON.stringify({ animal: 'kopi', who: (b.key || 'x').slice(0, 5), marks: [], ...b }) }), store); return r.ok ? r.json() : r.status; } }; };
const KEY = (c) => c.repeat(20), D = (id, ink = false, t = 'Mei') => pack([{ id, t, a: 3, ink }]), CARE = (o) => ({ day: 0, came: 0, yes: true, start: 0, words: [], died: false, ...o });
test('one room: friends see each other, only the writer changes a mark, ink never goes back', async () => {
  const { m, store, put } = ROOM(), look = (r) => r.marks.map(([d]) => [unpack(d)[0].id, unpack(d)[0].ink]);
  assert.deepEqual(look(await put({ key: KEY('a'), marks: [{ d: D('aaaaa'), mine: true }, { d: D('fffff') }] })), [['aaaaa', false], ['fffff', false]]);
  assert.deepEqual(look(await put({ key: KEY('b'), marks: [{ d: D('bbbbb', true), mine: true }, { d: D('aaaaa', true), mine: true }] })), [['aaaaa', false], ['fffff', false], ['bbbbb', true]]); // b cannot ink a's mark
  assert.deepEqual(look(await put({ key: KEY('b'), marks: [{ d: D('bbbbb'), mine: true }] })).pop(), ['bbbbb', true]);
  assert.deepEqual(look(await put({ key: KEY('c'), marks: [{ d: D('fffff', true), mine: true }] }))[1], ['fffff', true]); // a mark from a link is claimed by its writer
  assert.equal((await put({ key: KEY('b'), gone: ['aaaaa', 'bbbbb'] })).marks.length, 3); assert.equal((await put({ key: KEY('a'), gone: ['aaaaa'] })).marks.length, 2);
  assert.equal((await put({ key: KEY('a'), marks: [{ d: D('ggggg', false, 'b0doh'), mine: true }, { d: 'nonsense', mine: true }, null] })).marks.length, 2);
  for (let i = 0; i < 9; i++) await put({ key: KEY('z'), marks: [{ d: D(`zz00${i}`), mine: true }] }); assert.equal(m.get('room').marks.length, 6); // four from one browser: its own, and an answer to each of the rescuer's three words
  for (const bad of ['{', { animal: 'milo', key: KEY('a') }, { key: 'short' }, { key: KEY('a'), marks: 'x' }, { key: KEY('a'), who: '../../' }, 'x'.repeat(40000)]) assert.equal(typeof (await put(bad)), 'number');
  assert.doesNotMatch(await (await room(new Request('https://x/api/room/abc'), store)).text(), /aaaaaaaa|key|owner/); // nobody's key is ever sent out
});
test('one room: a gift counts without writing, on its line, once per browser, and never goes down', async () => {
  const { put } = ROOM(); await put({ key: KEY('a'), gifts: [[3, 10]] }); assert.deepEqual((await put({ key: KEY('b'), gifts: [[0, 25]] })).gifts, [['aaaaa', [[3, 10]]], ['bbbbb', [[0, 25]]]]); assert.deepEqual((await put({ key: KEY('b'), gifts: [[0, 5], [1, 7]] })).gifts[1], ['bbbbb', [[0, 25], [1, 7]]]); assert.deepEqual((await put({ key: KEY('b'), gifts: [[1, 20000]] })).gifts[1], ['bbbbb', [[0, 25], [1, 260]]]); // never more than the line costs
  assert.deepEqual((await put({ key: KEY('c'), who: 'aaaaa', gifts: [[0, 900]] })).gifts[0], ['aaaaa', [[3, 10]]]); for (const bad of ['x', [['x', 5]], [[-1, 5]], [[9, 5]], [[99, 5]], [[0, 'x']], [[0, -5]], [null]]) assert.equal((await put({ key: KEY('d'), gifts: bad })).gifts.length, 2);
  const w = ROOM(); await w.put({ key: KEY('e'), marks: [{ d: D('eeeee'), mine: true }] }); assert.equal((await w.put({ key: KEY('f'), who: 'eeeee', gifts: [[0, 1]] })).gifts.length, 0); assert.deepEqual((await w.put({ key: KEY('e'), gifts: [[0, 10]] })).gifts, [['eeeee', [[0, 10]]]]); // nobody gives under the tag of somebody who wrote
});
test('one room: two people saving at the same moment both stay', async () => {
  const { store } = ROOM(), slow = (key, id, wait) => new Request('https://x/api/room/abc', { method: 'PUT', duplex: 'half', body: new ReadableStream({ async start(c) { const b = JSON.stringify({ animal: 'kopi', key: KEY(key), who: key.repeat(5), marks: [{ d: D(id, true), mine: true }], gifts: [[0, 10]] }); c.enqueue(new TextEncoder().encode(b.slice(0, 20))); await new Promise((r) => setTimeout(r, wait)); c.enqueue(new TextEncoder().encode(b.slice(20))); c.close(); } }) });
  const lag = { get: async (k) => { const v = await store.get(k); await new Promise((r) => setTimeout(r, 5)); return v; }, put: store.put }; await Promise.all([...'abcdefgh'].map((k, i) => room(slow(k, k.repeat(5), i % 3), lag)));
  const got = await (await room(new Request('https://x/api/room/abc'), lag)).json(); assert.deepEqual([got.marks.length, got.gifts.length], [8, 8]);
});
test('one room: one browser cannot fill the cone, and whoever finds no room is told', async () => {
  const { m, put } = ROOM(), id = (i) => `q${String(i).padStart(4, '0')}`; let r = await put({ key: KEY('s'), marks: Array.from({ length: 60 }, (_, i) => ({ d: D(id(i)) })) }); assert.equal(r.marks.length, 12); assert.equal(r.left.length, 48); assert.ok(r.marks.every(([, who]) => who === 'sssss'));
  for (let k = 0; k < 5; k++) r = await put({ key: KEY(String(k)), marks: Array.from({ length: 12 }, (_, i) => ({ d: D(`r${k}${String(i).padStart(3, '0')}`) })) }); assert.equal(m.get('room').marks.length, 60); r = await put({ key: KEY('n'), marks: [{ d: D('nnnnn', true), mine: true }], gifts: [[0, 10]] }); assert.deepEqual([r.left, r.gifts.length], [['nnnnn'], 1]);
  r = await put({ key: KEY('n'), marks: [{ d: D('ttttt', true, 'TNG 0123456789'), mine: true }] }); assert.ok(!JSON.stringify(m.get('room').marks).includes('ttttt'));
});
test('one room: only whoever passed it on first speaks for the rescuer', async () => {
  const { put } = ROOM(); await put({ key: KEY('a'), care: CARE(), marks: [{ d: D('aaaaa'), mine: true }] }); await put({ key: KEY('b'), marks: [{ d: D('bbbbb', true), mine: true }] });
  let r = await put({ key: KEY('b'), care: CARE({ day: 9, died: true, words: [['ha', 1]] }), remove: ['aaaaa'] }); assert.deepEqual([r.care.day, r.care.died, r.care.words, r.marks.length, r.removed], [0, false, [], 2, []]);
  r = await put({ key: KEY('a'), care: CARE({ day: 4, came: 35, words: [['ate a shoe', 4]] }), remove: ['bbbbb'] }); assert.deepEqual([r.care, r.removed, r.marks.length], [CARE({ day: 4, came: 35, words: [['ate a shoe', 4]] }), ['bbbbb'], 1]);
  r = await put({ key: KEY('b'), marks: [{ d: D('bbbbb', true), mine: true }] }); assert.equal(r.marks.length, 1); assert.equal((await put({ key: KEY('c'), marks: [{ d: D('bbbbb', true) }] })).marks.length, 1); // removed is removed, for its writer and for old links
  r = await put({ key: KEY('a'), care: CARE({ day: 1, words: [['bodoh', 1], ['x'], 5, null] }) }); assert.deepEqual([r.care.day, r.care.words], [4, [['ate a shoe', 4]]]); r = await put({ key: KEY('a'), care: CARE({ day: 4, words: [['ate a shoe', 4], ['ate a sock', 5], ['a', 6], ['b', 7]] }) }); assert.equal(r.care.words.length, 3); r = await put({ key: KEY('a'), care: CARE({ day: 5, died: true }) }); assert.equal(r.care.died, true); assert.equal((await put({ key: KEY('d'), marks: [{ d: D('ddddd'), mine: true }] })).marks.length, 1); // nobody writes on it after a death
});
test('one room: a posted bill is cleaned before anyone else sees it', async () => {
  const { put } = ROOM(), bill = { id: 'p-abcde', clinic: 'Klinik\u202e X', rescuer: 'Sara', invoice: '1', story: '<b>hi</b>', due: 99, lines: [['Medicine', 50], ['', 5], ['x', -1]], photo: 'data:image/jpeg;base64,AAAA', raised: 900, pet: { name: 'Bobo', species: 'lion', age: 1e9, coat: 'url(x)' }, cone: { off: 500, word: 'be nice' } };
  const r = await put({ animal: 'p-abcde', key: KEY('a'), care: CARE(), bill }); assert.deepEqual([r.bill.clinic, r.bill.due, r.bill.lines, r.bill.pet.species, r.bill.pet.age, r.bill.cone.off], ['Klinik  X', 30, [['Medicine', 50]], 'dog', 300, 30]); assert.ok(!('photo' in r.bill) && !('raised' in r.bill)); assert.notEqual(r.bill.pet.coat, 'url(x)');
  assert.equal((await put({ animal: 'p-abcde', key: KEY('b'), bill: { ...bill, rescuer: 'Eve' } })).bill.rescuer, 'Sara');
  const again = ROOM(); assert.equal((await again.put({ animal: 'p-abcde', key: KEY('a'), care: CARE(), bill: { ...bill, story: 'Urgent! Send to Maybank 1234567890 Sara' } })).bill, null);
});
test('one room: the first person who takes another cone shows the rest where it is', async () => {
  const m = new Map(), store = { get: async (k) => structuredClone(m.get(k)), put: async (k, v) => void m.set(k, structuredClone(v)) }, put = async (o) => (await room(new Request('https://x/api/room/abcdefabcdef', { method: 'PUT', body: JSON.stringify({ animal: 'kopi', key: 'k'.repeat(20), who: 'aaaaa', marks: [], ...o }) }), store)).json();
  for (const bad of [{ animal: 'kopi', room: 'abcdefabcdef' }, { animal: '../x', room: 'abcdefabcdef' }, { animal: 'oyen', room: 'short' }, { animal: 5, room: 'abcdefabcdef' }, 'x', null]) assert.equal((await put({ next: bad })).next, null);
  const first = { animal: 'oyen', room: 'ghijklghijkl' }; assert.deepEqual((await put({ next: first })).next, first); assert.deepEqual((await put({ key: 'j'.repeat(20), who: 'bbbbb', next: { animal: 'tok', room: 'mnopqrmnopqr' } })).next, first);
});
test('the page tells chat apps the full address of its picture', async () => {
  const html = readFileSync(new URL('../app/index.html', import.meta.url), 'utf8'), env = { ASSETS: { fetch: async (r) => new Response(new URL(r.url).pathname === '/' ? html : 'body{}', { headers: { 'content-type': new URL(r.url).pathname === '/' ? 'text/html; charset=utf-8' : 'text/css' } }) } };
  const got = await (await live.fetch(new Request('https://cukup.example/'), env)).text(); assert.match(got, /og:image" content="https:\/\/cukup\.example\/cover\.jpg"/); assert.match(got, /og:url" content="https:\/\/cukup\.example\/"/); assert.equal(await (await live.fetch(new Request('https://cukup.example/css/style.css'), env)).text(), 'body{}');
});
