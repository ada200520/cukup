// One bill or one cone, shared by everyone who has the same link. The drawings also travel inside the link, so the page still works when this server does not answer.
// store: { get(key), put(key, value) } for one room: a Durable Object on Cloudflare, a Map in the tests.
// Kept here: drawings, simulated gifts, and what the rescuer reported. No name of a visitor, no address, no account.
// Every browser has a secret key and a public tag. The key decides what it may change and is never sent out.
// The demo believes each browser's simulated gifts. With real money they come from the payment provider's signed message (worker.js).
import { pack, unpack, unkind } from '../app/js/cone.js';
import { cleanBill, word14 } from '../app/js/posted.js';
import { SEED_BILLS } from '../app/js/data.js';
export const ROOM_PATH = /^\/api\/room\/([0-9A-Za-z]{12})$/, KEEP_DAYS = 60;
const ROOM_ID = /^[0-9A-Za-z]{12}$/;
const MOST = 60, BODY = 30000, OWN = 4, BROUGHT = 12, GIVERS = 300; // marks in a room, letters in a request, marks one browser wrote (its own, and an answer to each of the rescuer's three words), marks it wrote or brought in a link, people who gave
const reply = (status, body) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });
const money = (x) => (Number.isFinite(x) ? Math.round(Math.min(20000, Math.max(0, x)) * 100) / 100 : 0), ids = (a) => (Array.isArray(a) ? a.slice(0, MOST).filter((x) => /^[0-9A-Za-z]{5}$/.test(x)) : []);
const day = (x, or = 0) => (Number.isInteger(x) && x >= 0 && x <= 99 ? x : or);

// Two people may save at the same moment. Each change waits for the one before it, so neither works on an old copy.
const turns = new WeakMap();
function inTurn(store, change) { const next = (turns.get(store) || Promise.resolve()).then(change); turns.set(store, next.catch(() => {})); return next; }

export async function room(req, store) {
  if (req.method === 'GET') return show(await read(store));
  if (req.method !== 'PUT') return reply(405, { error: 'Not allowed.' });
  const body = await req.text(); if (body.length > BODY) return reply(413, { error: 'Too large.' }); // the whole message is here before the room is opened
  let s; try { s = JSON.parse(body); } catch { return reply(400, { error: 'Not JSON.' }); }
  if (typeof s?.animal !== 'string' || !/^[\w-]{1,40}$/.test(s.animal) || typeof s.key !== 'string' || !/^[0-9A-Za-z]{16,40}$/.test(s.key) || !/^[0-9A-Za-z]{5}$/.test(s.who) || !Array.isArray(s.marks) || s.marks.length > MOST) return reply(400, { error: 'This is incomplete.' });
  return inTurn(store, async () => {
    const now = await read(store); if (now.animal && now.animal !== s.animal) return reply(409, { error: 'This link belongs to another animal.' });
    const left = change(now, s); await store.put('room', now); return show(now, left);
  });
}
const read = async (store) => (await store.get('room')) || { animal: null, owner: null, bill: null, care: null, marks: [], gifts: {}, removed: [] };
// marks: [drawing, tag of the browser that sent it]. gifts: [tag, [[line, ringgit], ...]]. left: drawings from this message that found no room.
const show = (now, left = []) => reply(200, { animal: now.animal, bill: now.bill, care: now.care, removed: now.removed, next: now.next || null, marks: now.marks.map((m) => [m.d, m.who]), gifts: Object.entries(now.gifts).map(([who, g]) => [who, Object.entries(g.lines).map(([l, rm]) => [Number(l), rm])]), left });

// Where the rescuer's word sits on the ring: angle, size, distance from the middle. Either all three make sense, or every browser looks for a place itself.
const seatOf = ([, , a, z, r]) => ([a, z, r].every(Number.isFinite) && a >= 0 && a < 6.3 && z >= 8 && z <= 40 && r >= 94 && r <= 190 ? [a, z, r] : []);
function change(now, s) {
  now.animal = s.animal; const left = [];
  // Whoever passed it on first speaks for the rescuer: the bill, the days, a word, a death, and removing somebody's writing for everyone.
  if (s.care && typeof s.care === 'object') now.owner ??= s.key;
  if (s.care && now.owner === s.key) {
    const c = s.care, was = now.care || { day: 0, came: 0, yes: false, start: null, words: [], died: false },
      words = (Array.isArray(c.words) ? c.words.slice(0, 3) : []).map((w) => (Array.isArray(w) ? [word14(w[0]), day(w[1]), ...seatOf(w)] : [''])).filter((w) => w[0]), same = words.length === was.words.length && words.every((w, i) => w[0] === was.words[i][0]);
    now.care = { day: Math.max(was.day, day(c.day)), came: Math.max(was.came, money(c.came)), yes: was.yes || c.yes === true, start: was.start ?? day(c.start, null), words: words.length > was.words.length || same ? words : was.words, died: was.died || c.died === true };
    const b = cleanBill(s.bill); if (b?.id === s.animal) now.bill = b;
    for (const x of ids(s.remove)) if (now.removed.length < 300 && !now.removed.includes(x)) now.removed.push(x);
  }
  // The first of them who takes another cone shows the rest where it is.
  if (!now.next && s.next && typeof s.next === 'object' && ROOM_ID.test(s.next.room) && typeof s.next.animal === 'string' && /^[\w-]{1,40}$/.test(s.next.animal) && s.next.animal !== s.animal) now.next = { animal: s.next.animal, room: s.next.room };
  for (const x of s.marks) {
    const got = unpack(x?.d), m = got[0]; if (got.length !== 1 || (m.t && unkind(m.t)) || now.care?.died) continue;
    const old = now.marks.find((o) => o.id === m.id), mine = now.marks.filter((o) => o.by === s.key);
    if (old) { // only its writer can change a mark. One that arrived in somebody's link waits for its writer to claim it.
      if (!x.mine || (old.key && old.key !== s.key)) continue;
      Object.assign(old, { key: s.key, who: s.who, d: pack([{ ...m, ink: m.ink || unpack(old.d)[0].ink }]) });
    } else if (now.removed.includes(m.id)) continue;
    else if (now.marks.length < MOST && mine.length < BROUGHT && (!x.mine || mine.filter((o) => o.key).length < OWN)) now.marks.push({ id: m.id, key: x.mine ? s.key : null, by: s.key, who: s.who, d: pack([m]) });
    else left.push(m.id);
  }
  const gone = ids(s.gone); now.marks = now.marks.filter((o) => !now.removed.includes(o.id) && !(gone.includes(o.id) && o.key === s.key && !unpack(o.d)[0].ink)); // removed by the rescuer, or rubbed out by its writer while still in pencil
  // What one browser gave to each line counts once, whether or not it wrote anything, and never goes down.
  // A tag belongs to the first browser that used it, for writing or for a gift, and nobody can give more to a line than the line costs.
  if (now.marks.some((o) => o.who === s.who && (o.key || o.by) !== s.key)) return left;
  const price = (now.bill || SEED_BILLS.find((b) => b.id === now.animal))?.lines, most = (l) => (price ? price[l]?.[1] || 0 : 20000);
  const gave = (Array.isArray(s.gifts) ? s.gifts.slice(0, 20) : []).filter((g) => Array.isArray(g) && Number.isInteger(g[0]) && g[0] >= 0 && g[0] < 20 && Math.min(money(g[1]), most(g[0])) > 0), g = Object.hasOwn(now.gifts, s.who) ? now.gifts[s.who] : null;
  if (gave.length && (g ? g.key === s.key : Object.keys(now.gifts).length < GIVERS)) { const lines = { ...g?.lines }; for (const [l, rm] of gave) lines[l] = Math.max(lines[l] || 0, Math.min(money(rm), most(l))); now.gifts[s.who] = { key: s.key, lines }; }
  return left;
}
