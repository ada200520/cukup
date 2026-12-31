// The browser models must give the same numbers as the notebook. Run: node --test tests/
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as m from '../app/js/models.js';
const read = (f) => JSON.parse(readFileSync(new URL(`../app/models/${f}`, import.meta.url)));
m.setModels(read('models.json'));
const parity = read('parity.json');
for (const name of ['care', 'crowd']) {
  test(`${name}: same answers as scikit-learn on 200 rows`, () => {
    let worst = 0;
    parity[name].X.forEach((x, i) => {
      const p = [m.predict(name, x)].flat(), y = [parity[name].y[i]].flat();
      p.forEach((v, k) => { worst = Math.max(worst, Math.abs(v - y[k])); });
    });
    assert.ok(worst < 2e-3, `largest difference ${worst}`);
  });
}
test('crowd forecast: same shortfall, spread and full chance as the notebook', () => {
  for (const key of ['underwrite', 'underwrite_small', 'underwrite_none']) parity[key].bills.forEach((b, i) => {
    const f = m.crowdForecast(b), u = parity[key];
    assert.ok(Math.abs(f.shortfall - u.m[i]) < 1.5, `bill ${i}: ${f.shortfall} vs ${u.m[i]}`);
    assert.ok(Math.abs(Math.sqrt(f.variance) - Math.sqrt(u.v[i])) < 1.5, `bill ${i}`);
    assert.ok(Math.abs(f.pFull - u.p_full[i]) < 2e-3); assert.equal(f.capped, f.gap > m.models().crowd_most);
  });
});
test('a huge bill cannot be forecast to bring huge gifts', () => {
  const most = m.models().crowd_most, b = parity.big_bills; assert.ok(b.capped.includes(true) && b.capped.includes(false));
  b.bills.forEach((x, i) => {
    const f = m.crowdForecast(x), close = Math.abs(f.shortfall - b.m[i]);
    assert.ok(close < 1.5, `RM ${x.total}: ${f.shortfall} vs ${b.m[i]}`); assert.ok(Math.abs(Math.sqrt(f.variance) - Math.sqrt(b.v[i])) < 1.5); assert.ok(Math.abs(f.pFull - b.p_full[i]) < 2e-3); assert.equal(f.capped, b.capped[i]);
    assert.ok(f.expected >= 0 && f.expected <= most); f.curve.forEach((p, k) => { if (x.total * m.models().pool.grid[k] > most) assert.equal(p, 0); });
  });
});
const asBills = (u, ticks = u.urgent) => u.bills.map((b, i) => ({ gap: u.gap[i], shortfall: u.m[i], variance: u.v[i], pFull: u.p_full[i], isLong: u.is_long[i], days_left: b.days_left, urgent: ticks?.[i] }));
const decide = (u, all) => m.underwrite(all.slice(0, u.n_open), all.slice(u.n_open), u.cash, u.inflow).accepted;
for (const key of ['underwrite', 'underwrite_small', 'underwrite_none']) test(`${key}: promises the same bills in the same order as the notebook`, () => {
  const u = parity[key], all = asBills(u);
  assert.ok(u.accepted.length); if (key === 'underwrite_none') assert.equal(u.n_open, all.length);
  assert.deepEqual(decide(u, all), u.accepted);
});
test('underwrite_urgent: urgent bills go first, in the same order as the notebook', () => {
  const u = parity.underwrite_urgent, open = u.urgent.slice(0, u.n_open), yes = new Set(u.accepted);
  assert.deepEqual(decide(u, asBills(u)), u.accepted);
  assert.notDeepEqual(decide(u, asBills(u, [])), u.accepted, 'the same pool without the ticks decides something else');
  const kinds = u.accepted.map((i) => open[i]); assert.deepEqual(kinds, [...kinds].sort((a, b) => b - a), 'every urgent yes comes before the others');
  assert.ok(open.some((x, i) => x && !yes.has(i)) && kinds.includes(false), 'an urgent bill that does not fit waits, and others still go ahead');
});
// The first part, now: a bill that cannot wait and does not fit gets a promise for its first ringgit.
const parts = (u) => asBills(u).map((b, i) => (i < u.n_open ? { ...b, part: { gap: u.part_gap[i], shortfall: u.part_m[i], variance: u.part_v[i], held: u.held[i] } } : b));
test('first part: the forecast for the first ringgit is the same as in the notebook', () => {
  for (const u of parity.first_part) u.bills.slice(0, u.n_open).forEach((b, i) => {
    if (!u.urgent[i]) return; assert.equal(m.firstPartGap(b), u.part_gap[i], `bill ${i}`); assert.equal(u.part_rm, m.models().pool.first_part_rm);
    const f = m.crowdForecast(b, m.firstPartGap(b)); assert.equal(f.gap, u.part_gap[i]); assert.ok(f.shortfall <= f.gap); assert.ok(Math.abs(f.shortfall - u.part_m[i]) < 1.5, `bill ${i}: ${f.shortfall} vs ${u.part_m[i]}`); assert.ok(Math.abs(Math.sqrt(f.variance) - Math.sqrt(u.part_v[i])) < 1.5, `bill ${i}`);
  });
});
test('first part: the same bills get the whole promise and the same bills get a part, in the same order as the notebook', () => {
  assert.ok(parity.first_part.length >= 3); assert.equal(m.models().pool.first_part_tried, 'at once'); const seen = { both: 0, whole: 0, kept: 0, refused: 0, freed: 0, small: 0 };
  for (const u of parity.first_part) {
    const all = parts(u), r = m.underwrite(all.slice(0, u.n_open), all.slice(u.n_open), u.cash, u.inflow); assert.deepEqual(r.accepted, u.accepted); assert.deepEqual(r.parts, u.parts);
    assert.ok(r.parts.length && r.accepted.length); if (r.parts.length >= 3 && r.accepted.some((i) => u.urgent[i]) && r.accepted.some((i) => !u.urgent[i])) seen.both++; assert.ok(r.need.every((x, d) => x <= r.fund[d] + 1e-6), 'the pool holds enough for every day');
    for (const i of r.parts) assert.ok(u.urgent[i] && !u.held[i] && u.part_gap[i] > 0 && !r.accepted.includes(i), 'only urgent bills, once, and not next to a whole promise');
    u.held.forEach((h, i) => {
      if (!u.urgent[i] || !(u.part_gap[i] > 0)) return; const whole = r.accepted.includes(i); if (u.bills[i].total < u.part_rm) seen.small++;
      if (!h) { if (!whole && !r.parts.includes(i)) seen.refused++; return; } seen[whole ? 'whole' : 'kept']++; if (!whole) return;
      // the same morning, but this bill's own part stays in the ladder while the whole bill is tried: all of the part, or only its variance
      const without = (left) => !m.underwrite(all.slice(0, u.n_open).map((b, k) => (k === i ? { ...b, part: undefined } : b)), [...all.slice(u.n_open), { ...left, days_left: all[i].days_left }], u.cash, u.inflow).accepted.includes(i), { gap, shortfall, variance } = all[i].part;
      if (without({ gap, shortfall, variance }) && without({ gap: 0, shortfall: 0, variance })) seen.freed++;
    });
  }
  assert.ok(seen.both >= 2, 'mornings with three new parts, and whole promises for urgent bills and for others'); assert.ok(seen.whole && seen.kept, 'one bill with a part got the whole, and one kept its part');
  assert.ok(seen.refused, 'a first part is refused when the pool has no room for it'); assert.ok(seen.freed, 'a bill gets the whole only because its own part is taken out first'); assert.ok(seen.small, 'an urgent bill smaller than the first part');
});
test('first part: the whole bill is tried first, and a bill never counts next to its own part', () => {
  const b = { gap: 300, shortfall: 280, variance: 2500, pFull: 0.1, isLong: false, days_left: 10, urgent: true }, part = { gap: 100, shortfall: 80, variance: 400 };
  for (const held of [false, true]) { const r = m.underwrite([{ ...b, part: { ...part, held } }], [], 300, 0); assert.deepEqual([r.accepted, r.parts], [[0], []], 'the pool has every ringgit of the whole bill'); }
  assert.deepEqual(m.underwrite([{ ...b, part: { ...part, held: false } }], [], 100, 0).parts, [0], 'a part never needs more than its own RM100');
});
test('last day: the pool pays only if every other promise stays safe', () => {
  const p = [{ gap: 100, shortfall: 100, variance: 0, days_left: 5 }]; assert.deepEqual([m.canFinish(100, p, 150, 0), m.canFinish(100, p, 200, 0), m.canFinish(100, [], 50, 0)], [false, true, false]);
});
test('first part: a caller that does not use it gets exactly the same answer as before', () => {
  for (const u of [...['underwrite', 'underwrite_urgent', 'underwrite_small', 'underwrite_none'].map((k) => parity[k]), ...parity.first_part]) {
    const all = asBills(u), open = all.slice(0, u.n_open), prom = all.slice(u.n_open), r = m.underwrite(open, prom, u.cash, u.inflow); assert.deepEqual(Object.keys(r), ['accepted', 'order', 'need', 'fund']); assert.deepEqual(r.accepted, u.accepted_without_parts || u.accepted);
    const zero = m.underwrite(open.map((b) => ({ ...b, part: { gap: 0, shortfall: 0, variance: 0, held: false } })), prom, u.cash, u.inflow); assert.deepEqual(zero, { ...r, parts: [] }, 'parts that gifts have covered change nothing');
    const calm = m.underwrite(open.map((b) => ({ ...b, urgent: false, part: { gap: 50, shortfall: 20, variance: 100, held: false } })), prom, u.cash, u.inflow); assert.deepEqual(calm.parts, [], 'a bill that can wait never gets a part');
    u.bills.forEach((b) => assert.deepEqual(m.crowdForecast(b, b.total), m.crowdForecast(b)));
  }
});
test('hand: the browser thins and measures a drawing exactly as the notebook does, and holds the same ones', () => {
  const h = parity.hand; assert.ok(h.drawings.length >= 20); assert.ok(h.drawings.some((d) => d.y) && h.drawings.some((d) => !d.y));
  h.drawings.forEach((d, i) => {
    const p = m.tidyHand(d.raw); assert.deepEqual(p, d.points, `drawing ${i}`); assert.deepEqual(m.tidyHand(p), p, `drawing ${i}: a second pass changes nothing`);
    const x = m.handFeatures(p, d.start_ms, d.same_net); x.forEach((v, k) => { const e = Math.abs(v - d.x[k]) / Math.max(1, Math.abs(d.x[k])); assert.ok(e < 1e-6, `drawing ${i}, ${h.features[k]}: ${v} vs ${d.x[k]}`); });
    const g = m.guardScore(x); assert.equal(g.held, d.y === 1, `drawing ${i}`); assert.equal(g.risk, d.y);
  });
});
test('hand: points come out at least 9 ms apart, and a fast mouse is not punished for being fast', () => {
  for (const d of parity.hand.drawings) for (const s of m.tidyHand(d.raw)) for (let i = 1; i < s.length; i++) assert.ok(s[i][2] - s[i - 1][2] >= 9 || s.length === 2);
  // one curve with a slow start and end and two bends, reported at 60 to 1,000 points a second: the same hand, so the same answer
  const curve = (hz) => { const s = []; for (let t = 0; t <= 1400; t += 1000 / hz) { const u = t / 1400, w = u - Math.sin(2 * Math.PI * u) / (2 * Math.PI); s.push([80 + 240 * w, 200 + 60 * Math.sin(5 * w), t + 5000]); } return [s]; };
  for (const hz of [60, 90, 120, 240, 500, 1000]) assert.equal(m.guardScore(m.handFeatures(m.tidyHand(curve(hz)), 2500, 1)).held, false, `${hz} points a second`);
});
test('each of the four plain limits holds on its own', () => {
  const L = m.models().guard_limits, person = parity.hand.drawings.find((d) => !d.y && d.x[5] > L.speed_cv && d.x[8] > 2 * L.gap_cv).x.slice(); person[9] = 1; assert.equal(m.guardScore(person).held, false);
  for (const [k, v] of [[5, L.speed_cv * 0.9], [8, L.gap_cv * 0.9], [3, person[1] * L.speed * 1.1], [9, L.same_net + 1]]) { const x = person.slice(); x[k] = v; assert.deepEqual(m.guardScore(x), { risk: 1, held: true }); }
});
test('a bill with no gap, no days or nonsense input does not break the forecast', () => {
  const b = { total: 100, raised: 100, gifts: 1, last3: 0, elapsed: 1, days_left: 3, followers: 0, photos: 0, is_cat: 0, age: 1, kind: 'x' };
  assert.equal(m.crowdForecast(b).pFull, 1);
  assert.equal(m.crowdForecast({ ...b, raised: 0, days_left: 0 }).shortfall, 100);
  assert.equal(m.priceCheck('Unknown thing', 10).known, false);
  assert.equal(m.priceCheck('X-ray', -4).known, false);
  assert.equal(m.priceCheck('X-ray', 1200).flag, true);
});
// The numbers the entry quotes from metrics.json must agree with each other.
const metrics = read('metrics.json'), sum = (rows) => rows.reduce((a, r) => a + r[2], 0);
test('money: the rows add up, messages are a cost, and the two extra totals follow from the rows', () => {
  const { rows, total, range, all_low, all_low_rows, from_the_cone } = metrics.money_plain, of = (k) => rows.find((r) => r[0].startsWith(k))[2];
  assert.ok(rows.every((r) => Number.isInteger(r[2]))); assert.equal(sum(rows), total); assert.equal(sum(all_low_rows), all_low);
  assert.ok(of('Messages') < 0 && of('Bank fees') < 0); assert.equal(from_the_cone, of('Writers') + of('Friends') + of('Sponsor') + of('Messages'));
  assert.ok(all_low < range[0] && range[0] < total && total < range[1]);
});
test('clinic terms: the same markets for every case, a counted loan is always paid, and the app offers no deposit', () => {
  const t = metrics.clinic_terms, c = t.cases; assert.ok(t.markets >= 400); assert.equal(t.in_the_app_today, false); assert.equal(m.models().pool.deposit, undefined);
  for (const who of ['ours', 'holds_every_ringgit']) {
    for (const k of ['no_deposit', 'deposit_rule_unchanged', 'deposit_rule_counts_the_loan', 'animals_die', 'bills_grow', 'animals_die_no_deposit']) { const x = c[k][who]; assert.ok(x['yes_in_2_days_%'].mean > 0 && x.saved_per_100_bills.mean > 0); if (k !== 'deposit_rule_unchanged') assert.equal(x.pools_that_could_not_pay_a_deposit_that_day.pools, 0, k); }
    const { case: a, ...grow } = c.bills_grow, { case: b, ...counted } = c.deposit_rule_counts_the_loan; assert.deepEqual(grow[who], counted[who], 'the pool never pays above the confirmed amount');
    assert.ok(t.bills_that_grow[who].RM_unpaid_per_100_bills > 0);
  }
});
test('first part: the numbers from the notebook agree with each other and with the app', () => {
  const f = metrics.first_part, close = (a, b, e = 0.02) => assert.ok(Math.abs(a - b) <= e, `${a} vs ${b}`); assert.equal(f.first_part_RM, m.models().pool.first_part_rm); assert.equal(f.tried, m.models().pool.first_part_tried); assert.ok(f.markets >= 2000); assert.equal(f.guess_share_marked_urgent, metrics.urgent_first.guess_share_marked_urgent);
  const { markets, who_can_be_urgent, ...shares } = f.if_clinics_mark_more_bills; assert.ok(markets >= 1000); assert.equal(who_can_be_urgent, metrics.urgent_first.who_can_be_urgent); assert.deepEqual(Object.keys(shares), ['25%', '50%', '100%']);
  for (const [x, bills] of [...[f, f.no_forecast_keeps_every_ringgit, f.pool_twice_as_large, f['giving_40%_below_the_forecast'], f.first_part_of_RM200].map((x) => [x, f.markets * f.bills_per_market]), ...Object.values(shares).map((x) => [x, markets * f.bills_per_market])]) {
    const { urgent, others } = x.saved_bills; for (const g of [urgent, others]) { assert.equal(g.with_the_first_part - g.today, g.difference); assert.ok(g.range[0] <= g.difference && g.difference <= g.range[1]); }
    for (const k of ['today', 'with_the_first_part']) close((100 * (urgent[k] + others[k])) / bills, x[k].saved_per_100.mean, 0.006); // the two groups are all bills
    for (const [k, d] of Object.entries(x.difference)) { close(d.mean, x.with_the_first_part[k].mean - x.today[k].mean); assert.ok(d.range[0] <= d.mean && d.mean <= d.range[1], k); }
    for (const [who, late] of Object.entries(x.pools_that_ever_paid_late)) { close(late['share_%'], (100 * late.pools) / late.of, 0.006); close(late['share_%'], x[who]['pools_ever_paid_late_%'].mean, 0.006); assert.ok(late['95%_interval'][0] <= late['share_%'] && late['share_%'] <= late['95%_interval'][1]); }
    if (!x.parts) continue; assert.ok(x.parts['chance_that_strangers_finish_the_bill_under_1%_at_the_promise_%'].mean <= x.parts['chance_that_strangers_finish_the_bill_under_10%_at_the_promise_%'].mean); assert.ok(x.parts['never_finished_and_first_part_only_from_gifts_%'].mean <= x.parts['bill_never_finished_%']);
    close(x.parts['bill_paid_in_full_in_the_end_%'] + x.parts['bill_never_finished_%'], 100, 0.11); assert.equal(x.today.RM_to_parts_of_unfinished_bills_per_100_bills.mean, 0);
  }
  assert.ok(f.parts.average_RM_kept_ready_on_the_day_of_the_promise.mean < f.first_part_RM); close(f.of_every_100_bills.fewer_bills_saved, -f.difference.saved_per_100.mean);
  const c = f.choice, ok = (r) => r['pools that ever paid late, %'] <= c['limit_pools_late_%'], lost = (r) => r['bills saved per 100, less than today'], used = c.table.find((r) => r['first part, RM'] === f.first_part_RM && r.tried === f.tried);
  assert.equal(c.table.filter((r) => ok(r) && lost(r) <= c.limit_fewer_saved_per_100).length, c.settings_that_pass); assert.ok(ok(used)); assert.ok(lost(used) <= Math.min(...c.table.filter(ok).map(lost)) + 0.051, 'no setting loses clearly fewer saved bills');
});
test('hosting: the free limit follows from the requests, and the number we quote is rounded down', () => {
  const { facts, guesses, quiet_cones: q, busy_cones: b, free_up_to_about_monthly_users: quoted, by_visits_per_user_a_month: visits } = metrics.hosting; assert.equal(guesses.visits_per_user_a_month, 1); assert.deepEqual(visits[1], q);
  for (const n of [2, 4]) { const x = visits[n]; assert.equal(x.worker_requests_per_1000_users_a_month, n * q.worker_requests_per_1000_users_a_month); assert.ok(Math.abs(x.monthly_users_inside_the_free_limit - q.monthly_users_inside_the_free_limit / n) <= 1); assert.ok(x.rounded_down <= x.monthly_users_inside_the_free_limit); } assert.equal(q.times_one_open_cone_asks, 1 + 40 + (guesses.minutes_it_stays_open * 60 - 160) / 20);
  for (const x of [q, b]) { assert.equal(x.worker_requests_per_1000_users_a_month, 1000 + 1000 * guesses.share_who_open_a_shared_cone * x.times_one_open_cone_asks); assert.ok((x.monthly_users_inside_the_free_limit / 1000) * x.worker_requests_on_the_busiest_day_per_1000_users <= facts.free_requests_a_day_worker); assert.ok(x.durable_object_requests_per_1000_users_a_month <= x.worker_requests_per_1000_users_a_month); }
  assert.ok(quoted === q.rounded_down && quoted <= q.monthly_users_inside_the_free_limit && b.rounded_down < quoted);
});
