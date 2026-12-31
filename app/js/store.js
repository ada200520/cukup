// All state lives in this browser. When you pass a cone on, its writing and what you gave (simulated) also go to the room its link opens. Nothing else leaves.
import { SEED_BILLS, SEED_POOL, SEED_LEDGER, SEED_PROMISED, SPONSOR } from './data.js';
import { careForecast, crowdForecast, firstPartGap, underwrite, withoutForecast, canFinish, guardScore, handFeatures, tidyHand, models } from './models.js';
import { merge, newId, strokesOf, seat, slideTo, collides, unkind, doodle } from './cone.js';
import { cleanBill } from './posted.js';

const KEY = 'cukup-demo-v6';
const fresh = () => ({ payments: [], posted: [], promised: [...SEED_PROMISED], parts: {}, settled: {}, pool: { ...SEED_POOL }, ledger: SEED_LEDGER.map((x) => ({ ...x })), plan: null,
  marks: {}, mine: [], hidden: {}, site: 0, today: 0, from: 0, began: null, since: {}, words: {}, yes: {}, start: {}, helped: [], took: {}, left: {}, pics: {}, rooms: {}, owns: {}, unsent: {}, over: {}, friends: {}, fresh: {}, next: {}, behind: [], key: '', tag: '', drawn: {}, strangers: {}, died: {}, seen: {}, booted: false });
let S = fresh();
let memoryOnly = false;
export const state = () => S;
export const storageBlocked = () => memoryOnly;

export function load() {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) { const o = JSON.parse(raw); if (o && Array.isArray(o.payments) && Array.isArray(o.mine) && o.pool && o.marks) S = { ...fresh(), ...o }; }
  } catch { S = fresh(); }
  if (!S.booted) { runPool(); S.booted = true; save(); }
  realDays();
}
function save() {
  try { localStorage.setItem(KEY, JSON.stringify(S)); memoryOnly = false; } catch { memoryOnly = true; }
}
// Your secret key and the cones you speak for stay, so you can still take writing off a cone you passed on.
export function reset() { const { key, owns } = S; S = { ...fresh(), key, owns, behind: Object.keys(owns) }; runPool(); S.booted = true; save(); }

const cents = (x) => Math.round(x * 100) / 100;
export const allBills = () => [...S.posted, ...SEED_BILLS.filter((b) => (b.on || 0) <= S.today)]; // some animals of the demo come in on a later day

// ---------- one bill, with everything the screens need ----------
export function bill(id) {
  const b = allBills().find((x) => x.id === id);
  return b ? view(b) : null;
}
export const bills = () => allBills().map(view);

const cares = new WeakMap();
function view(b) {
  const lines = b.lines.map(([item, rm]) => ({ item, rm, paid: 0, names: [] }));
  let seed = b.raised;
  for (const l of lines) { const x = Math.min(seed, l.rm); l.paid = x; seed -= x; }
  // Every gift, yours and your friends', fills the line it was given for. What does not fit there, strangers and the pool fill the bill from the top.
  // The order of the gifts does not matter, so everyone who shares a bill sees the same lines paid.
  const mine = S.payments.filter((p) => p.bill === b.id), extra = cents(mine.reduce((a, p) => a + p.rm, 0)), given = lines.map(() => 0); let rest = 0;
  for (const [i, x] of [...mine.map((p) => [p.line, p.rm]), ...Object.values(S.friends[b.id] || {}).flat()]) if (lines[i]) given[i] += x; else rest += x;
  lines.forEach((l, i) => { const x = Math.min(given[i], l.rm - l.paid); l.paid = cents(l.paid + x); rest += given[i] - x; if (mine.some((p) => p.line === i)) l.names.push('You'); });
  const total = lines.reduce((a, l) => a + l.rm, 0), set = S.settled[b.id], came = (S.strangers[b.id] || 0) + (set ? set.pool : 0), t = dayOf(b.id);
  const raised = set?.closed ? set.closed.keep : Math.min(total, cents(b.raised + extra + came + friendGifts(b.id)));
  if (set?.closed) { let k = raised; for (const l of lines) l.paid = 0; for (const l of [...lines.filter((x) => DONE_FIRST.includes(x.item)), ...lines.filter((x) => !DONE_FIRST.includes(x.item))]) { l.paid = Math.min(k, l.rm); k = cents(k - l.paid); } } // what went to the clinic, first for the work it had done
  else for (const l of lines) { const x = Math.min(rest + came, l.rm - l.paid); if (x > 0) { l.paid = cents(l.paid + x); rest -= x; } }
  const f = { total, raised, gifts: b.gifts + mine.length + Object.keys(S.friends[b.id] || {}).length, last3: b.last3 + extra + friendGifts(b.id), elapsed: b.posted + t, days_left: set ? 0 : Math.max(0, b.due - t), followers: b.followers,
    photos: b.pet.photos, is_cat: b.pet.species === 'cat' ? 1 : 0, age: b.pet.age, kind: b.kind };
  if (!cares.has(b)) cares.set(b, careForecast({ ...b.pet, story: b.story })); // the same animal, the same answer
  const care = cares.get(b), crowd = crowdOf(f);
  const gap = cents(total - raised);
  return { ...b, ...(b.photo ? { pet: { ...b.pet, photo: b.photo } } : {}), start: b.raised, extra, lines, total, raised, gap, gifts: f.gifts, recent: f.last3, care, crowd, days_left: f.days_left, full: gap <= 0, settled: set || null, late: !!set && gap > 0 && !set.closed && !S.died[b.id], ends: b.due + GRACE,
    promised: S.promised.includes(b.id), part: S.parts[b.id] !== undefined && !S.promised.includes(b.id), review: b.review || null, isLong: care.longWait >= models().pool.long_cut, day: t, came: b.on || 0, stage: stageOf(b) };
}
// The model learned from bills due in 10 to 30 days. A shorter one leaves less time for gifts, so only that share of the forecast counts and the rest is taken as missing.
// ask: only the first ringgit of what is missing, not all of it.
export function crowdOf(f, ask) {
  const c = crowdForecast(f, ask), k = Math.min(1, (f.elapsed + f.days_left) / 10); if (k >= 1 || !c.gap || f.days_left <= 0) return c;
  const shortfall = k * c.shortfall + (1 - k) * c.gap, sq = k * (c.variance + c.shortfall ** 2) + (1 - k) * c.gap ** 2;
  return { ...c, curve: c.curve.map((p) => p * k), pFull: c.pFull * k, shortfall, variance: Math.max(0, sq - shortfall ** 2), expected: c.gap - shortfall, brief: true };
}
// ---------- the room behind a passed cone ----------
export const roomOf = (id) => S.rooms[id] || null;
export function setRoom(id, room) { if (S.rooms[id] !== room) { S.rooms[id] = room; S.friends[id] = {}; delete S.unsent[id]; save(); } }
export function openRoom(id, room) { setRoom(id, room); S.owns[id] = room; save(); } // whoever passes a cone on first plays its rescuer for everyone in the room
export const speaksFor = (id) => !!S.rooms[id] && S.owns[id] === S.rooms[id];
export function myKey() { if (!S.key) { S.key = [0, 1, 2, 3].map(newId).join(''); save(); } return S.key; }
export function myTag() { if (!S.tag) { S.tag = newId(); save(); } return S.tag; }
export const conesInOrder = [...new Set([...SEED_PROMISED, ...SEED_BILLS.map((b) => b.id)])]; // the same in every browser
export const yesToday = (not) => Object.keys(S.yes).filter((x) => x !== not && S.yes[x] === S.today && S.promised.includes(x)); // who got the pool's yes since you came today
export const careOf = (id) => ({ day: dayOf(id), came: S.strangers[id] || 0, yes: S.promised.includes(id), start: S.start[id] ?? null, words: (S.words[id] || []).map((w) => [w.t, w.d, ...[w.a, w.z, w.r].map((x) => Math.round(x * 1000) / 1000)]), died: !!S.died[id] });
export const travels = (id) => cleanBill(S.posted.find((b) => b.id === id)); // a bill from the demo data is in every browser already
// What the room has not confirmed yet. It stays here until it has, over a lost connection or a closed page.
export function owe(id, gone, remove) { const o = (S.unsent[id] ??= { n: 0, gone: [], remove: [] }); o.n++; o.gone.push(...gone); o.remove.push(...remove); save(); return o.n; }
export const owed = (id) => S.unsent[id] || null;
export function sent(id, n) { if (S.unsent[id]?.n === n) { delete S.unsent[id]; save(); } }
export const myGifts = (id) => cents(S.payments.filter((p) => p.bill === id).reduce((a, p) => a + p.rm, 0));
export function myLines(id) { const by = {}; for (const p of S.payments) if (p.bill === id) by[p.line] = cents((by[p.line] || 0) + p.rm); return Object.entries(by).map(([l, rm]) => [Number(l), rm]); } // [line, ringgit]
export const friendGifts = (id) => cents(Object.values(S.friends[id] || {}).flat().reduce((a, [, rm]) => a + rm, 0));
// Takes the room as it is now. Tells what is new: writing, ink, money, and whether the animal's days moved on.
export function takeRoom(id, r) {
  const out = { added: [], inked: [], changed: [], gone: [], rm: 0, over: 0, moved: false, took: false };
  if (r.bill && !allBills().some((x) => x.id === id)) { const b = cleanBill(r.bill); if (b?.id === id) { S.posted.unshift({ ...b, raised: 0, gifts: 0, last3: 0, posted: 0, theirs: true }); S.since[id] = S.today - (r.care?.day || 0); out.moved = true; } }
  const b0 = allBills().find((x) => x.id === id); if (!b0) return out;
  const mine = speaksFor(id), back = S.behind.includes(id), c = mine && !back ? null : r.care, // after 'Start over' your own browser is behind the room once
    was = stageNow(id); if (back) S.behind = S.behind.filter((x) => x !== id);
  if (c?.yes && !S.promised.includes(id) && !bill(id).full) { S.promised.push(id); out.moved = true; } // the pool said yes on the rescuer's side
  if (c && c.start !== null && c.start !== undefined && b0.cone) S.start[id] = c.start;
  const n = r.next; if (n && n.animal !== id && S.next[id]?.room !== n.room) { arriveAt(n.animal); S.next[id] = { animal: n.animal, room: n.room }; out.next = true; } // the same people moved on to the next cone
  // Writing: the rescuer's removals first, then what each writer added or took back.
  for (const x of r.removed) if (!S.hidden[id]?.includes(x)) { (S.hidden[id] ??= []).push(x); if ((S.marks[id] || []).some((m) => m.id === x)) out.gone.push(x); if (S.mine.includes(x)) { S.mine = S.mine.filter((y) => y !== x); S.took[id] = out.took = true; } S.marks[id] = (S.marks[id] || []).filter((m) => m.id !== x); }
  if (r.left?.some((x) => S.mine.includes(x))) S.left[id] = true; else if (r.marks.some((m) => S.mine.includes(m.id))) delete S.left[id]; // the shared cone was full
  if (!S.died[id] && b0.cone) {
    const had = S.marks[id] || [], theirs = r.marks.filter((m) => !S.mine.includes(m.id) && !(m.t && unkind(m.t)) && !S.hidden[id]?.includes(m.id));
    for (const m of theirs) { const old = had.find((x) => x.id === m.id); if (!old) out.added.push(m.id); else if (!alike(old, m)) out.changed.push(m.id); if (old && m.ink && !old.ink) out.inked.push(m.id); }
    const left = had.filter((x) => x.room && !S.mine.includes(x.id) && !r.marks.some((m) => m.id === x.id)).map((x) => x.id); // rubbed out by its writer
    out.gone.push(...left);
    if (out.added.length || out.inked.length || out.changed.length || left.length || theirs.some((m) => had.find((x) => x.id === m.id)?.from !== m.from)) S.marks[id] = [...had.filter((x) => !left.includes(x.id) && !theirs.some((m) => m.id === x.id)), ...theirs.map((m) => ({ ...m, ink: m.ink || !!had.find((x) => x.id === m.id)?.ink, room: true }))];
    if (out.added.length) S.fresh[id] = [...new Set([...(S.fresh[id] || []), ...out.added])];
    for (const x of out.added) came.set(x, performance.now());
    // Two people wrote in the same place at the same moment: whoever came later moves to a free one, and tells the others. A drawing moves only for writing that its hand could not see yet.
    const me = myMark(id), at = me ? r.marks.findIndex((m) => m.id === me.id) : -1, before = r.marks.slice(0, Math.max(0, at)).map((m) => m.id).filter((x) => me.t || out.added.includes(x)), rest = () => marks(id).filter((m) => m !== me);
    if (before.length && collides(me, S.marks[id].filter((m) => before.includes(m.id)))) {
      const to = me.t ? seat(rest(), me.t, me.z) : null, s = me.t ? null : slideTo(me.s, rest());
      if (to?.free || s) { Object.assign(me, s ? { s } : { a: to.a, z: to.z, r: to.r }); out.shifted = me.id; owe(id, [], []); }
    }
  }
  // Money. Two people can pay the same last ringgit: what is over goes to the pool.
  if ((!S.settled[id] || bill(id).late) && !S.died[id]) {
    const before = friendGifts(id), f = (S.friends[id] ??= {}); for (const [who, lines] of r.gifts) if (who !== S.tag) f[who] = lines; out.rm = cents(friendGifts(id) - before);
    if (c && c.day === dayOf(id) && (S.strangers[id] || 0) !== c.came) { S.strangers[id] = c.came; out.moved = true; }
    const v = bill(id), over = cents(v.start + v.extra + friendGifts(id) - v.total) - (S.over[id] || 0);
    if (over > 0 && out.rm) { S.over[id] = cents((S.over[id] || 0) + over); S.pool.cash = cents(S.pool.cash + over); S.ledger.unshift({ t: `Paid twice at the same moment for ${v.pet.name}, so it joined the pool`, rm: over, dir: 'in' }); out.over = over; }
  }
  if (c) { // the rescuer's calendar moves everyone's
    if (c.words?.length && JSON.stringify(c.words) !== JSON.stringify(careOf(id).words)) { const had = S.words[id] || []; S.words[id] = []; for (const [t, d, a, z, r] of c.words) { const w = had.find((x) => x.t === t && x.d === d); if (!w) out.moved = true; else out.reseated = true; if (a !== undefined) S.words[id].push({ t, d, a, z, r }); else if (w) S.words[id].push(w); else keepWord(id, t, d); } }
    if (c.day > dayOf(id)) { advance(id, c.day, Math.random, c.came); out.moved = true; }
    if (c.died && !S.died[id]) died(id);
  }
  // A drawing that was not here yet when the rescuer's word took its place: the word moves. One browser decides, the others follow.
  if (mine && out.added.length) for (const w of S.words[id] || []) { const it = { id: '', ...w }, all = marks(id).filter((m) => !(m.staff && m.t === w.t)); if (collides(it, all.filter((m) => out.added.includes(m.id)))) { const to = seat(all, w.t, 22); if (to.free) { Object.assign(w, { a: to.a, z: to.z, r: to.r }); out.reseated = true; owe(id, [], []); } } }
  if (allInk(id)) { out.allInk = true; owe(id, [], []); }
  out.promised = runPool(); if (stageNow(id) !== was) out.moved = true;
  if (mine && (!r.care || Object.entries(careOf(id)).some(([k, v]) => JSON.stringify(r.care[k]) !== JSON.stringify(v)))) owe(id, [], []); // a friend's gift brought the yes: everyone hears it with the next message
  save();
  return out;
}
export function takeFresh(id) { const f = (S.fresh[id] || []).filter((x) => marks(id).some((m) => m.id === x)); if (S.fresh[id]) { delete S.fresh[id]; save(); } return f; }
export const waitingFor = () => Object.keys(S.fresh).filter((id) => S.fresh[id].length && !S.died[id]);
// People, not marks: somebody who answered the rescuer has written twice.
export const friendsOn = (id) => new Set(others(id).map((m) => m.from || m.id)).size;
export const crew = (id) => friendsOn(id) + (myMark(id) ? 1 : 0);
// The bills the pool still answers for. When a treated animal dies nobody is asked to give any more, but a promise is still paid on its due date.
const answers = (v) => !v.full && !v.settled && !v.review && (v.stage !== 'died' || v.promised);
const risk = (v) => ({ id: v.id, gap: v.gap, ...(v.stage === 'died' ? { shortfall: v.gap, variance: 0, pFull: 0 } : { shortfall: v.crowd.shortfall, variance: v.crowd.variance, pFull: v.crowd.pFull }), isLong: v.isLong, urgent: !!v.urgent, days_left: v.days_left, ...(v.urgent && !v.promised ? { part: firstOf(v) } : {}) });
// What the forecast reads from a bill. rm: as it would be with one more gift.
const inputs = (v, rm = 0) => ({ total: v.total, raised: cents(v.raised + rm), gifts: v.gifts + (rm ? 1 : 0), last3: v.recent + rm, elapsed: v.posted + v.day, days_left: v.days_left, followers: v.followers, photos: v.pet.photos, is_cat: v.pet.species === 'cat' ? 1 : 0, age: v.pet.age, kind: v.kind });
// An animal that cannot wait: when the pool cannot promise the whole bill, it promises the first RM100 at once. The clinic keeps that much even if the bill never fills. gap: what gifts have not covered of it yet.
export const FIRST = () => models().pool.first_part_rm;
const firstOf = (v, rm = 0) => { const f = inputs(v, rm), gap = cents(firstPartGap(f)), c = gap ? crowdOf(f, gap) : { shortfall: 0, variance: 0 }; return { gap, shortfall: c.shortfall, variance: c.variance, held: v.part }; };
const partRisk = (v) => ({ id: v.id, ...firstOf(v), days_left: v.days_left });
// Everything the pool has to answer for: whole bills, and first parts that gifts have not covered yet.
const promises = (vs) => vs.flatMap((v) => (v.promised ? [risk(v)] : v.part ? [partRisk(v)].filter((p) => p.gap > 0) : []));
const promisesBut = (id) => promises(bills().filter((x) => answers(x) && x.id !== id));

// ---------- the clinic's days ----------
// One clock for the whole demo. It stands still until you write, pay or press the demo button. From then on real days count too.
// Each day strangers give to every open bill, the monthly plans pay in, the bills that are due are settled, and the pool looks at its queue again.
const bornOn = (id) => S.since[id] ?? SEED_BILLS.find((b) => b.id === id)?.on ?? 0;
export const today = () => S.today;
export const dayOf = (id) => S.today - bornOn(id); // days since this bill came in
// Treatment starts the day after the yes, or the day after the bill is full. The ones promised before your first visit were treated this morning.
const startOf = (id) => S.start[id] ?? Infinity;
function begin() { for (const b of allBills()) if (b.cone && !b.review && S.start[b.id] === undefined && !S.died[b.id] && (S.promised.includes(b.id) || view(b).full)) S.start[b.id] = S.booted ? dayOf(b.id) + 1 : 0; }
export const onPromise = (id) => S.promised.includes(id); // treated on a promise, before the money was there
// none: no cone on this bill. waiting: no yes yet. soon: cone goes on tomorrow. on, off, died.
const stageNow = (id) => bill(id).stage;
function stageOf(b) {
  if (S.died[b.id]) return 'died';
  if (!b.cone) return 'none';
  if (S.start[b.id] === undefined) return 'waiting';
  const t = dayOf(b.id) - startOf(b.id);
  return t < 0 ? 'soon' : t < b.cone.off ? 'on' : 'off';
}
export function diary(id) {
  const b = allBills().find((x) => x.id === id); if (!b?.cone) return [];
  const s = startOf(id), words = S.words[id] || [];
  return [{ day: s, what: 'on' }, ...words.map((w) => ({ day: w.d, what: 'word', t: w.t })), ...(b.cone.later && !words.length ? [{ day: s + 4, what: 'word' }] : []), { day: b.due, what: 'due' }, { day: s + b.cone.off, what: 'off' }].sort((x, y) => x.day - y.day);
}
export function nextEvent(id) {
  const v = bill(id); if (!v || v.stage === 'died' || v.review) return null;
  if (['none', 'waiting'].includes(v.stage)) return v.full ? null : v.settled ? (v.late ? { day: v.ends, what: 'ends' } : null) : v.day >= v.due ? null : { day: v.due, what: 'due' }; // no cone, so only the due date is left
  return diary(id).find((e) => e.day > v.day && !(e.what === 'due' && v.full)) || null;
}
const LONGEST = 90; // the demo has no more to tell after this
// Plays the days one by one. told: the bill whose rescuer already reported what strangers gave, so nothing is drawn for it here.
function passDays(to, u, told = null) {
  to = Math.min(LONGEST, to); const added = [], from = S.today; if (to <= from) return added;
  const income = { t: '', rm: 0, dir: 'in' }; S.ledger.unshift(income);
  while (S.today < to) {
    const open = bills().filter((v) => !v.full && !v.settled && !v.review && v.stage !== 'died' && v.id !== told);
    for (const v of open) if (S.drawn[v.id] === undefined) { const grid = models().pool.grid, x = typeof u === 'function' ? u() : u; let reach = 0, prev = 1; v.crowd.curve.forEach((p, k) => { prev = Math.min(prev, p); if (x <= prev) reach = grid[k]; }); S.drawn[v.id] = Math.round(v.gap * reach); } // what strangers bring by the due date, drawn once from the forecast
    S.today++;
    for (const v of open) { const f = Math.min(1, (v.day + 1) / v.due), so = Math.round(S.drawn[v.id] * (1 - (1 - f) ** 1.6)), had = S.strangers[v.id] || 0; S.strangers[v.id] = cents(had + Math.min(v.gap, Math.max(0, so - had))); }
    const inn = S.pool.inflow, late = Math.min(inn, S.pool.owes || 0); income.rm = cents(income.rm + inn); S.pool.cash = cents(S.pool.cash + inn - late); if (late) S.pool.owes = cents(S.pool.owes - late); // what was paid late is paid back first
    for (const b of allBills()) if (b.cone?.later && !S.words[b.id] && dayOf(b.id) === startOf(b.id) + 4) keepWord(b.id, b.cone.later, dayOf(b.id));
    const due = bills().filter((v) => v.day >= v.due && answers(v)).sort((a, b) => b.promised - a.promised || a.gap - b.gap); for (const v of due) { settleNow(v.id); if (allInk(v.id) && S.rooms[v.id]) owe(v.id, [], []); } // promises first
    for (const v of bills()) if (v.late && v.day >= v.ends) closeLate(v.id);
    added.push(...runPool());
  }
  income.t = `Monthly plans, ${from + 1 === to ? `day ${to}` : `days ${from + 1} to ${to}`}`; S.from = S.today; S.began = Date.now();
  return added;
}
// Moves the demo on until this animal has reached a day. u: a number from 0 to 1, or a function that gives them. came: what strangers gave to this bill, when the room knows it.
export function advance(id, to, u = Math.random, came = null) {
  const b = bill(id); if (!b || S.died[id] || b.review || !(to > b.day)) return null;
  if (came !== null && !b.full && !b.settled) S.strangers[id] = cents(Math.min(came, (S.strangers[id] || 0) + b.gap));
  const added = passDays(S.today + to - b.day, u, came === null ? null : id); save(); return { added };
}
// A friend can be ahead of you. If their animal came in on a later day, your demo moves to that day.
export function arriveAt(id) { const b = SEED_BILLS.find((x) => x.id === id); if (b?.on > S.today) { passDays(b.on, Math.random); save(); } }
// A word goes where there is room at that moment, and stays there. Three from the rescuer are enough for one cone.
export const MOST_WORDS = 3;
function keepWord(id, t, d) { const { a, z, r } = seat(marks(id), t, 22); (S.words[id] ??= []).push({ t, d, a, z, r }); }
const base = () => S.pool.cash - (S.pool.owes || 0);
// The due date. The pool pays what is missing: always when it promised, otherwise only if every promise it made stays safe.
function settleNow(id) {
  const v = bill(id), missing = v.gap, whole = v.promised || canFinish(missing, promisesBut(id), base(), S.pool.inflow), pool = whole ? missing : v.part ? cents(firstPartGap(v)) : 0;
  const now = Math.min(pool, Math.max(0, S.pool.cash)), short = cents(pool - now); // a promise the pool cannot meet on the day is paid late, from the next money in
  S.settled[id] = { on: S.today, crowd: S.strangers[id] || 0, pool, missing: cents(missing - pool), ...(!whole && v.part ? { part: true } : {}), ...(short > 0 ? { short, late: Math.ceil((short + (S.pool.owes || 0)) / Math.max(1, S.pool.inflow)) } : {}) };
  if (short) S.pool.owes = cents((S.pool.owes || 0) + short);
  if (pool) { S.pool.cash = cents(S.pool.cash - now); S.ledger.unshift({ t: `Pool paid ${v.clinic}: ${whole ? 'last' : 'first'} part of ${v.pet.name}'s bill`, rm: -pool, dir: 'out' }); }
}
const midnight = (t) => new Date(t).setHours(0, 0, 0, 0);
function realDays() { if (S.began === null) return; const d = Math.round((midnight(Date.now()) - midnight(S.began)) / 864e5); if (d > 0) { passDays(S.from + d, Math.random); save(); } }
function startClock() { if (S.began === null) { S.began = Date.now(); S.from = S.today; } }
// What happened to the animals you wrote on since you last looked. Told once.
export function news() {
  const out = [];
  for (const id of new Set([...myCones(), ...S.helped])) {
    if (S.died[id]) continue;
    const last = S.seen[id] ?? 0, e = diary(id).filter((x) => x.day <= dayOf(id) && x.day > last && x.what !== 'due').pop(); if (e) out.push({ id, what: e.what });
  }
  return out;
}
// The animals you wrote on, newest first.
export const myCones = () => [...new Set([...S.mine].reverse().map((m) => Object.keys(S.marks).find((k) => S.marks[k].some((x) => x.id === m))).filter(Boolean))];
export function markSeen(id) { if (S.seen[id] !== dayOf(id)) { S.seen[id] = dayOf(id); save(); } }
// What a clinic does before it can write the bill. Everything after these lines waits for the yes.
export const DONE_FIRST = ['Consultation', 'X-ray', 'Blood test'];
const workOf = (v) => cents(v.lines.reduce((a, l) => a + (DONE_FIRST.includes(l.item) ? l.rm : 0), 0));
// A bill that is not full on its due date takes gifts for 14 more days. Then its clinic keeps what pays for the work it has done, at least the first RM100 if the animal could not wait, and the rest joins the pool.
export const GRACE = 14;
export const keeps = (v) => Math.min(v.raised, Math.max(workOf(v), v.urgent ? Math.min(v.total, FIRST()) : 0));
function closeLate(id) {
  const v = bill(id), keep = cents(keeps(v)), returned = cents(v.raised - keep); S.settled[id].closed = { on: S.today, keep, returned };
  if (returned) { S.pool.cash = cents(S.pool.cash + returned); S.ledger.unshift({ t: `${v.pet.name}'s bill never filled. Gifts its clinic did not need joined the pool`, rm: returned, dir: 'in' }); }
}
// After the yes the clinic is paid for its work on the due date, as promised. Paying on the day itself would take money the pool needs for other promises.
// Before the yes, the gifts first pay the work it has done already, then the pool if it can. What is left of the gifts goes to the pool for the next animal.
export function died(id) {
  const v = bill(id); if (!v || S.died[id] || v.review) return;
  const started = v.cone ? v.day >= startOf(id) : v.full || v.promised;
  if (!started) {
    const work = workOf(v), shut = v.settled?.closed, gave = Math.min(v.raised, work), missing = cents(work - gave), returned = shut ? shut.returned : cents(v.raised - gave),
      pool = !missing || shut ? 0 : canFinish(missing, promisesBut(id), base(), S.pool.inflow) ? missing : v.part && !v.settled ? Math.min(missing, cents(firstPartGap(v))) : 0;
    S.settled[id] = { on: S.today, crowd: S.strangers[id] || 0, pool: 0, missing: 0, work, gave, paid: pool, unpaid: cents(missing - pool), returned };
    if (pool) { const now = Math.min(pool, Math.max(0, S.pool.cash)); S.pool.cash = cents(S.pool.cash - now); if (now < pool) S.pool.owes = cents((S.pool.owes || 0) + pool - now); S.ledger.unshift({ t: `Pool paid ${v.clinic} for the work it had done for ${v.pet.name}`, rm: -pool, dir: 'out' }); }
    if (returned && !shut) { S.pool.cash = cents(S.pool.cash + returned); S.ledger.unshift({ t: `Gifts for ${v.pet.name} that the clinic did not need joined the pool`, rm: returned, dir: 'in' }); }
  }
  S.died[id] = started ? true : 'before'; runPool(); save();
}
export function careWord(id, what) { const e = diary(id).find((x) => x.what === what); if (e && e.day > dayOf(id)) advance(id, e.day); }

// ---------- writing on a cone ----------
const INKS = ['#6B1436', '#12583F', '#B4471C', '#5A3A86', '#8A1F5C', '#2F4A12'];
export const inkOf = (m) => INKS[[...m.id].reduce((a, c) => a * 31 + c.charCodeAt(0), 7) % INKS.length];
// The rescuer and the clinic wrote first. Their words come from the demo data and never travel in a link.
function staff(b) {
  return [...(b.cone.word ? [{ id: `r${b.id}`, t: b.cone.word, a: 1.45, z: 22, ink: true, staff: b.rescuer }] : []), { id: `v${b.id}`, t: b.cone.vet, a: 4.98, z: 19, ink: true, staff: b.clinic },
    ...(b.cone.crowd || []).map(([w, a, z, q], i) => ({ id: `c${i}${b.id}`, ...(w[0] === '*' ? { s: doodle(w.slice(1), a, q, z) } : { t: w, a, z, r: q }), ink: true, staff: 'invented' })),
    ...(S.words[b.id] || []).map((w, i) => ({ id: `l${b.id}${i || ''}`, t: w.t, a: w.a, z: w.z, r: w.r, ink: true, staff: b.rescuer }))];
}
export function marks(id) { const b = allBills().find((x) => x.id === id), gone = S.hidden[id] || [], list = (S.marks[id] || []).filter((m) => !gone.includes(m.id)); return b?.cone ? [...staff(b), ...list] : list; }
export const strangersOn = (id) => allBills().find((x) => x.id === id)?.cone?.crowd?.length || 0; // invented people who wrote on this cone before you came
export const others = (id) => marks(id).filter((m) => !m.staff && !isMine(m));
export function hideMark(id, mark) { (S.hidden[id] ??= []).push(mark); save(); } // stays hidden here even if another link brings it back, and never travels on
export const myMark = (id) => (S.marks[id] || []).filter((m) => S.mine.includes(m.id)).pop() || null; // the last thing you wrote here
// One mark each, and one answer every time the rescuer writes something new: "ate a shoe" asks for a drawing of the shoe.
export const canAnswer = (id) => { const m = myMark(id); return !!m?.ink && (S.words[id] || []).length > (m.n || 0) && stageNow(id) === 'on'; };
export const isMine = (m) => S.mine.includes(m.id);
// The colour of the ink comes from the mark's id, so everyone sees the same one. A new mark takes a colour nobody has used on this cone, or the least used.
function ownInk(id) {
  const used = marks(id).map(inkOf); let best = '', least = Infinity;
  for (let i = 0; i < 60 && least; i++) { const x = newId(), c = inkOf({ id: x }), n = used.filter((u) => u === c).length; if (n < least) { least = n; best = x; } }
  return best;
}
const came = new Map(); // when a friend's writing reached this page, on the clock of the finger
// Writing again before you pay replaces your mark. n: how many words the rescuer had added when you wrote it. since: when the finger first came down. Writing that arrived after that was not to be seen yet, so yours goes beside it.
export function sign(id, mark, since = Infinity) {
  const old = canAnswer(id) ? null : myMark(id), list = (S.marks[id] || []).filter((m) => m !== old), m = { ...mark, id: old?.id || ownInk(id), ink: old?.ink || false, n: old ? old.n : (S.words[id] || []).length, mine: true }, late = list.filter((x) => came.get(x.id) >= since);
  if (m.s && late.length && collides(m, late)) m.s = slideTo(m.s, marks(id).filter((x) => x !== old)) || m.s;
  delete S.took[id]; S.marks[id] = [...list, m]; if (!old) S.mine.push(m.id);
  startClock(); S.seen[id] ??= dayOf(id);
  save(); return m;
}
export function unsign(id) { const m = myMark(id); if (!m || m.ink) return; S.marks[id] = S.marks[id].filter((x) => x !== m); S.mine = S.mine.filter((x) => x !== m.id); save(); }
// The sponsor pays PetFinder.my for each mark a real hand drew. Once per person and animal.
export function checkHand(id, raw, shownAt) {
  const m = myMark(id), seen = (S.hand ??= {})[id]; if (!m || !m.s || seen !== undefined) return m ? { held: seen === false, repeat: true } : null;
  const start = Math.max(0, (raw[0]?.[0]?.[2] ?? shownAt) - shownAt), g = guardScore(handFeatures(tidyHand(raw), start, 1)); S.hand[id] = !g.held;
  if (!g.held) { S.site = cents(S.site + SPONSOR.perMark); S.ledger.unshift({ t: `${SPONSOR.name} to PetFinder.my, for your writing on ${bill(id).pet.name}'s cone`, rm: SPONSOR.perMark, dir: 'site' }); }
  save(); return g;
}
export function addFriends(id, list) { const { marks: all, added } = merge(S.marks[id] || [], list.filter((m) => !m.t || !unkind(m.t)).map((m) => ({ ...m, mine: undefined }))); if (added || all.length) { S.marks[id] = all; save(); } return added; }
export function goOn(id, animal, room) { if (!S.next[id]) { S.next[id] = { animal, room }; save(); } return S.next[id]; } // you took the next cone, and the people of this one can follow
export function setInk(id) { const m = myMark(id); if (m) { m.ink = true; save(); } }
// The bill is full, so nobody can pay for ink any more: every pencil on the cone turns. Each browser turns its own.
function allInk(id) { const m = myMark(id); if (!m || m.ink || S.died[id] || !bill(id).full) return false; m.ink = true; return true; }
// The same drawing, give or take what a link rounds off.
function alike(a, b) {
  const near = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1]) < 6; if (a.t !== undefined || b.t !== undefined) return a.t === b.t && Math.abs((a.a || 0) - (b.a || 0)) < .02 && Math.abs((a.r || 142) - (b.r || 142)) < 2 && a.z === b.z;
  return a.s.length === b.s.length && a.s.every((x, i) => near(x[0], b.s[i][0]) && near(x[x.length - 1], b.s[i][b.s[i].length - 1]));
}
export const wordsLeft = (id) => MOST_WORDS - (S.words[id] || []).length;
export function rescuerWord(id, t) { t = [...t].slice(0, 14).join(''); if (unkind(t) || wordsLeft(id) < 1) return false; if (stageNow(id) === 'soon') careWord(id, 'on'); keepWord(id, t, dayOf(id)); save(); return true; }
export const canWrite = (id) => ['on', 'soon'].includes(bill(id)?.stage);
export const hasInk = (m) => strokesOf(m).length > 0;

// ---------- the pool ----------
// Promises whatever the pool can carry today, in queue order. A bill promised after your first visit gets its cone tomorrow.
export function runPool() {
  const vs = bills().filter(answers);
  const prom = vs.filter((v) => v.promised).map(risk), open = vs.filter((v) => !v.promised).map(risk), r = underwrite(open, prom, base(), S.pool.inflow);
  const added = r.accepted.map((i) => open[i].id); for (const i of r.parts || []) S.parts[open[i].id] = S.today;
  S.promised.push(...added); for (const x of added) S.yes[x] = S.today; begin();
  return added;
}
// The forecast for a bill as it would be with one more gift.
const afterGift = (v, rm) => crowdOf(inputs(v, rm));
// Who else would hear yes if this much went to this bill now? Changes nothing.
export function whatIfGift(billId, rm) {
  const v = bill(billId); if (!v || v.full || v.settled || rm > v.gap) return [];
  const vs = bills().filter((x) => answers(x) && x.id !== billId);
  const after = afterGift(v, rm);
  const me = { ...risk(v), gap: cents(v.gap - rm), shortfall: after.shortfall, variance: after.variance, pFull: after.pFull, ...(v.urgent && !v.promised ? { part: firstOf(v, rm) } : {}) };
  const prom = vs.filter((x) => x.promised).map(risk), open = vs.filter((x) => !x.promised).map(risk);
  if (me.gap > 0) (v.promised ? prom : open).push(me);
  return underwrite(open, prom, base(), S.pool.inflow).accepted.map((i) => open[i].id);
}
export const GIFTS = [5, 10, 15, 20, 25, 30, 40, 50];
// The smallest gift on the list from which every larger one also gets another clinic started. Null when there is none.
export function nextYes(billId) {
  const v = bill(billId); if (!v) return null; let best = null;
  for (const rm of GIFTS.filter((x) => x <= v.gap).reverse()) { const who = whatIfGift(billId, rm).filter((id) => id !== billId); if (!who.length) break; best = { rm, id: who[0] }; }
  return best;
}
// The smallest gift to this bill itself, in steps of RM5, that gets it a yes. Null when only paying all of it would do.
export function ownYes(id) {
  const v = bill(id); if (!v || v.promised || v.full || v.settled) return null; const yes = (rm) => whatIfGift(id, rm).includes(id);
  let lo = 0, hi = Math.ceil(v.gap / 5) - 1; if (hi < 1 || !yes(hi * 5)) return null; while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (yes(mid * 5)) hi = mid; else lo = mid; } return hi * 5;
}
// Of what is likely to be missing on this bill, how much could the pool carry today? Found from the smallest gift that brings the yes.
export function carries(id) { const v = bill(id), own = ownYes(id); return own ? Math.max(0, Math.round(afterGift(v, own).shortfall)) : 0; }
export function cheapestYes() { let best = null; for (const v of bills()) if (!v.full && !v.settled && !v.review && v.stage !== 'died') { const n = nextYes(v.id); if (n && (!best || n.rm < best.rm)) best = { ...n, from: v.id }; } return best; }
// About how much more the pool must hold before it can promise this bill, in steps of RM10. The bills ahead of it in the queue are served first.
export function needs(id) {
  const { promised, waiting } = poolHealth(), at = waiting.findIndex((v) => v.id === id); if (at < 0) return 0; const most = waiting.reduce((a, v) => a + v.gap, 0) + 500;
  for (let x = 10; x <= most; x += 10) if (underwrite(waiting.map(risk), promised.map(risk), base() + x, S.pool.inflow).accepted.includes(at)) return x;
  return Math.ceil(most / 10) * 10;
}
// The largest new bill that would get its yes today, for a rescuer nobody follows yet. more: money added to the pool.
export function ceiling(more = 0) {
  const prom = promises(bills().filter(answers)), yes = (total) => { const c = crowdForecast({ total, raised: 0, gifts: 0, last3: 0, elapsed: 0, days_left: 14, followers: 40, photos: 3, is_cat: 0, age: 12, kind: 'surgery' }); return underwrite([{ gap: total, shortfall: c.shortfall, variance: c.variance, pFull: c.pFull, isLong: false, days_left: 14 }], prom, base() + more, S.pool.inflow).accepted.length > 0; };
  let lo = 0, hi = 400; while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (yes(mid * 50)) lo = mid; else hi = mid; } return lo * 50;
}
// The clinics that have their yes from this pool, next to the ones that could have it if the pool had to hold every ringgit.
export function compare() {
  const vs = bills().filter((v) => !v.full && !v.settled && !v.review && v.stage !== 'died'), open = vs.map(risk);
  return { with: vs.filter((v) => v.promised).map((v) => v.id), without: withoutForecast(open, [], base(), S.pool.inflow).map((i) => open[i].id), all: open.map((b) => b.id) };
}
// How far short the pool would be if no stranger gave another ringgit from now on.
function worstCase(owed) { let sum = 0, worst = 0; for (const v of [...owed].sort((a, b) => a.days_left - b.days_left)) { sum += v.gap; worst = Math.max(worst, sum - base() - S.pool.inflow * v.days_left); } return cents(worst); }
export function poolHealth() {
  const vs = bills().filter(answers);
  const prom = vs.filter((v) => v.promised);
  const open = vs.filter((v) => !v.promised);
  const r = underwrite(open.map(risk), prom.map(risk), base(), S.pool.inflow);
  const all = promises(vs), now = underwrite([], all, base(), S.pool.inflow);
  return { cash: S.pool.cash, inflow: S.pool.inflow, need: now.need, fund: now.fund, promised: prom, waiting: r.order.map((i) => open[i]), parts: open.filter((v) => v.part), promisedRm: cents(all.reduce((a, x) => a + x.gap, 0)),
    expected: all.reduce((a, x) => a + x.shortfall, 0), worst: worstCase(all) };
}

// ---------- payments (simulated) ----------
export const FEES = { qr: { label: 'DuitNow QR', fee: (x) => 0.01 * x }, fpx: { label: 'FPX online banking', fee: () => 1 } };
export const least = (v) => Math.min(1, v.gap); // the last few sen of a bill can always be paid
export const newPaymentId = () => `p${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;

export function pay({ id, billId, line, rm, tip = 0, method = 'qr', name = '' }) {
  const b = bill(billId);
  if (!b) return { ok: false, why: 'This bill is no longer here.' };
  if (S.payments.some((p) => p.id === id)) return { ok: true, repeat: true, was: true, bill: b, added: [] }; // same payment sent twice counts once
  if (b.review) return { ok: false, why: 'This bill is waiting for a person to check it. It cannot take money yet.' };
  if (S.died[billId]) return { ok: false, why: 'This bill is closed to gifts.' };
  if (b.full) return { ok: false, why: 'This bill is already fully paid.' };
  if (b.settled && !b.late) return { ok: false, why: 'This bill is closed. Nobody can give to it any more.' };
  rm = cents(Number(rm)); tip = cents(Number(tip) || 0);
  if (!Number.isFinite(rm) || rm < least(b)) return { ok: false, why: `Enter RM${fmt(least(b))} or more.` };
  if (rm > b.gap) return { ok: false, why: `This bill needs only RM${fmt(b.gap)} more. Enter that or less.` };
  if (tip < 0 || tip > 500) return { ok: false, why: 'Enter a tip between RM0 and RM500.' };
  S.payments.push({ id, bill: billId, line, rm, tip, method, name: name.trim().slice(0, 24), at: Date.now() });
  S.ledger.unshift({ t: `Gift for ${b.pet.name}'s bill, to ${b.clinic}`, rm, dir: 'bill' });
  if (tip) S.ledger.unshift({ t: 'Tip for PetFinder.my running costs', rm: tip, dir: 'tip' });
  // Every ringgit from the crowd lowers what the pool must hold, which can free a promise for another animal.
  const m = myMark(billId); if (m) m.ink = true;
  const added = runPool().filter((x) => x !== billId);
  startClock(); S.helped.push(...added); // tomorrow you hear that its cone is on
  save();
  return { ok: true, was: b.promised, bill: bill(billId), added };
}

// A repeating payment needs a bank direct debit, which costs a flat fee each time. A single gift goes by DuitNow QR.
export const PLAN_FEE = 1;
const netOf = (rm, once) => cents(once ? rm - FEES.qr.fee(rm) : rm - PLAN_FEE);
// Which waiting bills could the pool promise today if this money joined it?
export function whatIfPlan(rm, once = false) {
  const { promised, waiting } = poolHealth();
  const r = underwrite(waiting.map(risk), promised.map(risk), base() + netOf(rm, once), S.pool.inflow + (once ? 0 : netOf(rm) / 30));
  return r.accepted.map((i) => waiting[i]);
}
export function startPlan(rm) {
  if (![10, 20, 30, 50].includes(rm)) return { ok: false, why: 'Pick one of the amounts.' };
  if (S.plan) return { ok: false, why: 'You already have a plan.' };
  S.plan = { rm, at: Date.now(), on: S.today, seen: S.today }; startClock();
  const net = netOf(rm);
  S.pool.cash = cents(S.pool.cash + net); S.pool.inflow = S.pool.inflow + net / 30;
  S.ledger.unshift({ t: 'Your monthly plan, first payment', rm: net, dir: 'in' });
  const added = runPool(); S.plan.added = added; save();
  return { ok: true, added };
}
// What the pool did since your plan began, so that a monthly giver has something to come back to. fresh: only what you have not seen yet.
export function sincePlan(fresh = false) {
  const p = S.plan; if (!p) return null; const from = fresh ? p.seen : p.on, yes = Object.keys(S.yes).filter((id) => S.yes[id] > from), paid = Object.values(S.settled).filter((x) => x.on > from && x.pool > 0);
  return { yes, paid: paid.length, rm: cents(paid.reduce((a, x) => a + x.pool, 0)), days: S.today - p.on };
}
export function planSeen() { if (S.plan && S.plan.seen !== S.today) { S.plan.seen = S.today; save(); } }
export function givePool(rm) {
  if (![10, 20, 30, 50].includes(rm)) return { ok: false, why: 'Pick one of the amounts.' };
  const net = netOf(rm, true); S.pool.cash = cents(S.pool.cash + net); S.ledger.unshift({ t: 'Your gift to the pool', rm: net, dir: 'in' });
  const added = runPool(); save(); return { ok: true, added };
}
export function stopPlan() { if (S.plan) { S.pool.inflow = Math.max(0, S.pool.inflow - netOf(S.plan.rm) / 30); S.plan = null; save(); } }

// ---------- posting ----------
export function invoiceTaken(clinic, invoice) {
  const norm = (s) => String(s).normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]/gu, ''); // any script
  return allBills().find((b) => norm(b.clinic) === norm(clinic) && norm(b.invoice) === norm(invoice)) || null;
}
// Forecast for a bill that is still being typed: would the pool promise it if it were posted now?
export function previewBill(b) {
  const total = b.lines.reduce((a, l) => a + l[1], 0);
  const care = careForecast({ ...b.pet, story: b.story });
  const crowd = crowdOf({ total, raised: 0, gifts: 0, last3: 0, elapsed: 0, days_left: b.due, followers: b.followers, photos: b.pet.photos, is_cat: b.pet.species === 'cat' ? 1 : 0, age: b.pet.age, kind: b.kind });
  const { promised, waiting } = poolHealth();
  const me = { gap: total, shortfall: crowd.shortfall, variance: crowd.variance, pFull: crowd.pFull, isLong: care.longWait >= models().pool.long_cut, days_left: b.due };
  const r = underwrite([...waiting.map(risk), me], promised.map(risk), base(), S.pool.inflow);
  return { care, crowd, promise: r.accepted.includes(waiting.length) };
}
export function publish(b) {
  const id = `p-${newId()}`;
  S.posted.unshift({ ...b, id, raised: 0, gifts: 0, last3: 0, posted: 0 }); S.since[id] = S.today;
  const added = runPool(); save();
  return { id, promised: added.includes(id), saved: !memoryOnly };
}
export function approve(id, urgent = false) { // the clinic also says whether the animal can wait two weeks
  const b = S.posted.find((x) => x.id === id);
  if (b) { b.review = b.checker = b.why = null; b.urgent = !!urgent; runPool(); save(); }
}
export const fmt = (x) => (Math.round(x * 100) % 100 === 0 ? Math.round(x).toLocaleString('en-MY') : Number(x).toLocaleString('en-MY', { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
