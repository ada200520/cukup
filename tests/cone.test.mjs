// The writing on the cone and the link that carries it. Run: node --test tests/
import test from 'node:test';
import assert from 'node:assert/strict';
import * as k from '../app/js/cone.js';
const TAU = Math.PI * 2;
let seed = 7; const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
const scribble = (n = 40) => { let a = rnd() * TAU, r = 110 + rnd() * 60; return Array.from({ length: n }, () => { a += (rnd() - .4) * .08; r = Math.min(184, Math.max(100, r + (rnd() - .5) * 12)); return [k.C + r * Math.cos(a), k.C + r * Math.sin(a)]; }); };
const mark = (o = {}) => ({ id: k.newId(), s: [scribble(), scribble(12)], ink: rnd() < .5, ...o });
const far = (p, line) => Math.min(...line.map((q, i) => { if (!i) return Math.hypot(p[0] - q[0], p[1] - q[1]); const [a, b] = [line[i - 1], q], L = (b[0] - a[0]) ** 2 + (b[1] - a[1]) ** 2 || 1, t = Math.max(0, Math.min(1, ((p[0] - a[0]) * (b[0] - a[0]) + (p[1] - a[1]) * (b[1] - a[1])) / L)); return Math.hypot(p[0] - a[0] - t * (b[0] - a[0]), p[1] - a[1] - t * (b[1] - a[1])); }));

test('a drawing survives the link: same strokes, never more than 4 of 400 units off, letters and digits only', () => {
  for (let i = 0; i < 200; i++) {
    const m = mark(), [o] = k.unpack(k.pack([m], [m.id])); assert.match(k.pack([m]), /^[0-9A-Za-z]+$/); assert.equal(o.id, m.id); assert.equal(o.ink, m.ink); assert.equal(o.s.length, m.s.length);
    m.s.forEach((s, j) => s.forEach((p) => assert.ok(far(p, o.s[j]) < 4, `off by ${far(p, o.s[j])}`)));
  }
});
test('typed names survive in any script', () => { for (const t of ['Ravi', '小明', 'முருகன்', 'Aïsyah', '🐟 fish']) { const [o] = k.unpack(k.pack([{ id: 'abcde', t, a: 3, ink: true }])); assert.equal(o.t, t); assert.ok(Math.abs(o.a - 3) < .01); } });
test('a link stays short enough for a chat, and your own mark is always in it', () => {
  const all = Array.from({ length: 12 }, () => mark()), mine = all[2].id, s = k.pack(all, [mine]); assert.ok(s.length <= k.LINK_ROOM + 5, `${s.length} characters`); assert.equal(k.unpack(s)[0].id, mine); assert.ok(k.unpack(s).length >= 2);
});
test('10,000 broken or hostile links: no crash, nothing outside the ring, no markup', () => {
  const good = k.pack([mark(), mark(), { id: 'zzzzz', t: '<b>hi</b>', a: 1 }]), AB = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz<>"\'&%/._-~ ';
  for (let i = 0; i < 10000; i++) {
    let s = i % 3 ? [...good] : Array.from({ length: Math.floor(rnd() * 300) }, () => AB[Math.floor(rnd() * AB.length)]); if (i % 3) for (let j = 0; j < 1 + rnd() * 6; j++) s[Math.floor(rnd() * s.length)] = AB[Math.floor(rnd() * AB.length)]; s = (i % 3 ? '' : '1') + s.join('');
    const out = k.unpack(s); assert.ok(out.length <= k.MAX_MARKS);
    for (const m of out) { assert.deepEqual(Object.keys(m).filter((x) => !['id', 's', 'ink', 'a', 't', 'z', 'r'].includes(x)), []); assert.match(m.id, /^[0-9A-Za-z]{5}$/); if (m.s) m.s.flat().forEach((p) => assert.ok(k.onCone(p, 6.01))); else assert.ok(m.t.length <= 28); }
  }
  for (const x of [undefined, null, 5, '', '1', '2abc', '1zz', `1${'z'.repeat(5000)}`]) assert.deepEqual(k.unpack(x), []);
});
test('friends can open links in any order and everyone ends with the same cone', () => {
  const [a, b, c] = [mark({ ink: false }), mark(), mark()], ids = (l) => l.map((m) => m.id + m.ink).sort(), inked = { ...a, ink: true };
  const one = k.merge(k.merge(k.merge([], [a, b]).marks, [c]).marks, [inked]).marks, two = k.merge(k.merge(k.merge([], [inked, c]).marks, [b]).marks, [a]).marks; assert.deepEqual(ids(one), ids(two)); assert.equal(one.length, 3); assert.equal(k.merge(one, one).added, 0);
});
test('my own mark never turns to ink because a link says so', () => { const m = mark({ ink: false, mine: true }); assert.equal(k.merge([m], [{ ...m, ink: true, mine: undefined }]).marks[0].ink, false); });
test('the ring and the flat cone keep every point in its place and inside the picture', () => {
  for (let i = 0; i <= 200; i++) for (const r of [k.R0, 140, k.R1]) { const a = (i / 200) * (TAU - 1e-6), [x, y] = k.place(a, r, 0); assert.ok(Math.abs(k.radiusOf([x, y]) - r) < 1e-6); if (a > .001) assert.ok(Math.abs(k.angleOf([x, y]) - a) < 1e-6); const [u, v] = k.place(a, r, 1); assert.ok(u >= 0 && u <= 400 && v >= 0 && v <= 400, `${u} ${v}`); }
});
test('turning finds the empty side', () => { const m = [{ id: 'a', t: 'top', a: .8, ink: true }, { id: 'b', t: 'left', a: 5.2, ink: true }], f = k.roomiest(m); assert.ok(Math.abs(f.angle - 3) < .6, f.angle); assert.ok(f.room > 2); });
test('the calendar file is valid and hostile names cannot add lines', () => { const s = k.calendarFile('Kopi; a,b\nEVIL:1', new Date(2026, 11, 31), 'https://x/#/a', 'n'); assert.match(s, /DTSTART;VALUE=DATE:20261231\r\nDTEND;VALUE=DATE:20270101/); assert.ok(!s.split('\r\n').some((l) => l.startsWith('EVIL'))); });
test('the rescuer\'s word never lands on somebody\'s writing while there is any free place', () => {
  const near = (a, b) => k.strokesOf(a).flat().some((p) => k.strokesOf(b).flat().some((q) => Math.hypot(p[0] - q[0], p[1] - q[1]) < 3.5));
  const cone = [{ id: 'v', t: '10 days', a: 4.4, z: 25 }, { id: 'w', t: 'still fierce', a: 1.3, z: 25 }, { id: 'r', t: 'Ravi', a: 3.3, z: 27 }, { id: 'm', t: 'Mei', a: 5.6, z: 27 }];
  for (let n = 0; n <= cone.length; n++) for (const t of ['ate my slipper', 'asleep', 'two eyes!']) { const at = k.seat(cone.slice(0, n), t), m = { id: 'x', t, ...at }; assert.ok(at.z >= 12); for (const o of cone.slice(0, n)) assert.ok(!near(m, o), `${t} touches ${o.t} with ${n} on the cone`); assert.ok(k.strokesOf(m).flat().every((p) => k.radiusOf(p) < 189 && k.radiusOf(p) > 95), t); }
});
test('typed names never lie on each other, in any script, until the cone says it is full', () => {
  const near = (a, b, d = 2.5) => k.inkOf(a).some((p) => k.inkOf(b).some((q) => Math.hypot(p[0] - q[0], p[1] - q[1]) < d)), names = ['Ravi', 'Mei Ling', '小明', 'Aisyah', 'முருகன்', 'uncle Bala', 'Kim', 'Siti & co', 'Jon', 'get well', 'Hana', 'Zoë', 'Farid', 'Lin', 'Dev', 'Nurul', 'Ah Beng', 'Priya', 'Tan', 'Maya', 'Wei', 'Sam', 'Ros', 'Al'];
  const cone = [{ id: 'v', t: '10 days', a: 4.4, z: 25, r: 142 }, { id: 'w', t: 'still fierce', a: 1.3, z: 25, r: 142 }]; let n = 0;
  for (const t of names) { const at = k.seat(cone, t); if (!at.free) break; const m = k.unpack(k.pack([{ id: `n${String(n).padStart(4, '0')}`, t, a: at.a, z: at.z, r: at.r }]))[0]; for (const o of cone) assert.ok(!near(m, o), `${t} touches ${o.t}`); assert.ok(k.inkOf(m).every((p) => k.radiusOf(p) < k.R1 && k.radiusOf(p) > k.R0), `${t} leaves the ring`); cone.push(m); n++; }
  assert.ok(n >= 10, `only ${n} friends fit`); for (let i = 0; i < 40; i++) { const at = k.seat(cone, 'friend', 10); if (!at.free) break; cone.push({ id: `x${i}`, t: 'friend', ...at }); } assert.equal(k.isFull(cone), true); assert.equal(k.isFull(cone.slice(0, 5)), false);
});
test('two marks in the same place are noticed, two beside each other are not', () => {
  const a = { id: 'a', t: 'Ravi', a: 3, z: 25, r: 142 }; assert.equal(k.collides({ ...a, id: 'b', t: 'Mei' }, [a]), true); assert.equal(k.collides({ ...a, id: 'b', t: 'Mei', a: 5 }, [a]), false);
});
test('nobody can ask for money somewhere else, and ordinary words pass', () => {
  for (const t of ['PM me to donate, bank in to my account', 'bank in terus', 'please bank-in', 'whatsapp saya', 'pm me', 'DM me for details', 'wasap terus saya', 'transfer me', 'send the money to me', 'send it directly to us', 'hantar duit kepada saya']) assert.ok(k.contact(t), t);
  for (const t of ['She slept near the bank in Ipoh', 'send her love', 'call me Kopi', 'text on the wall', 'He came to me at 3 pm', 'We pay for her food', 'the rescuer sent me a photo', 'she let us in']) assert.equal(k.contact(t), false, t);
  for (const t of ['whatsapp', 'pm', 'FB']) assert.ok(k.unkind(t), t); for (const t of ['The clinic is on Facebook', 'transfer to the clinic', 'touch n go']) assert.ok(k.elsewhere(t), t); assert.equal(k.elsewhere('Fed at 3 pm every day'), false);
});
