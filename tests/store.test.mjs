// Money and promises after every change. Run: node --test tests/
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
globalThis.localStorage = { m: {}, getItem(k) { return this.m[k] ?? null; }, setItem(k, v) { this.m[k] = String(v); } };
const m = await import('../app/js/models.js'), st = await import('../app/js/store.js'), { SEED_POOL, SEED_BILLS } = await import('../app/js/data.js'), { rude, unkind, along, collides } = await import('../app/js/cone.js'), { kindOf, OTHER } = await import('../app/js/posted.js'), { priceCheck } = m;
m.setModels(JSON.parse(readFileSync(new URL('../app/models/models.json', import.meta.url))));
const ids = ['milo', 'oyen', 'tok', 'susu', 'bolt', 'kopi', 'nenek', 'dua'], snap = () => JSON.stringify(st.state());
const give = (id, rm, n = Math.random()) => st.pay({ id: `t${n}`, billId: id, line: 0, rm });
let seed = 11; const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };

test('asking "what if" changes nothing and agrees with what really happens', () => {
  for (const id of ids) for (const rm of st.GIFTS) { st.reset(); if (st.bill(id).gap < rm) continue; const before = snap(), said = st.whatIfGift(id, rm).filter((x) => x !== id); assert.equal(snap(), before); assert.deepEqual(give(id, rm).added.sort(), said.sort(), `${id} RM${rm}`); }
});
test('the suggested gift always works, and so does every larger one on the list', () => {
  let seen = 0; for (const id of ids) { st.reset(); const n = st.nextYes(id); if (!n) continue; seen++; for (const rm of st.GIFTS.filter((x) => x >= n.rm && x <= st.bill(id).gap)) { st.reset(); assert.ok(give(id, rm).added.length, `${id} RM${rm}`); } }
  assert.ok(seen > 0, 'the demo should have at least one bill where a small gift frees another clinic');
});
test('on the first screen a small gift for Kopi starts another clinic', () => { st.reset(); const n = st.nextYes('kopi'); assert.ok(n && n.rm <= 20, JSON.stringify(n)); assert.equal(st.bill('kopi').stage, 'on'); });
test('the forecast lets this pool promise at least as many clinics as holding every ringgit', () => { st.reset(); const c = st.compare(); assert.ok(c.with.length > c.without.length, JSON.stringify(c)); });
test('the pool never keeps more ready than it could owe', () => { st.reset(); const h = st.poolHealth(); h.need.forEach((n, d) => assert.ok(n <= h.promised.filter((v) => v.days_left <= d).reduce((a, v) => a + v.gap, 0) + 1e-6)); });
const tight = (id) => { st.reset(); const s = st.state(); for (const x of ids) if (x !== id) s.settled[x] = { on: 0, crowd: 0, pool: 0, missing: st.bill(x).gap, closed: { on: 0, keep: 0, returned: 0 } }; s.promised = []; s.parts = {}; s.pool.cash = 0; s.pool.inflow = 0; return s; }; // one bill, and a pool without money
test('an animal that cannot wait gets its first RM100 promised at once, when the whole bill does not fit', () => {
  st.reset(); const h = st.poolHealth(), v = st.bill('nenek'), rest = st.FIRST() - v.raised; assert.deepEqual(h.parts.map((x) => x.id), ['nenek']); assert.ok(v.part && !v.promised && v.urgent); assert.equal(st.bill('milo').part, false, 'gifts cover the first part of Milo\'s bill already');
  assert.equal(h.promisedRm, h.promised.reduce((a, x) => a + x.gap, rest), 'the pool counts it as owed'); assert.ok(give('kopi', 10).added.includes('nenek')); const w = st.bill('nenek'); assert.ok(w.promised && !w.part, 'the whole yes takes its place'); assert.deepEqual(st.poolHealth().parts, []);
});
test('on the due date the first part is paid even when the pool cannot pay the rest', () => {
  const s = tight('nenek'); s.parts = { nenek: 0 }; s.pool.cash = 90; // only this bill is left, and hardly any money
  st.advance('nenek', st.bill('nenek').due, .9999); const v = st.bill('nenek'); assert.ok(v.settled.part); assert.equal(v.raised, st.FIRST()); assert.equal(v.settled.missing, v.total - st.FIRST()); assert.equal(v.settled.pool, 80); assert.equal(s.pool.cash, 10); assert.ok(!v.full && !v.promised);
});
test('if the animal dies first, the pool pays the work up to the part it promised', () => {
  st.reset(); const s = st.state(); s.pool.cash = 60; s.pool.inflow = 0; st.died('nenek'); const { work, gave, paid, unpaid } = st.bill('nenek').settled; assert.equal(work, 220); assert.equal(gave, 20); assert.equal(paid, 80); assert.equal(unpaid, 120); assert.equal(s.pool.cash, 0); assert.equal(s.pool.owes, 20, 'what it did not have that day comes from the next money in');
});
test('only a bill whose animal cannot wait gets a first part', () => {
  for (const urgent of [true, false]) {
    st.reset(); const { id } = st.publish({ kind: 'surgery', clinic: 'A', rescuer: 'B', invoice: `X-${urgent}`, story: '', followers: 40, due: 14, lines: [['Consultation', 50], ['Fracture surgery', 1400]], pet: { ...st.bill('milo').pet, name: 'Z' }, cone: null, review: 'x', checker: 'clinic' }); assert.equal(st.bill(id).part, false, 'nothing before the clinic has confirmed'); st.approve(id, urgent); const v = st.bill(id); assert.equal(v.promised, false); assert.equal(v.part, urgent);
  }
});
test('a bill that never fills stays open for 14 days, then its clinic is paid for the work it has done and the rest joins the pool', () => {
  const s = tight('milo'); let v = st.bill('milo'); st.advance('milo', v.due, .9999); v = st.bill('milo'); assert.ok(v.late && !v.full && !v.settled.closed); const had = v.raised; assert.ok(had > 190); assert.equal(s.pool.cash, 0, 'nothing moves on the due date'); assert.deepEqual(st.nextEvent('milo'), { day: v.due + 14, what: 'ends' });
  assert.equal(give('milo', 20).ok, true, 'it still takes gifts'); assert.equal(st.bill('milo').raised, had + 20); st.advance('milo', v.due + 13, .9999); assert.ok(st.bill('milo').late); st.advance('milo', v.due + 14, .9999); v = st.bill('milo');
  assert.deepEqual([v.settled.closed.keep, v.settled.closed.returned, v.raised, s.pool.cash], [190, had + 20 - 190, 190, had + 20 - 190], 'consultation and X-ray are paid'); assert.deepEqual(v.lines.map((l) => l.paid), [50, 140, 0, 0, 0]); assert.equal(give('milo', 20).ok, false); assert.equal(st.nextEvent('milo'), null);
  const cash = s.pool.cash; st.died('milo'); assert.equal(s.pool.cash, cash, 'money moves only once'); st.advance('milo', 60, .5); assert.equal(s.pool.cash, cash);
});
test('a gift in those 14 days can still fill the bill', () => {
  const s = tight('nenek'); let v = st.bill('nenek'); st.advance('nenek', v.due, .9999); v = st.bill('nenek'); assert.ok(v.late); for (let left = v.gap; left > 0; left = st.bill('nenek').gap) assert.equal(give('nenek', Math.min(left, 100)).ok, true); v = st.bill('nenek'); assert.ok(v.full && !v.late); st.advance('nenek', v.due + 20, .9999); assert.equal(st.bill('nenek').settled.closed, undefined); assert.equal(s.pool.cash, 0);
});
test('an animal that cannot wait: the clinic keeps at least the first RM100', () => {
  const s = tight('kopi'); st.advance('kopi', st.bill('kopi').due, .9999); if (st.bill('kopi').raised < 100) give('kopi', 150); const had = st.bill('kopi').raised; st.advance('kopi', st.bill('kopi').ends, .9999); const { keep, returned } = st.bill('kopi').settled.closed; assert.equal(keep, 100, 'its consultation alone is RM45'); assert.equal(returned, had - 100); assert.equal(s.pool.cash, returned);
});
test('400 random runs: every promise is paid, money adds up, no bill is overpaid', () => {
  let paid = 0, late = 0, parts = 0, closed = 0;
  for (let t = 0; t < 400; t++) {
    st.reset(); const s = st.state();
    for (let i = 0; i < 25; i++) { const id = ids[Math.floor(rnd() * 8)], v = st.bill(id), x = rnd(); if (x < .35) give(id, Math.max(1, Math.round(rnd() * v.gap)), rnd()); else { const e = st.nextEvent(id) || { day: v.day + 3 }; st.advance(id, e.day, rnd()); } }
    for (const id of ids) { const v = st.bill(id), sum = v.lines.reduce((a, l) => a + l.paid, 0); assert.ok(v.raised <= v.total + .001 && v.gap >= -.001); assert.ok(Math.abs(sum - v.raised) < .02, `${id} lines ${sum} raised ${v.raised}`); v.lines.forEach((l) => assert.ok(l.paid <= l.rm + .001)); if (v.settled && !v.full && v.day >= v.ends) { closed++; assert.ok(v.settled.closed, `${id} never closed`); } if (v.settled && v.part && !s.died[id]) { parts++; assert.ok(v.raised >= Math.min(v.total, st.FIRST()) - .001, `first part of ${id} not paid in run ${t}`); } if (v.settled && v.promised) { paid++; assert.ok(v.full, `promise to ${id} broken in run ${t}`); } }
    const out = Object.values(s.settled).reduce((a, x) => a + x.pool - (x.closed?.returned || 0), 0); assert.ok(Math.abs(SEED_POOL.cash + SEED_POOL.inflow * s.today - out - (s.pool.cash - (s.pool.owes || 0))) < .02, `run ${t}`); for (const v of st.bills()) assert.ok(v.day < v.due || v.full || v.settled, `${v.id} is past its due date and still open`); assert.ok(s.pool.cash >= -.001); late += Object.values(s.settled).filter((x) => x.short).length;
  }
  assert.ok(paid > 300, `${paid} promises tested`); assert.ok(parts > 5, `${parts} first parts tested`); assert.ok(closed > 50, `${closed} closed bills tested`); console.log(`${paid} promises, ${late} paid late`); assert.ok(late / paid < .05, `${late} of ${paid} late`);
});
test('a link can add drawings but never money, a stamp, a day or ink on my own mark', () => {
  st.reset(); st.sign('kopi', { s: [[[200, 330], [210, 330]]] }); const mine = st.myMark('kopi').id, money = () => JSON.stringify([st.state().pool, st.state().payments, st.state().promised, st.state().settled, st.state().today, st.state().ledger, st.state().site]), before = money();
  st.addFriends('kopi', [{ id: mine, t: 'x', a: 1, ink: true, paid: true }, { id: 'frien', t: 'hi', a: 1, ink: true }]); assert.equal(money(), before); assert.equal(st.myMark('kopi').ink, false); assert.equal(st.marks('kopi').length, 4);
});
test('ink comes from paying, once, and the sponsor pays at most once per cone', () => {
  st.reset(); st.sign('kopi', { s: [[[200, 330], [210, 330]]] }); const g = st.checkHand('kopi', [[[200, 330, 5], [210, 330, 5]]], 0); assert.equal(g.held, true, 'an instant line is not a hand'); assert.equal(st.state().site, 0); assert.equal(st.checkHand('kopi', [], 0).repeat, true);
  assert.equal(give('kopi', 5).ok, true); assert.equal(st.myMark('kopi').ink, true);
});
test('when an animal dies nobody is asked for money, and the pool keeps its promise on the due date', () => {
  st.reset(); st.advance('kopi', 2, .5); const cash = st.state().pool.cash, gap = st.bill('kopi').gap, need = Math.max(...st.poolHealth().need); st.died('kopi'); let v = st.bill('kopi'); assert.deepEqual([v.stage, v.full, v.settled, v.gap], ['died', false, null, gap]); assert.equal(st.state().pool.cash, cash); // nothing leaves the pool that day
  assert.ok(Math.max(...st.poolHealth().need) > need); assert.ok(st.poolHealth().promised.some((x) => x.id === 'kopi')); // no gifts are coming, so the pool now keeps all of it ready
  assert.equal(give('kopi', 5).ok, false); assert.equal(st.nextEvent('kopi'), null); assert.equal(st.advance('kopi', 20), null);
  st.advance('tok', st.bill('tok').day + v.due - v.day - 1, .5); assert.equal(st.bill('kopi').gap, gap); st.advance('tok', st.bill('tok').day + 1, .5); v = st.bill('kopi'); assert.deepEqual([v.full, v.settled.pool, v.settled.short], [true, gap, undefined]);
});
test('real days move every animal, the pool and the calendar, from your first mark on', () => {
  st.reset(); st.sign('kopi', { t: 'Ravi', a: 3 }); const back = (d) => { const s = JSON.parse(localStorage.m['cukup-demo-v6']); s.began -= d * 864e5; localStorage.m['cukup-demo-v6'] = JSON.stringify(s); st.load(); }; back(4); assert.deepEqual([st.bill('kopi').day, st.bill('bolt').day, st.today()], [4, 4, 4]); assert.equal(st.news()[0].what, 'word'); assert.match(st.state().ledger.find((l) => /Monthly plans, days/.test(l.t)).t, /days 1 to 4/); back(1); assert.equal(st.today(), 5);
  st.advance('kopi', 10); back(1); assert.equal(st.today(), 11); // after a jump, real days go on from there
});
test('an animal that dies before the yes: the work already done is paid first, the rest joins the pool', () => {
  st.reset(); const cash = st.state().pool.cash, v = st.bill('milo'); assert.equal(v.promised, false); st.died('milo'); const x = st.bill('milo').settled; assert.deepEqual([x.work, x.gave, x.unpaid, x.returned], [190, 190, 0, v.raised - 190]); assert.ok(Math.abs(st.state().pool.cash - cash - (v.raised - 190)) < .01); assert.equal(give('milo', 5).ok, false);
  const again = st.state().pool.cash; st.died('milo'); assert.equal(st.state().pool.cash, again); assert.equal(st.bill('milo').stage, 'died');
});
test('a gift to the pool is spent on nobody and can start a clinic', () => {
  st.reset(); const cash = st.state().pool.cash, inflow = st.state().pool.inflow, r = st.givePool(20); assert.deepEqual(r.added, ['nenek']); assert.ok(Math.abs(st.state().pool.cash - cash - 19.8) < .01); assert.equal(st.state().pool.inflow, inflow); assert.equal(st.givePool(7).ok, false);
  st.reset(); assert.equal(st.startPlan(20).ok, true); st.stopPlan(); assert.ok(Math.abs(st.state().pool.inflow - inflow) < 1e-9);
});
test('hidden and rude writing stays off the cone and out of links', () => {
  st.reset(); st.addFriends('kopi', [{ id: 'aaaa', t: 'Mei', a: 3, ink: true }, { id: 'bbbb', t: 'b0doh', a: 4, ink: true }, { id: 'cccc', t: 'anjing baik', a: 5, ink: true }]);
  assert.deepEqual(st.others('kopi').map((m) => m.id), ['aaaa', 'cccc']); st.hideMark('kopi', 'aaaa'); st.addFriends('kopi', [{ id: 'aaaa', t: 'Mei', a: 3, ink: true }]); assert.deepEqual(st.others('kopi').map((m) => m.id), ['cccc']);
  assert.equal(st.rescuerWord('kopi', 'bodoh babi'), false); assert.equal(st.rescuerWord('kopi', 'ate a sock'), true); assert.equal(st.dayOf('kopi'), 0); for (const ok of ['Dickson', 'shih tzu', 'sialan?', 'Assam', 'good boy']) assert.equal(rude(ok), false, ok); for (const no of ['F u c k', 'sh1t', 'BABI!', 'pukimak kau']) assert.equal(rude(no), true, no);
});
test('every price on the demo bills passes the price check, and the worst case is honest', () => {
  st.reset(); for (const b of SEED_BILLS) for (const [item, rm] of b.lines) assert.equal(priceCheck(item, rm).flag, false, `${b.pet.name}: ${item}`);
  const h = st.poolHealth(); assert.ok(Math.abs(h.worst - (h.promisedRm - h.cash - h.inflow * Math.max(...h.promised.map((v) => v.days_left)))) < .01 || h.worst > 0); assert.equal(Math.round(h.worst), 70, 'RM1,775 owed by day 20, less RM1,205 in hand and 20 days of RM25');
});
const ROOM = (o = {}) => ({ bill: null, care: null, removed: [], marks: [], gifts: [], ...o }), MARK = (id, o = {}) => ({ id, t: 'Mei', a: 4, ink: true, ...o });
test('friends on one cone: gifts add up once, never past the bill, and what is over joins the pool', () => {
  st.reset(); st.setRoom('kopi', 'abcdefabcdef'); give('kopi', 300);
  let r = st.takeRoom('kopi', ROOM({ marks: [MARK('mmmmm')], gifts: [['aaaaa', [[1, 50]]]] })); assert.deepEqual([r.added, r.rm, st.bill('kopi').gap], [['mmmmm'], 50, 40]); r = st.takeRoom('kopi', ROOM({ marks: [MARK('mmmmm')], gifts: [['aaaaa', [[1, 50]]]] })); assert.deepEqual([r.added, r.rm], [[], 0]);
  const cash = st.poolHealth().cash; r = st.takeRoom('kopi', ROOM({ marks: [MARK('mmmmm')], gifts: [['aaaaa', [[1, 50]]], ['bbbbb', [[1, 60]]]] })); assert.deepEqual([r.rm, r.over, st.poolHealth().cash], [60, 20, cash + 20]); const v = st.bill('kopi'); assert.deepEqual([v.raised, v.gap, v.full], [v.total, 0, true]); assert.equal(give('kopi', 5).ok, false); assert.ok(v.lines.every((l) => l.paid <= l.rm));
  r = st.takeRoom('kopi', ROOM({ marks: [MARK('mmmmm')], gifts: [['aaaaa', [[1, 50]]], ['bbbbb', [[1, 60]]], [st.myTag(), [[0, 300]]]] })); assert.deepEqual([r.rm, r.over, st.poolHealth().cash], [0, 0, cash + 20]); // counted once, and your own gift is never counted as a friend's
  st.reset(); st.setRoom('kopi', 'abcdefabcdef'); st.takeRoom('kopi', ROOM({ marks: [MARK('qqqqq')] })); assert.equal(st.crew('kopi'), 1); assert.deepEqual(st.takeRoom('kopi', ROOM()).gone, ['qqqqq']); assert.equal(st.crew('kopi'), 0); // rubbed out by its writer
  st.takeRoom('kopi', ROOM({ marks: [MARK('rrrrr', { t: 'b0doh' })] })); assert.equal(st.crew('kopi'), 0);
});
test('what the rescuer reports reaches everyone: the day, a word, a removal, a death', () => {
  const care = (o) => ({ day: 0, came: 0, yes: true, start: 0, words: [], died: false, ...o }); st.reset(); st.setRoom('kopi', 'abcdefabcdef'); st.sign('kopi', { t: 'Ravi', a: 3 }); const mine = st.myMark('kopi').id;
  let r = st.takeRoom('kopi', ROOM({ care: care({ day: 4, came: 70 }), marks: [MARK('mmmmm')] })); assert.deepEqual([r.moved, st.dayOf('kopi'), st.bill('kopi').raised], [true, 4, 70]); assert.ok(st.marks('kopi').some((m) => m.t === 'ate a shoe')); assert.equal(st.takeRoom('kopi', ROOM({ care: care({ day: 4, came: 70 }), marks: [MARK('mmmmm')] })).moved, false);
  st.takeRoom('kopi', ROOM({ care: care({ day: 4, came: 70, words: [['two shoes', 2], ['and a sock', 4]] }), marks: [MARK('mmmmm')] })); assert.ok(st.marks('kopi').some((m) => m.t === 'two shoes')); assert.ok(st.marks('kopi').some((m) => m.t === 'and a sock')); assert.ok(!st.marks('kopi').some((m) => m.t === 'ate a shoe')); assert.deepEqual(st.diary('kopi').filter((e) => e.what === 'word').map((e) => [e.day, e.t]), [[2, 'two shoes'], [4, 'and a sock']]);
  r = st.takeRoom('kopi', ROOM({ care: care({ day: 4, came: 70 }), removed: ['mmmmm', mine], marks: [] })); assert.equal(st.crew('kopi'), 0); assert.equal(st.myMark('kopi'), null); st.addFriends('kopi', [MARK('mmmmm')]); assert.equal(st.crew('kopi'), 0); // an old link cannot bring it back
  r = st.takeRoom('kopi', ROOM({ care: care({ day: 4, died: true }) })); assert.deepEqual([r.moved, st.bill('kopi').stage], [true, 'died']);
  st.reset(); st.openRoom('kopi', 'abcdefabcdef'); st.takeRoom('kopi', ROOM({ care: care({ day: 9, died: true }) })); assert.equal(st.bill('kopi').stage, 'on'); // nobody reports for the rescuer's own browser
});
test('a posted bill reaches a friend whole, without its photo, and wears its cone', () => {
  st.reset(); const b = { kind: 'sterilisation', clinic: 'Vet Kecil Shah Alam', invoice: 'VK-9', rescuer: 'Sara', followers: 40, due: 14, story: 'Found by the road and now ready for her operation.', lines: [['Consultation', 50], ['Spay or neuter', 120]], photo: 'data:image/jpeg;base64,AAAA', cone: { off: 10, word: 'be nice', vet: '10 days' },
    pet: { name: 'Bobo', species: 'cat', age: 12, gender: 2, mixed: true, size: 2, fur: 1, vaccinated: 3, dewormed: 3, sterilized: 3, health: 1, photos: 3, listings: 1, fee: 0, coat: 'tabby' } };
  const { id } = st.publish(b); assert.match(id, /^p-[0-9A-Za-z]{5}$/); assert.equal(st.bill(id).stage, 'soon'); assert.deepEqual(st.diary(id).map((x) => x.what), ['on', 'off', 'due']); const out = st.travels(id); assert.ok(!JSON.stringify(out).includes('base64')); assert.equal(st.travels('kopi'), null);
  st.reset(); st.setRoom(id, 'abcdefabcdef'); const r = st.takeRoom(id, ROOM({ bill: JSON.parse(JSON.stringify(out)), care: { day: 1, came: 0, yes: true, start: 1, words: [], died: false }, marks: [MARK('mmmmm')], gifts: [['aaaaa', [[1, 10]]]] })), v = st.bill(id); assert.ok(r.moved); assert.deepEqual([v.pet.name, v.total, v.gap, v.stage, st.crew(id)], ['Bobo', 170, 160, 'on', 1]);
  for (const bad of [{ ...out, id: 'kopi' }, { ...out, lines: [] }, { ...out, pet: { ...out.pet, name: 'bodoh' } }, { ...out, clinic: 5 }, 'x']) { st.reset(); st.setRoom(id, 'abcdefabcdef'); st.takeRoom(id, ROOM({ bill: bad })); assert.equal(st.bill(id), null); }
});
test('what the room has not confirmed is kept until it has', () => {
  st.reset(); st.setRoom('kopi', 'abcdefabcdef'); const a = st.owe('kopi', ['aaaaa'], []), b = st.owe('kopi', [], ['bbbbb']); st.sent('kopi', a); assert.deepEqual([st.owed('kopi').gone, st.owed('kopi').remove], [['aaaaa'], ['bbbbb']]); st.sent('kopi', b); assert.equal(st.owed('kopi'), null);
});
test('a waiting bill says how far it is from its yes, and that much is enough', () => {
  st.reset(); const id = 'nenek', x = st.needs(id); assert.ok(x > 0 && x % 10 === 0); st.state().pool.cash += x - 10; assert.ok(!st.runPool().includes(id)); st.state().pool.cash += 10; assert.ok(st.runPool().includes(id));
  st.reset(); assert.ok(st.ceiling() >= 50 && st.ceiling(5000) > st.ceiling(1000) && st.ceiling(1000) > st.ceiling());
});

test('a bill that fills without a promise starts treatment the day after, never in the past', () => {
  st.reset(); st.advance('milo', 5, .99); give('milo', st.bill('milo').gap); let v = st.bill('milo'); assert.deepEqual([v.full, st.onPromise('milo'), v.stage, st.diary('milo')[0].what === 'on' || st.diary('milo').some((e) => e.what === 'on' && e.day === 6)], [true, false, 'soon', true]);
  st.advance('milo', 6); assert.equal(st.bill('milo').stage, 'on'); st.advance('milo', 18); assert.equal(st.bill('milo').stage, 'off');
  for (const u of [0, .3, .6, .9]) { st.reset(); let yes = null; for (let d = 1; d <= 9; d++) { st.advance('milo', d, u); v = st.bill('milo'); if (yes === null && (v.full || v.promised)) { yes = d; assert.equal(v.stage, 'soon'); assert.equal(st.diary('milo').find((e) => e.what === 'on').day, d + 1); } else assert.equal(v.stage, yes === null ? 'waiting' : 'on', `${u} day ${d}`); } }
  st.reset(); for (let d = 1; d <= 9 && !st.bill('milo').full; d++) st.advance('milo', d, 0); if (st.bill('milo').full && st.bill('milo').stage === 'soon') { const cash = st.state().pool.cash, raised = st.bill('milo').raised; st.died('milo'); assert.ok(Math.abs(st.state().pool.cash - cash - raised) < .01); } // paid but not started: the money goes on
});
test('everyone who shares a bill sees the same lines paid', () => {
  st.reset(); st.setRoom('kopi', 'abcdefabcdef'); st.pay({ id: 'a', billId: 'kopi', line: 3, rm: 25 }); st.takeRoom('kopi', ROOM({ gifts: [['bbbbb', [[0, 10], [3, 5]]]] })); const mine = st.bill('kopi').lines.map((l) => l.paid);
  st.reset(); st.setRoom('kopi', 'abcdefabcdef'); st.pay({ id: 'b', billId: 'kopi', line: 0, rm: 10 }); st.pay({ id: 'c', billId: 'kopi', line: 3, rm: 5 }); st.takeRoom('kopi', ROOM({ gifts: [['aaaaa', [[3, 25]]]] })); assert.deepEqual(st.bill('kopi').lines.map((l) => l.paid), mine); assert.deepEqual(mine, [15, 0, 0, 25]);
});
test('friends can bring a waiting bill to its yes together, and the rescuer\'s side tells everyone', () => {
  st.reset(); const need = st.ownYes('milo'); assert.ok(need > 0 && need % 5 === 0 && need < st.bill('milo').gap, `${need}`); assert.ok(st.whatIfGift('milo', need).includes('milo')); assert.ok(!st.whatIfGift('milo', need - 5).includes('milo')); assert.equal(st.ownYes('kopi'), null);
  st.openRoom('milo', 'abcdefabcdef'); const out = st.takeRoom('milo', ROOM({ gifts: [['aaaaa', [[2, need]]]] })); assert.ok(out.moved && st.bill('milo').promised); assert.equal(st.bill('milo').stage, 'soon'); assert.ok(st.owed('milo')); const care = st.careOf('milo'); assert.deepEqual([care.yes, care.start], [true, 1]);
  st.reset(); st.setRoom('milo', 'abcdefabcdef'); st.takeRoom('milo', ROOM({ care, gifts: [] })); assert.deepEqual([st.bill('milo').promised, st.bill('milo').stage], [true, 'soon']);
});
test('a bill due in under ten days counts on less from strangers', () => {
  const f = (due) => st.crowdOf({ total: 300, raised: 0, gifts: 0, last3: 0, elapsed: 0, days_left: due, followers: 40, photos: 3, is_cat: 0, age: 6, kind: 'surgery' }); assert.ok(f(1).expected < f(10).expected * .15 && f(5).expected < f(10).expected * .7); for (const d of [1, 3, 6, 10, 20]) { const c = f(d); assert.ok(c.variance >= 0 && c.shortfall <= 300 && c.curve.every((p, k) => p >= 0 && p <= 1)); }
});
test('your writing that the rescuer took off, or that found no room, is told to you', () => {
  st.reset(); st.setRoom('kopi', 'abcdefabcdef'); st.sign('kopi', { t: 'Ravi', a: 3 }); const id = st.myMark('kopi').id; st.takeRoom('kopi', ROOM({ left: [id] })); assert.equal(st.state().left.kopi, true); assert.equal(st.takeRoom('kopi', ROOM({ removed: [id] })).took, true); assert.equal(st.state().took.kopi, true); st.sign('kopi', { t: 'Ravi', a: 3 }); assert.equal(st.state().took.kopi, undefined);
});
test('phone and account numbers, links and insults stay off the cone and off a posted bill', () => {
  for (const t of ['TNG 0123456789', '012-345 6789', 'wa.me/60123456', '@kopi_gg', 'maybank', 'cibai', 'mampus', 'kill it']) { assert.equal(unkind(t), true, t); st.reset(); st.addFriends('kopi', [{ id: 'aaaaa', t, a: 3, ink: true }]); assert.equal(st.crew('kopi'), 0, t); }
  for (const t of ['Ravi 2026', 'ate a shoe', '10 days', 'door 4 me 0', 'skill item']) assert.equal(unkind(t), false, t);
});
test('an animal that cannot wait goes first in the queue, and a bill that does not fit lets a smaller one ahead', () => {
  st.reset(); assert.deepEqual(st.poolHealth().waiting.map((v) => v.id), ['milo', 'nenek']); assert.ok(st.whatIfGift('kopi', 10).includes('nenek') && !st.whatIfGift('kopi', 10).includes('milo'));
  const b = { kind: 'checkup', clinic: 'Vet Kecil Shah Alam', invoice: 'VK-7', rescuer: 'Sara', followers: 40, due: 14, story: 'Two of them, found on the same morning by the canal.', lines: [['Consultation', 700]], cone: null, review: 'x', checker: 'clinic', pet: { name: 'A', species: 'dog', age: 6, gender: 1, mixed: true, size: 2, fur: 1, vaccinated: 3, dewormed: 3, sterilized: 3, health: 1, photos: 3, listings: 1, fee: 0, coat: 'brown' } };
  const calm = st.publish(b).id, now = st.publish({ ...b, invoice: 'VK-8' }).id; st.approve(calm); st.approve(now, true); const q = st.poolHealth().waiting.map((v) => v.id); assert.ok(q.indexOf(now) < q.indexOf(calm), q.join()); assert.equal(q.at(-1), calm); assert.equal(st.travels(now).urgent, true);
});
test('the pool page shows the clinics that really have their yes', () => {
  for (const give of [[], [['kopi', 10]], [['milo', 80]], [['bolt', 60]]]) { st.reset(); for (const [id, rm] of give) st.pay({ id: st.newPaymentId(), billId: id, line: 2, rm }); assert.deepEqual([...st.compare().with].sort(), [...st.state().promised].filter((id) => !st.bill(id).full).sort()); }
});
test('everyone on a cone gets another colour while there are colours left', () => {
  st.reset(); st.addFriends('kopi', ['aaaaa', 'bbbbc'].map((id) => ({ id, t: 'Mei', a: 3, ink: true }))); const had = st.marks('kopi').map(st.inkOf); for (let i = 0; i < 20; i++) { st.unsign('kopi'); st.sign('kopi', { t: 'Ravi', a: 5 }); assert.ok(!had.includes(st.inkOf(st.myMark('kopi')))); }
});
test('starting over clears the demo but not your say over a cone you passed on', () => {
  st.reset(); st.openRoom('kopi', 'abcdefabcdef'); const key = st.myKey(), tag = st.myTag(); st.pay({ id: 'z', billId: 'kopi', line: 1, rm: 10 }); st.reset(); assert.equal(st.myKey(), key); assert.notEqual(st.myTag(), tag); assert.equal(st.state().payments.length, 0); st.setRoom('kopi', 'abcdefabcdef'); assert.ok(st.speaksFor('kopi'));
  st.takeRoom('kopi', ROOM({ care: { day: 4, came: 30, yes: true, start: 0, words: [], died: false } })); assert.equal(st.dayOf('kopi'), 4); st.takeRoom('kopi', ROOM({ care: { day: 9, came: 30, yes: true, start: 0, words: [], died: false } })); assert.equal(st.dayOf('kopi'), 4); // it catches up once, then it speaks again
});
test('the people of one cone can follow each other to the next', () => {
  st.reset(); st.setRoom('kopi', 'abcdefabcdef'); const out = st.takeRoom('kopi', ROOM({ next: { animal: 'oyen', room: 'ghijklghijkl' } })); assert.equal(out.next, true); assert.deepEqual(st.state().next.kopi, { animal: 'oyen', room: 'ghijklghijkl' }); assert.equal(st.takeRoom('kopi', ROOM({ next: { animal: 'oyen', room: 'ghijklghijkl' } })).next, undefined); assert.equal(st.takeRoom('kopi', ROOM({ next: { animal: 'kopi', room: 'zzzzzzzzzzzz' } })).next, undefined);
});
test('the rescuer writes up to three words, on the day they really come, and none is lost', () => {
  st.reset(); assert.ok(st.rescuerWord('kopi', 'ate a shoe')); st.advance('kopi', 2); assert.ok(st.rescuerWord('kopi', 'ate a sock')); assert.deepEqual(st.diary('kopi').filter((e) => e.what === 'word').map((e) => [e.day, e.t]), [[0, 'ate a shoe'], [2, 'ate a sock']]);
  st.advance('kopi', 6); assert.equal(st.marks('kopi').filter((m) => m.id.startsWith('lkopi')).length, 2); assert.ok(st.rescuerWord('kopi', 'sorry')); assert.equal(st.rescuerWord('kopi', 'once more'), false); assert.equal(st.wordsLeft('kopi'), 0);
  st.reset(); st.advance('kopi', 4); assert.equal(st.marks('kopi').at(-1).t, 'ate a shoe'); st.rescuerWord('kopi', 'ate a sock'); assert.deepEqual(st.marks('kopi').filter((m) => m.id.startsWith('lkopi')).map((m) => m.t), ['ate a shoe', 'ate a sock']);
});
test('new animals come in on later days, and a friend who is behind can still open their link', () => {
  st.reset(); assert.equal(st.bill('satay'), null); st.advance('kopi', 5); assert.deepEqual([st.bill('teh').day, st.bill('satay').day, st.bill('satay').days_left], [3, 0, 14]); assert.equal(st.bill('kuih'), null);
  st.reset(); st.arriveAt('satay'); assert.deepEqual([st.today(), st.bill('satay').day], [5, 0]); st.arriveAt('kopi'); assert.equal(st.today(), 5);
  let open = 0; for (let t = 0; t < 40; t++) { st.reset(); st.advance('kopi', 14, rnd); open += st.bills().filter((v) => !v.full && !v.settled).length; } assert.ok(open / 40 > 2, `${open / 40} bills open after two weeks`);
});
test('a monthly giver comes back to what the pool did', () => {
  st.reset(); st.startPlan(20); assert.deepEqual([st.sincePlan().days, st.sincePlan().yes], [0, []]); st.advance('kopi', 6, rnd); const x = st.sincePlan(true); assert.equal(x.days, 6); assert.ok(x.yes.includes('teh'), x.yes.join()); st.planSeen(); assert.deepEqual(st.sincePlan(true).yes, []); assert.ok(st.sincePlan().yes.length);
});
test('what a bill is for is read from its lines, the same way for every demo bill', () => {
  for (const b of SEED_BILLS) assert.equal(kindOf(b.lines.map((l) => l[0])), b.kind, b.id); assert.equal(kindOf(['Consultation', OTHER]), 'illness'); assert.equal(kindOf(['Spay or neuter', 'Fracture surgery']), 'surgery');
});
test('what the app says about gifts to the pool and small gifts is what the notebook measured', () => {
  const x = JSON.parse(readFileSync(new URL('../app/models/metrics.json', import.meta.url))), at = (n) => x.gift_test.table.find((r) => r.place.startsWith(n))['saved per 100 bills'], times = (at('Straight') - at('No extra')) / (at('Ours') - at('No extra')); assert.ok(times > 1.7 && times < 2, `${times}`); assert.equal(Math.round(1 / x.gift_often.RM20_or_less.mornings_with_such_a_gift), 8);
});
test('a posted animal that dies with no gifts: the pool pays the work done if it can, and says what is left if it cannot', () => {
  const b = { kind: 'surgery', clinic: 'Vet Kecil Shah Alam', invoice: 'VK-9', rescuer: 'Sara', followers: 40, due: 14, story: 'Hit by a car near the market and taken in by us today.', lines: [['Consultation', 50], ['X-ray', 140], ['Surgery', 2400]], cone: null,
    pet: { name: 'Bobo', species: 'cat', age: 12, gender: 2, mixed: true, size: 2, fur: 1, vaccinated: 3, dewormed: 3, sterilized: 3, health: 1, photos: 3, listings: 1, fee: 0, coat: 'tabby' } };
  for (const empty of [false, true]) { st.reset(); const { id } = st.publish(b); if (empty) st.state().pool.cash = 100; const cash = st.state().pool.cash; assert.equal(st.bill(id).promised, false); st.died(id); const x = st.bill(id).settled; assert.deepEqual([x.work, x.gave, x.returned, x.paid + x.unpaid], [190, 0, 0, 190]); assert.equal(st.state().pool.cash, cash - x.paid); assert.equal(empty ? x.unpaid : x.unpaid <= 190, empty ? 190 : true); assert.ok(st.state().pool.cash >= 0); }
});
test('every new word from the rescuer can be answered once, in ink, and people are counted once', () => {
  st.reset(); st.sign('kopi', { t: 'Ravi', a: 3 }); assert.equal(st.canAnswer('kopi'), false); give('kopi', 10); st.setInk('kopi'); assert.equal(st.canAnswer('kopi'), false); st.advance('kopi', 4, .5); assert.equal(st.canAnswer('kopi'), true);
  st.sign('kopi', { t: 'my shoe!', a: 1 }); st.setInk('kopi'); assert.equal(st.state().marks.kopi.filter((m) => st.isMine(m)).length, 2); assert.equal(st.myMark('kopi').t, 'my shoe!'); assert.equal(st.crew('kopi'), 1); assert.equal(st.canAnswer('kopi'), false); assert.ok(st.rescuerWord('kopi', 'ate a sock')); assert.equal(st.canAnswer('kopi'), true); st.advance('kopi', 10, .5); assert.equal(st.canAnswer('kopi'), false);
  st.reset(); st.sign('kopi', { t: 'Ravi', a: 3 }); st.advance('kopi', 4, .5); assert.equal(st.canAnswer('kopi'), false); st.sign('kopi', { t: 'Ravi 2', a: 3 }); assert.equal(st.state().marks.kopi.filter((m) => st.isMine(m)).length, 1); // still in pencil: drawing again replaces it
});
test('two people draw in the same place at the same moment: the later drawing goes beside the first and keeps its shape', () => {
  const S1 = () => along('Mei', Math.PI, 27).map((s) => s.map((p) => [...p])), long = (s) => s.flat().slice(1).reduce((a, p, i) => a + Math.hypot(p[0] - s.flat()[i][0], p[1] - s.flat()[i][1]), 0); st.reset(); st.setRoom('kopi', 'abcdefabcdef'); st.sign('kopi', { s: S1() }); const me = st.myMark('kopi').id, wire = () => ({ ...st.myMark('kopi') }), theirs = { id: 'mmmmm', s: along('Lim', Math.PI, 27), ink: true };
  let r = st.takeRoom('kopi', ROOM({ marks: [wire(), theirs] })); assert.equal(r.shifted, undefined, 'I was first'); st.reset(); st.setRoom('kopi', 'abcdefabcdef'); st.sign('kopi', { s: S1() }); const id = st.myMark('kopi').id;
  r = st.takeRoom('kopi', ROOM({ marks: [theirs, wire()] })); assert.equal(r.shifted, id); const m = st.myMark('kopi'); assert.equal(collides(m, st.marks('kopi').filter((x) => x.id !== id)), false); assert.ok(Math.abs(long(m.s) - long(S1())) < .5, 'same shape'); assert.ok(st.owed('kopi'), 'the others hear it');
  const at = JSON.stringify(m.s); r = st.takeRoom('kopi', ROOM({ marks: [theirs, wire()] })); assert.equal(r.shifted, undefined); assert.equal(JSON.stringify(st.myMark('kopi').s), at, 'it moves once'); assert.notEqual(me, id);
  st.reset(); st.setRoom('kopi', 'abcdefabcdef'); st.takeRoom('kopi', ROOM({ marks: [theirs] })); st.sign('kopi', { s: S1() }, performance.now() + 5); assert.equal(JSON.stringify(st.myMark('kopi').s), JSON.stringify(S1()), 'whoever sees the writing may write over it'); st.sign('kopi', { s: S1() }, 0); assert.equal(collides(st.myMark('kopi'), [theirs]), false, 'it arrived while the finger was down');
});
test('the rescuer\'s word gives way to a drawing that was already under way, and everybody sees it in the same place', () => {
  st.reset(); st.setRoom('kopi', 'abcdefabcdef'); st.state().owns.kopi = 'abcdefabcdef'; st.advance('kopi', 4, .5); const w = { ...st.state().words.kopi[0] }, theirs = { id: 'mmmmm', s: along('Mei', w.a, 27), ink: true }; assert.equal(collides({ id: '', ...w }, [theirs]), true);
  const r = st.takeRoom('kopi', ROOM({ marks: [theirs], care: { day: 4, came: 0, yes: true, start: null, words: st.careOf('kopi').words, died: false } })), now = st.state().words.kopi[0]; assert.equal(r.reseated, true); assert.equal(collides({ id: '', ...now }, [theirs]), false); const sent = st.careOf('kopi'); assert.deepEqual(sent.words[0].slice(0, 2), ['ate a shoe', 4]);
  st.reset(); st.setRoom('kopi', 'abcdefabcdef'); st.takeRoom('kopi', ROOM({ marks: [theirs], care: { ...sent } })); const there = st.state().words.kopi[0]; assert.ok(Math.abs(there.a - now.a) < .001 && there.z === now.z && Math.abs(there.r - now.r) < .001, 'the friend sees it there too');
});
test('the next cone is the same on two phones, whatever each of them did before', () => { assert.equal(new Set(st.conesInOrder).size, st.conesInOrder.length); assert.deepEqual(st.conesInOrder.slice(0, 6), ['dua', 'susu', 'tok', 'bolt', 'oyen', 'kopi']); });
test('a friend who redraws, a friend in the same place, a full bill', () => {
  st.reset(); st.setRoom('kopi', 'abcdefabcdef'); st.sign('kopi', { t: 'Ravi', a: 3, z: 25, r: 142 }); const me = st.myMark('kopi').id, wire = () => ({ ...st.myMark('kopi') });
  let r = st.takeRoom('kopi', ROOM({ marks: [MARK('mmmmm', { a: 5, z: 20, r: 142 }), wire()] })); assert.deepEqual([r.added, r.changed, r.shifted], [['mmmmm'], [], undefined]); r = st.takeRoom('kopi', ROOM({ marks: [MARK('mmmmm', { t: 'Mei Ling', a: 5, z: 20, r: 142 }), wire()] })); assert.deepEqual([r.added, r.changed], [[], ['mmmmm']]); assert.equal(st.marks('kopi').find((m) => m.id === 'mmmmm').t, 'Mei Ling');
  r = st.takeRoom('kopi', ROOM({ marks: [MARK('mmmmm', { t: 'Mei Ling', a: 5, z: 20, r: 142 }), MARK('ooooo', { a: 3, z: 25, r: 142 }), wire()] })); assert.equal(r.shifted, me); assert.ok(Math.abs(st.myMark('kopi').a - 3) > .05 || st.myMark('kopi').r !== 142); assert.ok(st.owed('kopi')); // I came second, so I move and tell the others
  const at = st.myMark('kopi').a; r = st.takeRoom('kopi', ROOM({ marks: [wire(), MARK('ooooo', { a: at, z: 25, r: st.myMark('kopi').r })] })); assert.equal(r.shifted, undefined); assert.equal(st.myMark('kopi').a, at); // I came first, so I stay
  assert.equal(st.myMark('kopi').ink, false); r = st.takeRoom('kopi', ROOM({ marks: [wire()], gifts: [['mmmmm', [[0, 60], [1, 110], [2, 180], [3, 40]]]] })); assert.equal(st.bill('kopi').full, true); assert.equal(r.allInk, true); assert.equal(st.myMark('kopi').ink, true);
});
test('the pool says how much of a bill it can carry today', () => {
  st.reset(); const v = st.bill('milo'), c = st.carries('milo'); assert.ok(c > 0 && c < v.crowd.shortfall, `${c} of ${v.crowd.shortfall}`); give('milo', 80); assert.equal(st.bill('milo').promised, true); assert.equal(st.carries('milo'), 0);
});

