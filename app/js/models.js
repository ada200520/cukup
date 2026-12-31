// The notebook's models, run in plain JavaScript. No DOM here: the app, the server and the tests share this file.
let M = null;
export function setModels(json) { M = json; }
export const models = () => M;

const H = 30; // longest bill window, in days
const sigmoid = (x) => 1 / (1 + Math.exp(-x));

function rawScores(model, x) {
  const out = model.base.slice();
  for (const round of model.trees) {
    for (let k = 0; k < round.length; k++) {
      const t = round[k];
      let j = 0;
      while (t.f[j] >= 0) j = x[t.f[j]] <= t.t[j] ? t.l[j] : t.r[j];
      out[k] += t.v[j];
    }
  }
  return out;
}
export function predict(name, x) {
  const s = rawScores(M[name], x);
  if (s.length === 1) return sigmoid(s[0]);
  const top = Math.max(...s);
  const e = s.map((v) => Math.exp(v - top));
  const sum = e.reduce((a, b) => a + b, 0);
  return e.map((v) => v / sum);
}

// ---------- care model: how long will this animal wait? ----------
export const countWords = (text) => (String(text || '').trim().match(/\S+/g) || []).length;

export function careFeatures(p) {
  return [p.species === 'cat' ? 1 : 0, p.age, p.mixed ? 1 : 0, 0, p.gender, p.colors || 2, p.size, p.fur, p.vaccinated, p.dewormed,
    p.sterilized, p.health, p.quantity || 1, p.fee || 0, p.photos, p.video ? 1 : 0, p.words ?? countWords(p.story), p.listings || 1];
}
export function careForecast(p) {
  const probs = predict('care', careFeatures(p));
  const days = probs.reduce((a, q, i) => a + q * M.care_days[i], 0);
  const perDay = M.food_rm[p.species === 'cat' ? 'cat' : 'dog'];
  return { probs, longWait: probs[4], days: Math.round(days), perDay, foodRm: Math.round((days * perDay) / 5) * 5 };
}

// ---------- crowd model: chance that strangers still give at least RM c ----------
// b: {total, raised, gifts, last3, elapsed, days_left, followers, photos, is_cat, age, kind}
export function crowdFeatures(b, ask) {
  const pace = b.elapsed > 0 ? (b.raised / Math.max(b.elapsed, 1)) * b.days_left : 0;
  return [ask, b.days_left, b.elapsed, b.raised, b.gifts, b.last3, b.followers, b.photos, b.is_cat, b.age,
    b.kind === 'surgery' ? 1 : 0, b.kind === 'illness' ? 1 : 0, b.total, (pace + 1) / (ask + 1)];
}
// capped: this bill is larger than anything strangers brought in training. Above M.crowd_most the chance is 0, so a huge bill cannot promise huge gifts.
// ask: optional. The same forecast for only this many ringgit of what is missing, not for all of it.
export function crowdForecast(b, ask = Infinity) {
  const gap = Math.max(0, Math.min(b.total - b.raised, ask)), most = M.crowd_most, capped = gap > most, reach = Math.min(gap, most);
  if (gap === 0) return { gap, curve: M.pool.grid.map(() => 1), pFull: 1, shortfall: 0, variance: 0, expected: 0, capped };
  if (b.days_left <= 0) return { gap, curve: M.pool.grid.map(() => 0), pFull: 0, shortfall: gap, variance: 0, expected: 0, capped };
  const chance = (rm) => predict('crowd', crowdFeatures(b, Math.max(1, rm))), steps = M.pool.grid.map((q) => chance(reach * q));
  // chance the crowd stops inside each step, times what is then missing
  let prev = 1, mean = 0, sq = 0;
  steps.forEach((p, k) => {
    const s = Math.min(prev, p), miss = 1 - (M.pool.grid[k] - 0.05);
    mean += (prev - s) * miss; sq += (prev - s) * miss * miss; prev = s;
  });
  const shortfall = gap - reach + mean * reach, curve = capped ? M.pool.grid.map((q) => (gap * q > most ? 0 : chance(gap * q))) : steps;
  return { gap, curve, pFull: curve[curve.length - 1], shortfall, variance: Math.max(0, sq - mean * mean) * reach * reach, expected: gap - shortfall, capped };
}
// The first part of a bill that cannot wait: the first M.pool.first_part_rm ringgit, less the gifts so far. gap 0: gifts cover it, so it needs no promise.
export const firstPartGap = (b) => Math.max(0, Math.min(M.pool.first_part_rm, b.total) - b.raised);

// ---------- underwriter: which bills can the pool promise today? ----------
// open / promised: [{gap, shortfall, variance, pFull, isLong, urgent, days_left, part}]. part is optional, see below. Same rule as underwrite() in the notebook.
// An animal its clinic says cannot wait goes first. Within each group the order is the score. A bill that does not fit lets a smaller one go ahead.
// The pool can never owe more than the unpaid part of what it promised, so it never keeps more than that ready.
const day = (b) => Math.min(H, Math.max(0, b.days_left));
const hold = (mean, variance, gaps) => Math.min(mean * (1 + M.pool.shock) + M.pool.z * Math.sqrt(Math.max(0, variance)), gaps);
export function ladder(promised, cash, inflow, inflowDays = 99) {
  const zero = () => new Array(H + 1).fill(0), load = zero(), vari = zero(), gaps = zero();
  const add = (b) => { for (let d = day(b); d <= H; d++) { load[d] += b.shortfall; vari[d] += b.variance; gaps[d] += b.gap; } };
  promised.forEach(add);
  return { load, vari, gaps, add, fund: load.map((_, d) => cash + M.pool.inflow_share * inflow * Math.max(0, Math.min(d - 1, inflowDays))) };
}
// The first part, now. If an open bill also has a part, the answer has parts too: the bills whose first part the pool promises today. Without a part, nothing here changes. The call:
//   const part = { ...crowdForecast(b, firstPartGap(b)), held };          // held: true when the pool promised this part on an earlier day
//   const { accepted, parts } = underwrite([{ ...bill, part }], promised, cash, inflow);
// Leave held parts out of promised: they are counted here. canFinish() does need the held parts of the other bills in promised. When a bill is accepted, its part promise ends.
export function underwrite(open, promised, cash, inflow, inflowDays = 99) {
  const partOf = (b) => (b.urgent && b.part?.gap > 0 ? { ...b.part, days_left: b.days_left } : null), held = (b) => (b.part?.held ? partOf(b) : null);
  const { lam, long_w } = M.pool, { load, vari, gaps, add, fund } = ladder([...promised, ...open.map(held).filter(Boolean)], cash, inflow, inflowDays);
  const fits = (b) => { for (let d = day(b); d <= H; d++) if (hold(load[d] + b.shortfall, vari[d] + b.variance, gaps[d] + b.gap) > fund[d] + 1e-9) return false; return true; };
  const score = (b) => ((1 - b.pFull + lam) * (1 + long_w * (b.isLong ? 1 : 0))) / (b.shortfall + 15);
  const order = open.map((_, i) => i).sort((a, b) => !!open[b].urgent - !!open[a].urgent || score(open[b]) - score(open[a]) || a - b);
  const take = (b) => fits(b) && (add(b), true), accepted = [], parts = [];
  const whole = (b, p = held(b)) => (p ? { days_left: b.days_left, gap: b.gap - p.gap, shortfall: b.shortfall - p.shortfall, variance: b.variance - p.variance } : b); // a held part is taken out before the whole bill is tried
  for (const i of order) { if (take(whole(open[i]))) accepted.push(i); else if (partOf(open[i]) && !open[i].part.held && take(partOf(open[i]))) parts.push(i); }
  return { accepted, order, need: load.map((m, d) => hold(m, vari[d], gaps[d])), fund, ...(open.some((b) => b.part) ? { parts } : {}) };
}
// The same pool with no forecast: it must hold every unpaid ringgit. Smallest bills first, which promises the most of them.
export function withoutForecast(open, promised, cash, inflow) {
  const { gaps, fund } = ladder(promised, cash, inflow), out = [];
  for (const i of open.map((_, k) => k).sort((a, b) => open[a].gap - open[b].gap || a - b)) {
    const b = open[i]; let ok = true; for (let d = day(b); d <= H; d++) if (gaps[d] + b.gap > fund[d] + 1e-9) ok = false;
    if (ok) { for (let d = day(b); d <= H; d++) gaps[d] += b.gap; out.push(i); }
  }
  return out;
}
// Last day of a bill that was never promised: can the pool pay what is missing and still keep every promise?
export function canFinish(gap, promised, cash, inflow) {
  const { load, vari, gaps, fund } = ladder(promised, cash - gap, inflow);
  return gap <= cash && load.every((m, d) => hold(m, vari[d], gaps[d]) <= fund[d] + 1e-9);
}

// ---------- price check ----------
export function priceCheck(item, rm) {
  const ref = M.price.items[item];
  if (!ref || !(rm > 0)) return { known: false, flag: false };
  const z = (Math.log(rm) - ref[0]) / ref[1];
  return { known: true, z, flag: z > M.price.zcut, usual: Math.round(Math.exp(ref[0])), high: Math.round(Math.exp(ref[0] + M.price.zcut * ref[1])) };
}
export const priceItems = () => Object.keys(M.price.items);

// ---------- hand guard: was this drawn by a person? ----------
// strokes: [[x, y, ms], ...] on the 400 x 400 cone. Same ten numbers, in the same order, as hand_features() in the notebook.
// startMs: how long the cone was on screen before the first touch. sameNet: marks from this network in the last hour, this one included.
export function handFeatures(strokes, startMs, sameNet = 1) {
  strokes = strokes.filter((s) => s.length);
  const n = strokes.reduce((a, s) => a + s.length, 0), gaps = [], speed = [], took = [], turn = [], turnSpeed = []; let path = 0;
  for (const s of strokes) {
    let last = null;
    for (let i = 1; i < s.length; i++) {
      const a = s[i - 1], b = s[i], dx = b[0] - a[0], dy = b[1] - a[1], dt = (b[2] - a[2]) / 1000, length = Math.sqrt(dx * dx + dy * dy);
      path += length; gaps.push(dt); if (dt <= 0) { last = null; continue; }
      const v = length / dt; speed.push(v); took.push(dt); if (length === 0) { last = null; continue; }
      if (last) { turn.push(Math.abs(Math.atan2(last[0] * dy - last[1] * dx, last[0] * dx + last[1] * dy))); turnSpeed.push((last[2] + v) / 2); }
      last = [dx, dy, v];
    }
  }
  const sum = (x) => x.reduce((a, b) => a + b, 0), mean = (x) => (x.length ? sum(x) / x.length : 0), ratio = (p, q) => (q > 1e-9 ? p / q : 0);
  const spread = (x) => { const m = mean(x); return Math.sqrt(mean(x.map((q) => (q - m) ** 2))); };
  const z = strokes[strokes.length - 1], draw = n ? Math.max(0, (z[z.length - 1][2] - strokes[0][0][2]) / 1000) : 0;
  const mv = mean(speed), slow = sum(took.filter((_, i) => speed[i] < mv / 10)), mt = mean(turn), ms = mean(turnSpeed), cov = mean(turn.map((p, i) => (p - mt) * (turnSpeed[i] - ms)));
  return [startMs / 1000, draw, ratio(n, draw), path, Math.max(0, strokes.length - 1), ratio(spread(speed), mv), ratio(slow, sum(took)), ratio(cov, spread(turn) * spread(turnSpeed)), ratio(spread(gaps), mean(gaps)), sameNet];
}
// The step before the ten numbers, the same as tidy() in the notebook: round, keep points at least 9 ms apart (the last point of a stroke takes
// the place of a closer one), drop points where the finger had not moved. After it, a slow phone and a fast mouse look alike.
const THIN_MS = 9;
export function tidyHand(raw) {
  const strokes = raw.filter((s) => s.length), t0 = strokes[0]?.[0][2] || 0, r1 = (x) => Math.round(x * 10) / 10;
  return strokes.map((s) => {
    const q = s.map(([x, y, t]) => [r1(x), r1(y), Math.round(t - t0)]), k = [q[0]], z = q[q.length - 1];
    for (const p of q) if (p[2] - k[k.length - 1][2] >= THIN_MS) k.push(p);
    if (k[k.length - 1] !== z) { if (k.length > 1) k.pop(); k.push(z); }
    const out = [k[0]];
    for (const p of k.slice(1)) { const a = out[out.length - 1]; if (Math.max(Math.abs(p[0] - a[0]), Math.abs(p[1] - a[1])) > 0.25) out.push(p); }
    return out;
  });
}
// Four plain limits from the notebook: speed too even, clock too even, faster than a hand, too many marks from one network. They were better than a
// trained model on scripts of a new kind. They stop careless scripts, not someone who copies hand movement.
export function guardScore(x) {
  const L = M.guard_limits, held = x[5] < L.speed_cv || x[8] < L.gap_cv || x[3] / Math.max(x[1], 0.001) > L.speed || x[9] > L.same_net;
  return { risk: held ? 1 : 0, held };
}
