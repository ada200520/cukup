// Plays the app like a visitor, a friend, a monthly giver and a rescuer. Run: node --test tests/
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { launch } from './browser.mjs';
import { serve } from './serve.mjs';
import { draw } from './draw.mjs';
let srv, br;
before(async () => { srv = await serve(); br = await launch(); });
after(async () => { await br.close(); srv.close(); });
const KEY = 'cukup-demo-v6', PHONE = { width: 390, height: 844 };
const open = async (hash = '#/', opt = {}) => {
  const c = await br.newContext({ viewport: PHONE, ...opt }), p = await c.newPage(), errors = []; p.setDefaultTimeout(9000);
  p.on('pageerror', (e) => errors.push(e.message)); p.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  await p.goto(`${srv.url}/${hash}`); await p.waitForSelector('main h1, main h2'); return { p, c, errors };
};
const saved = (p) => p.evaluate((k) => JSON.parse(localStorage.getItem(k)), KEY);
const inked = (p) => p.waitForFunction(() => document.querySelector('#cone .inked[data-m]') && !document.querySelector('#under #strip'));
const payStrip = async (p) => { await p.click('#strip .btn'); await p.waitForSelector('#under h2:not(#strip h2)'); };
const write = async (p, o) => { await draw(p, { pace: 0, ...o }); await p.waitForSelector('#strip'); };
const sideways = (p) => p.evaluate(() => document.documentElement.scrollWidth - innerWidth);

test('app', { concurrency: 8 }, async (s) => {
  const only = process.env.ONLY, t = (n, f) => (only && !n.includes(only) ? null : s.test(n, { timeout: 45000 }, f)); // ONLY='part of a name' runs one test
  await Promise.all([
    t('a visitor writes in pencil, pays, and it turns to ink that survives a reload', async () => {
      const { p, c, errors } = await open(); await write(p); assert.match(await p.textContent('#strip h2'), /in pencil/); let d = await saved(p); assert.equal(d.marks.kopi.length, 1); assert.equal(d.marks.kopi[0].ink, false); assert.equal(d.payments.length, 0);
      await payStrip(p); d = await saved(p); assert.equal(d.payments.length, 1); assert.equal(d.marks.kopi[0].ink, true); await p.reload(); await p.goto(`${srv.url}/#/bill/kopi`); await p.waitForSelector(`#cone .inked[data-m="${d.marks.kopi[0].id}"]`); assert.deepEqual(errors, []); await c.close();
    }),
    t('nobody has to pay: pencil can stay, and it can still be passed on', async () => {
      const { p, c } = await open(); await write(p, { fish: false }); await p.click('[data-act="leave"]'); await p.waitForSelector('#under [data-act="pass"]'); const d = await saved(p); assert.equal(d.payments.length, 0); assert.equal(d.marks.kopi[0].ink, false); await c.close();
    }),
    t('rubbing out stroke by stroke ends with nothing saved and nothing asked', async () => {
      const { p, c } = await open(); await write(p, { text: 'hi', fish: false }); for (let i = 0; i < 12 && await p.locator('[data-act="rub"]').isVisible(); i++) await p.click('[data-act="rub"]');
      const d = await saved(p); assert.deepEqual(d.marks.kopi, []); assert.deepEqual(d.mine, []); assert.equal(await p.locator('#strip').count(), 0); assert.equal(await p.locator('#cone .live').count(), 0); assert.ok(await p.locator('[data-act="type"]').isVisible());
      await write(p, { text: 'ok', fish: false }); assert.equal((await saved(p)).marks.kopi.length, 1); await c.close();
    }),
    t('a friend opens the link: sees the writing, gets no money, adds a mark, and it goes back', async () => {
      const a = await open(); await write(a.p); await payStrip(a.p); await a.p.click('[data-act="pass"]'); const url = await a.p.inputValue('#link'); assert.ok(url.length < 700, `${url.length}`); const mine = (await saved(a.p)).marks.kopi[0].id;
      const b = await open(); await b.p.goto(url); await b.p.waitForSelector(`#cone [data-m="${mine}"]`); assert.match(await b.p.textContent('h1'), /Someone you know/); let d = await saved(b.p); assert.equal(d.payments.length, 0); assert.equal(b.p.url().includes('/cone/'), false); assert.deepEqual(d.mine, []);
      await b.p.waitForTimeout(3000); await b.p.click('[data-act="type"]'); await b.p.fill('[name="w"]', '小明'); await b.p.click('#typed .btn'); await b.p.waitForSelector('#strip'); await b.p.click('[data-act="leave"]'); await b.p.click('#under [data-act="pass"]'); const back = await b.p.inputValue('#link');
      await a.p.goto(back); await a.p.waitForFunction(() => document.querySelectorAll('#cone [data-m]').length === 4); d = await saved(a.p); assert.equal(d.marks.kopi.length, 2); assert.equal(d.marks.kopi.find((m) => m.id === mine).ink, true); assert.equal(d.payments.length, 1); assert.deepEqual([...a.errors, ...b.errors], []); await a.c.close(); await b.c.close();
    }),
    t('three people on one cone: two draw at the same moment, and every screen ends with the same readable cone', async () => {
      const a = await open(); await write(a.p); await payStrip(a.p); await a.p.click('[data-act="pass"]'); const url = await a.p.inputValue('#link'), two = await Promise.all([open(), open()]); await Promise.all(two.map(async (x) => { await x.p.goto(url); await x.p.waitForSelector('#cone svg'); })); await two[0].p.waitForTimeout(3200);
      await Promise.all(two.map((x, i) => write(x.p, { text: ['Mei', 'Lim'][i], fish: false }))); const all = [a, ...two], wake = () => Promise.all(all.map((x) => x.p.evaluate(() => document.dispatchEvent(new Event('visibilitychange'))))); for (let i = 0; i < 6; i++) { await wake(); await a.p.waitForTimeout(900); }
      const spots = await Promise.all(all.map((x) => x.p.evaluate(async () => { const { collides, middleOf } = await import('/js/cone.js'), st = await import('/js/store.js'), m = st.marks('kopi').filter((y) => !y.staff); return { n: m.length, hit: m.some((y, i) => collides(y, m.filter((_, j) => j !== i))), at: Object.fromEntries(m.map((y) => [y.id, Math.round(middleOf(y) * 20) / 20])) }; })));
      for (const s0 of spots) { assert.equal(s0.n, 3); assert.equal(s0.hit, false, 'nobody writes over anybody'); for (const [id, x] of Object.entries(s0.at)) assert.ok(Math.abs(x - spots[0].at[id]) < .11, 'the same place on every screen'); } assert.deepEqual(all.flatMap((x) => x.errors), []); for (const x of all) await x.c.close();
    }),
    t('a finger that comes down just beside the plastic still writes', async () => {
      const { p, c } = await open(), b = await p.locator('#cone svg').boundingBox(), at = (x, y) => [b.x + (x / 400) * b.width, b.y + (y / 400) * b.height]; for (const from of [86, 198]) { await p.mouse.move(...at(200, 200 + from)); await p.mouse.down(); for (let i = 1; i <= 12; i++) await p.mouse.move(...at(200 + i * 2, 200 + from + (142 - from) * (i / 12))); await p.mouse.up(); }
      assert.equal(await p.locator('#cone .live path').count(), 2); await c.close();
    }),
    t('the form asks what the forecast needs, and refuses a price that can be read in two ways', async () => {
      const { p, c } = await open('#/post'); await p.fill('[data-l="0"][data-k="rm"]', '1.200,50'); await p.locator('[data-l="0"][data-k="rm"]').blur(); const long = () => p.locator('.waits div:last-child .n').textContent().then((x) => parseInt(x, 10)); await p.fill('[data-l="0"][data-k="rm"]', '50'); await p.fill('[data-l="1"][data-k="rm"]', '250'); await p.waitForSelector('.waits');
      const mixed = await long(); await p.selectOption('[name="breed"]', 'pure'); await p.waitForTimeout(300); const pure = await long(); assert.ok(pure < mixed - 10, `${mixed} ${pure}`); await p.selectOption('[name="fur"]', '3'); await p.waitForTimeout(300); assert.notEqual(await long(), pure); await c.close();
    }),
    t('hostile links open the page and add nothing', async () => {
      const { p, c, errors } = await open(); let hit = false; p.on('dialog', (d) => { hit = true; d.dismiss(); });
      for (const x of ['1<img src=x onerror=alert(1)>', '%E0%A4%A', '1zzzzzzzzzzzzzz', '../../x', '1'.repeat(4000)]) { await p.goto('about:blank'); await p.goto(`${srv.url}/#/cone/kopi/${x}`); await p.waitForSelector('#cone svg'); }
      await p.goto(`${srv.url}/#/cone/nobody/1abc`); await p.waitForSelector('main h1'); assert.equal(hit, false); assert.deepEqual(errors, []); await c.close();
    }),
    t('the days pass: a word from the rescuer, the cone comes off with the writing on it, the bill is paid', async () => {
      const { p, c, errors } = await open(); await write(p); await payStrip(p); await p.goto(`${srv.url}/#/bill/kopi`); const seen = [];
      for (let i = 0; i < 5 && await p.locator('[data-act="jump"]').count(); i++) { await p.click('[data-act="jump"]'); await p.waitForTimeout(150); seen.push(await p.textContent('h1')); }
      assert.ok(seen.some((x) => /cone is off/.test(x)), seen.join(' | ')); assert.match(await p.textContent('main'), /needs a home/); await p.waitForSelector('.stamp.cukup'); assert.equal(await p.locator('#cone [data-m]').count(), 4); assert.deepEqual(errors, []); await c.close();
    }),
    t('when an animal dies the page goes quiet', async () => {
      const { p, c } = await open('#/care/bolt'); await p.click('summary'); await p.click('[data-act="sure"]'); await p.click('[data-act="back"]'); await p.click('summary'); await p.click('[data-act="sure"]'); await p.click('[data-what="died"]'); await p.waitForSelector('.stage-died'); assert.match(await p.textContent('h1'), /Bolt died/); assert.match(await p.textContent('.meet'), /the pool pays the last RM\d+ on the due date, day \d+/); assert.match(await p.textContent('.bill .total'), /The pool pays the last RM\d+/); assert.equal(await p.locator('#cone textPath[href="#rim"]').count(), 0);
      assert.equal(await p.locator('[data-act="pass"], [data-act="pay"], [data-act="type"], [data-act="jump"], #strip, .stamp.cukup').count(), 0); await p.goto(`${srv.url}/#/`); await p.waitForSelector('.pile'); assert.doesNotMatch(await p.evaluate(() => [...document.querySelectorAll('.pile')][0].textContent), /Bolt/); await c.close();
    }),
    t('wrong amounts are refused with a reason', async () => {
      const { p, c } = await open('#/bill/milo'); await p.locator('button.line').first().click(); await p.locator('[value="other"]').check({ force: true });
      for (const [v, re] of [['', /Enter an amount/], ['0.5', /RM1 or more/], ['-5', /RM1 or more/], ['999999', /only RM/], ['abc', /Enter an amount/]]) { await p.fill('[name="own"]', v); await p.click('#pay-go'); assert.match(await p.textContent('#pay-err'), re, `amount "${v}"`); }
      await p.fill('[name="own"]', 'RM 12.50'); assert.match(await p.textContent('#pay-go'), /RM12\.63/); await p.click('#pay-go'); await p.waitForSelector('dialog:not([open])', { state: 'attached' }); assert.match(await p.textContent('.total'), /RM627\.50/); await c.close();
    }),
    t('a gift larger than its line spills onto the next line and the bill still adds up', async () => {
      const { p, c } = await open('#/bill/kopi'); await p.locator('button.line').first().click(); await p.locator('[value="other"]').check({ force: true }); await p.fill('[name="own"]', '100'); await p.click('#pay-go');
      await p.waitForFunction(() => /RM290/.test(document.querySelector('.total').textContent)); assert.equal(await p.locator('.line.done').count(), 1); await c.close();
    }),
    t('a monthly plan starts, shows in the pool, and stops', async () => {
      const { p, c } = await open('#/plan'); await p.locator('#plan [value="50"]').check({ force: true }); await p.click('#plan .btn'); await p.waitForSelector('text=You give RM50 a month');
      await p.goto(`${srv.url}/#/pool`); assert.match(await p.textContent('.ledger'), /Your monthly plan/); await p.goto(`${srv.url}/#/plan`); await p.click('[data-act="stop"]'); await p.waitForSelector('#plan'); await c.close();
    }),
    t('a rescuer posts a new bill; it waits for the clinic; padded and split prices go to a person; the invoice cannot be used twice', async () => {
      const { p, c, errors } = await open('#/post'); await p.click('#post .btn'); assert.match(await p.textContent('#post-err'), /things to fix/);
      const fill = async () => { for (const [k, v] of Object.entries({ name: 'Bobo', story: 'Found by the road with a cut paw and a fever.', invoice: 'KB-77', rescuer: 'Sara' })) await p.fill(`#post [name="${k}"]`, v); await p.selectOption('#post [name="clinic"]', 'Vet Kecil Shah Alam'); };
      await fill(); await p.selectOption('[data-l="1"][data-k="item"]', 'Medicine'); await p.fill('[data-l="0"][data-k="rm"]', '50'); await p.fill('[data-l="1"][data-k="rm"]', '110'); assert.doesNotMatch(await p.textContent('#preview'), /A person/);
      for (let i = 2; i < 5; i++) { await p.click('[data-act="addline"]'); await p.fill(`[data-l="${i}"][data-k="rm"]`, '110'); } assert.match(await p.textContent('#preview'), /A person will look at it first.*RM440/s); for (let i = 4; i > 1; i--) await p.click(`[data-act="dropline"][data-i="${i}"]`);
      await p.fill('[data-l="1"][data-k="rm"]', '60'); await p.click('#post .btn:not([data-act])'); await p.waitForSelector('text=Waiting for the clinic'); assert.equal(await p.locator('button.line').count(), 0); assert.equal(await p.locator('.stamp:not(.wait)').count(), 0); await p.click('[data-act="approve"]'); await p.waitForSelector('button.line');
      await p.goto(`${srv.url}/#/post`); await fill(); await p.fill('#post [name="invoice"]', 'kb 77'); await p.fill('[data-l="0"][data-k="rm"]', '50'); await p.fill('[data-l="1"][data-k="rm"]', '60'); await p.click('#post .btn');
      assert.match(await p.textContent('[data-err="invoice"]'), /already posted, for Bobo/); assert.deepEqual(errors, []); await c.close();
    }),
    t('a clinic nobody has checked gets no promise and no money', async () => {
      const { p, c, errors } = await open('#/post'); for (const [k, v] of Object.entries({ name: 'Bobo', story: 'Found by the road with a cut paw and a fever.', invoice: '1', rescuer: 'Sara' })) await p.fill(`#post [name="${k}"]`, v);
      await p.selectOption('#post [name="clinic"]', 'other'); await p.fill('[data-l="0"][data-k="rm"]', '50'); await p.fill('[data-l="1"][data-k="rm"]', '60'); await p.click('#post .btn'); assert.match(await p.textContent('[data-err="other"]'), /name of the clinic/);
      await p.fill('#post [name="other"]', 'Klinik Tak Wujud'); assert.match(await p.textContent('#preview'), /calls the clinic first/); await p.click('#post .btn'); await p.waitForSelector('text=A person is checking this bill'); assert.match(await p.textContent('main'), /Klinik Tak Wujud is not on the list yet/);
      assert.equal(await p.locator('button.line').count(), 0); assert.equal((await saved(p)).promised.some((x) => x.startsWith('p-')), false); assert.deepEqual(errors, []); await c.close();
    }),
    t('a friend\'s writing can be hidden, and a rude word is refused', async () => {
      const { p, c, errors } = await open(); await write(p); await payStrip(p); await inked(p); await p.click('[data-act="pass"]'); const url = await p.inputValue('#link');
      const q = await (await br.newContext({ viewport: PHONE })).newPage(); await q.goto(url); await q.waitForSelector('[data-act="wrote"]'); await q.click('[data-act="type"]'); await q.fill('#typed [name="w"]', 'b0doh babi'); await q.click('#typed .btn'); assert.match(await q.textContent('#type-err'), /kinder word/); await q.click('[data-act="close"]');
      const had = await q.locator('#cone [data-m]').count(); await q.click('[data-act="wrote"]'); await q.click('[data-act="hide"]'); await q.waitForFunction((n) => document.querySelectorAll('#cone [data-m]').length === n - 1, had); assert.equal(await q.locator('[data-act="wrote"]').count(), 0);
      await q.goto(url); await q.reload(); await q.waitForSelector('#cone svg'); assert.equal(await q.locator('[data-act="wrote"]').count(), 0); assert.deepEqual(errors, []); await q.context().close(); await c.close();
    }),
    t('friends with the same link share one cone, live', async () => {
      const { p, c, errors } = await open(); await write(p); await payStrip(p); await inked(p); await p.click('[data-act="pass"]'); const url = await p.inputValue('#link'); await p.waitForFunction(() => /as soon as they are done/.test(document.querySelector('#pass-how').textContent)); await p.click('[data-act="close"]');
      assert.match(await p.textContent('#room'), /Nobody has written next to you yet/); const fc = await br.newContext({ viewport: PHONE }), q = await fc.newPage(); await q.goto(url); await q.waitForFunction(() => /RM380 still to pay/.test(document.querySelector('.meet .bill')?.textContent)); // the friend sees your gift
      const marks = () => new Set([...document.querySelectorAll('#cone [data-m]')].map((e) => e.dataset.m)).size, had = await p.evaluate(marks); await q.waitForTimeout(2500); await write(q); const gave = Number(await q.inputValue('#strip input:checked')); await payStrip(q);
      await p.click('#knock'); await p.waitForFunction((n) => new Set([...document.querySelectorAll('#cone [data-m]')].map((e) => e.dataset.m)).size === n + 1, had); await p.waitForFunction((x) => document.querySelector('#room').textContent.includes(`2 people have written here. Together they paid RM${10 + x}.`) && document.querySelector('.meet .bill').textContent.includes(`RM${380 - x} still to pay`), gave);
      assert.deepEqual(errors, []); await fc.close(); await c.close();
    }),
    t('a friend can pay first and write later: the money arrives, and the writing goes straight to ink', async () => {
      const { p, c, errors } = await open('#/bill/kopi'); await write(p); await p.click('[data-act="leave"]'); await p.click('[data-act="pass"]'); const url = await p.inputValue('#link'); await p.click('[data-act="close"]'); const fc = await br.newContext({ viewport: PHONE }), q = await fc.newPage(); await q.goto(url); await q.waitForSelector('#cone svg');
      await q.click('button.line'); await q.locator('#pay [value="20"]').check({ force: true }); await q.click('#pay-go'); await p.waitForFunction(() => /RM370 still to pay/.test(document.querySelector('.meet .bill').textContent) && /RM20/.test(document.querySelector('.cols').textContent) && /Together you paid RM20/.test(document.querySelector('#room').textContent)); // the bill, the forecast and the line under the cone
      await draw(q, { pace: 0 }); await q.waitForSelector('text=Straight to ink'); assert.match(await q.textContent('#under'), /Your RM20 already went to Vet Kecil/); assert.equal(await q.locator('#strip').count(), 0); await p.waitForFunction(() => /2 people have written here. Together they paid RM20/.test(document.querySelector('#room').textContent)); assert.deepEqual(errors, []); await fc.close(); await c.close();
    }),
    t('writing that could not be sent waits and goes out by itself', async () => {
      const { p, c } = await open(); await write(p); await p.click('[data-act="leave"]'); await p.click('[data-act="pass"]'); const url = await p.inputValue('#link'); await p.click('[data-act="close"]'); await c.setOffline(true); await p.click('button.line'); await p.locator('#pay [value="10"]').check({ force: true }); await p.click('#pay-go'); await p.waitForFunction(() => /Not sent yet/.test(document.querySelector('#room').textContent));
      await c.setOffline(false); await p.waitForFunction(() => /Nobody has written next to you yet/.test(document.querySelector('#room').textContent)); const f = await open(); await f.p.goto(url); await f.p.waitForFunction(() => /RM380 still to pay/.test(document.querySelector('.meet .bill')?.textContent)); await f.c.close(); await c.close();
    }),
    t('friends who wrote on one cone take the next one together', async () => {
      const { p, c, errors } = await open(); await write(p); await payStrip(p); await inked(p); await p.click('[data-act="pass"]'); const url = await p.inputValue('#link'); await p.click('[data-act="close"]'); const f = await open(); await f.p.goto(url); await f.p.waitForSelector('#room:not(:empty)'); await f.p.waitForTimeout(2500); await write(f.p); await payStrip(f.p); await f.p.waitForFunction(() => /You are both on Kopi's cone now/.test(document.querySelector('h1').textContent)); await p.waitForFunction(() => /You are both on Kopi's cone now/.test(document.querySelector('h1').textContent)); assert.doesNotMatch(await f.p.textContent('.stage'), /Add yours|help with the bill/);
      assert.match(await f.p.textContent('#under'), /See day 4 on my screen only|See day 4 now on my screen only/); await p.click('#under [data-act="jump"]'); await p.waitForFunction(() => /ate a shoe/.test(document.querySelector('h1').textContent)); await p.click('#under [data-act="jump"]'); await p.waitForSelector('[data-act="together"]'); await p.click('[data-act="together"]'); await p.waitForFunction(() => /^#\/bill\//.test(location.hash) && !/kopi/.test(location.hash)); const next = (await saved(p)).next.kopi.animal;
      await f.p.waitForSelector('text=Your friends are on'); await f.p.goto(`${srv.url}/#/`); await f.p.click('.tell a[href^="#/cone/"]'); await f.p.waitForFunction((x) => location.hash === `#/bill/${x}`, next); assert.equal((await saved(f.p)).rooms[next], (await saved(p)).rooms[next]); await f.p.goto(`${srv.url}/#/`); await f.p.waitForSelector('.shelf'); assert.match(await f.p.textContent('.shelf'), /Kopi/); assert.deepEqual([...errors, ...f.errors], []); await f.c.close(); await c.close();
    }),
    t('the rescuer writes "ate a shoe" and you answer with a drawing, in ink, beside your first one', async () => {
      const { p, c, errors } = await open(); await write(p); await payStrip(p); await inked(p); const before = (await saved(p)).marks.kopi[0]; await p.click('#under [data-act="jump"]'); await p.waitForFunction(() => /ate a shoe/.test(document.querySelector('h1').textContent)); assert.match(await p.textContent('.stage'), /Answer with a drawing/); assert.match(await p.textContent('#cone-hint'), /Draw your answer/);
      await p.waitForSelector('#cone .hint', { state: 'attached' }); await p.waitForTimeout(1200); await draw(p, { text: 'ok', fish: false, pace: 0 }); await p.waitForSelector('text=Your answer is on her cone'); const d = await saved(p), own = d.marks.kopi.filter((m) => d.mine.includes(m.id)); assert.equal(own.length, 2); assert.deepEqual(own[0].s, before.s); assert.ok(own.every((m) => m.ink)); assert.equal(d.payments.length, 1);
      assert.equal(await p.locator('.cone-tools [data-act="type"]').count(), 0); assert.equal(await p.locator('#cone [data-m]').count(), 5); await p.reload(); await p.waitForSelector(`#cone .inked[data-m="${own[1].id}"]`); assert.deepEqual(errors, []); await c.close();
    }),
    t('a full cone says so, asks for nothing, and offers the next one', async () => {
      const { p, c, errors } = await open('#/bill/kopi'); await p.evaluate(async (key) => { const k = await import('/js/cone.js'), st = await import('/js/store.js'); for (let i = 0; i < 60; i++) { const all = st.marks('kopi'), at = k.seat(all, 'friend', 12), small = at.free ? at : k.seat(all, 'friend', 10); if (!small.free) break; (st.state().marks.kopi ??= []).push({ id: `f${String(i).padStart(4, '0')}`, t: 'friend', a: small.a, z: small.z, r: small.r, ink: true }); } localStorage[key] = JSON.stringify(st.state()); }, KEY);
      await p.reload(); await p.waitForSelector('text=This cone is full'); assert.equal(await p.locator('[data-act="type"], #strip').count(), 0); assert.match(await p.textContent('#under'), /Take the next cone/); await p.click('[data-act="together"]'); await p.waitForFunction(() => !/kopi/.test(location.hash)); assert.deepEqual(errors, []); await c.close();
    }),
    t('two friends who press "next cone" at the same moment land in the same place', async () => {
      const { p, c, errors } = await open('#/bill/kopi'); await write(p, { fish: false }); await payStrip(p); await inked(p); await p.click('#under [data-act="pass"]'); const url = await p.inputValue('#link'); await p.click('[data-act="close"]'); const f = await open(); await f.p.goto(url); await f.p.waitForSelector('#room:not(:empty)');
      for (let i = 0; i < 2; i++) { await p.click('#under [data-act="jump"]'); await p.waitForTimeout(400); } await f.p.waitForSelector('[data-act="together"]'); await f.p.evaluate(() => { document.querySelector('[data-act="together"]').dataset.next = 'oyen'; }); await p.evaluate(() => { document.querySelector('[data-act="together"]').dataset.next = 'bolt'; }); await Promise.all([p, f.p].map((x) => x.evaluate(() => document.querySelector('[data-act="together"]').click())));
      await Promise.all([p, f.p].map((x) => x.waitForFunction(() => /^#\/bill\//.test(location.hash) && !/kopi/.test(location.hash)))); const [a, b] = [await saved(p), await saved(f.p)]; assert.equal(await p.evaluate(() => location.hash), await f.p.evaluate(() => location.hash)); const to = a.next.kopi.animal; assert.equal(a.rooms[to], b.rooms[to]); assert.deepEqual([...errors, ...f.errors], []); await f.c.close(); await c.close();
    }),
    t('a request that never answers does not stop the next ones', async () => {
      const { p, c } = await open(); await write(p, { fish: false }); await payStrip(p); await inked(p); await p.click('[data-act="pass"]'); const url = await p.inputValue('#link'); await p.click('[data-act="close"]'); let hung = 0; await p.route('**/api/room/*', (r) => (hung++ ? r.continue() : null)); await p.waitForTimeout(4500); assert.ok(hung >= 1);
      const f = await open(); await f.p.goto(url); await f.p.waitForTimeout(2500); await write(f.p, { fish: false }); await p.waitForFunction(() => /2 people have written here/.test(document.querySelector('#room').textContent), null, { timeout: 20000 }); await f.c.close(); await c.close();
    }),
    t('when the rescuer takes your writing off, nothing asks you to pay for it', async () => {
      const { p, c, errors } = await open(); await write(p, { fish: false }); await payStrip(p); await inked(p); await p.click('[data-act="pass"]'); const url = await p.inputValue('#link'); await p.click('[data-act="close"]'); const f = await open(); await f.p.goto(url); await f.p.waitForTimeout(2500); await write(f.p, { fish: false }); await f.p.waitForSelector('#strip'); const id = (await saved(f.p)).marks.kopi.find((m) => m.mine).id;
      await p.goto(`${srv.url}/#/bill/kopi`); await p.waitForSelector(`#cone [data-m="${id}"]`, { state: 'attached' }); await p.goto(`${srv.url}/#/care/kopi`); await p.click(`[data-act="hide"][data-mark="${id}"]`); await f.p.waitForFunction((x) => !document.querySelector(`#cone [data-m="${x}"], #cone .live, #strip`), id); assert.match(await f.p.textContent('#cone-hint'), /Write or draw/); assert.deepEqual([...errors, ...f.errors], []); await f.c.close(); await c.close();
    }),
    t('a friend fills the bill while you choose an amount: your pencil turns to ink', async () => {
      const { p, c, errors } = await open(); await write(p, { fish: false }); await p.click('[data-act="leave"]'); await p.click('[data-act="pass"]'); const url = await p.inputValue('#link'); await p.click('[data-act="close"]'); const f = await open(); await f.p.goto(url); await f.p.waitForTimeout(2500); await write(f.p, { fish: false }); await f.p.waitForSelector('#strip');
      for (let i = 0; i < 6 && !(await p.locator('.stamp.cukup').count()); i++) { await p.locator('button.line').first().click(); await p.locator('#pay [value="other"]').check({ force: true }); await p.fill('[name="own"]', await p.evaluate(async () => { const l = (await import('/js/store.js')).bill('kopi').lines.find((x) => x.paid < x.rm); return String(l.rm - l.paid); })); await p.click('#pay-go'); await p.waitForTimeout(500); if (await p.locator('dialog[open] [data-act="close"]').count()) await p.locator('dialog[open] [data-act="close"]').first().click(); }
      await f.p.waitForSelector("text=So every pencil on her cone turns to ink"); assert.equal(await f.p.locator('#strip').count(), 0); assert.ok((await saved(f.p)).marks.kopi.every((m) => m.ink)); assert.deepEqual([...errors, ...f.errors], []); await f.c.close(); await c.close();
    }),
    t('a link that lost its end says so, and starting over asks first', async () => {
      const { p, c, errors } = await open(); await write(p); await p.click('[data-act="leave"]'); await p.click('[data-act="pass"]'); const url = await p.inputValue('#link'); await p.click('[data-act="close"]'); await p.click('[data-act="over"]'); await p.click('#sheet .btn.plain'); assert.equal((await saved(p)).mine.length, 1); await p.click('[data-act="over"]'); await p.click('#sheet [data-act="reset"]'); await p.waitForFunction(() => JSON.parse(localStorage['cukup-demo-v6']).mine.length === 0);
      const f = await open(); for (const n of [4, 13, 15, 40]) { await f.p.goto('about:blank'); await f.p.goto(url.slice(0, -n)); await f.p.waitForSelector('text=Part of this link is missing'); } await f.p.goto('about:blank'); await f.p.goto(url); await f.p.waitForSelector('#cone svg'); assert.equal(await f.p.locator('text=Part of this link is missing').count(), 0); assert.deepEqual([...errors, ...f.errors], []); await f.c.close(); await c.close();
    }),
    t('what the rescuer does reaches every friend: the days, a removal, a death', async () => {
      const { p, c, errors } = await open(); await write(p); await payStrip(p); await inked(p); await p.click('[data-act="pass"]'); const url = await p.inputValue('#link'); await p.click('[data-act="close"]'); const f = await open(); await f.p.goto(url); await f.p.waitForSelector('#room:not(:empty)'); await f.p.waitForTimeout(2500); await write(f.p); const id = (await saved(f.p)).marks.kopi.find((m) => m.mine).id;
      await p.goto(`${srv.url}/#/bill/kopi`); await p.waitForSelector(`#cone [data-m="${id}"]`, { state: 'attached' }); await p.click('text=Jump to day 4 (demo)'); await f.p.waitForSelector('#cone [data-m="lkopi"]', { state: 'attached' }); assert.equal((await saved(f.p)).today, 4); assert.equal(await f.p.textContent('.meet .total b'), await p.textContent('.meet .total b')); // the same day and the same money on both screens
      await p.goto(`${srv.url}/#/care/kopi`); await p.click(`[data-act="hide"][data-mark="${id}"]`); await f.p.waitForFunction((x) => !document.querySelector(`#cone [data-m="${x}"]`), id); await f.p.goto(`${srv.url}/#/care/kopi`); assert.match(await f.p.textContent('main'), /only Devi can open this page/); await f.p.goto(`${srv.url}/#/bill/kopi`);
      await p.click('summary:has-text("Something went wrong")'); await p.click('[data-act="sure"]'); await p.click('[data-what="died"]'); await f.p.waitForSelector('.stage-died'); assert.match(await f.p.textContent('h1'), /Kopi died/); assert.equal(await f.p.locator('[data-act="pass"]').count(), 0); assert.deepEqual([...errors, ...f.errors], []); await f.c.close(); await c.close();
    }),
    t('your own animal: posted with its photo, it wears the cone, and a friend can open it', async () => {
      const { p, c, errors } = await open('#/post'); for (const [k, v] of Object.entries({ name: 'Bobo', story: 'Found by the road, healthy, and ready to be spayed.', invoice: 'KB-78', rescuer: 'Sara', word: 'so brave' })) await p.fill(`#post [name="${k}"]`, v); await p.selectOption('#post [name="clinic"]', 'Vet Kecil Shah Alam'); await p.fill('[data-l="0"][data-k="rm"]', '50'); await p.fill('[data-l="1"][data-k="rm"]', '150');
      const png = Buffer.from(await p.evaluate(() => { const v = document.createElement('canvas'); v.width = 900; v.height = 600; const g = v.getContext('2d'); g.fillStyle = '#c96'; g.fillRect(0, 0, 900, 600); g.fillStyle = '#222'; g.fillRect(600, 200, 60, 60); return v.toDataURL('image/png').split(',')[1]; }), 'base64');
      await p.setInputFiles('#pic', { name: 'bobo.png', mimeType: 'image/png', buffer: png }); await p.waitForSelector('#shot-c'); await p.locator('#shot-c').click({ position: { x: 100, y: 60 } }); assert.equal(await p.locator('#look image').count(), 1); await p.setInputFiles('#paper', { name: 'inv.png', mimeType: 'image/png', buffer: png }); await p.waitForTimeout(300); assert.ok(await sideways(p) <= 0);
      await p.click('#post .btn:not([data-act])'); await p.waitForSelector('text=Waiting for the clinic'); assert.equal(await p.locator('.paper').count(), 1); await p.click('[data-act="approve"]'); await p.waitForSelector('text=goes on tomorrow'); assert.equal(await p.locator('#cone image').count(), 1); await write(p); await payStrip(p); await p.click('[data-act="pass"]'); const url = await p.inputValue('#link'); assert.ok(!url.includes('Bobo')); await p.click('[data-act="close"]');
      const f = await open(); await f.p.goto(url); await f.p.waitForFunction(() => /Bobo/.test(document.querySelector('h1')?.textContent || '')); await f.p.waitForSelector('#cone svg'); assert.equal(await f.p.locator('#cone image').count(), 0); assert.match(await f.p.textContent('.meet .bill'), /Vet Kecil Shah Alam/); await f.p.waitForTimeout(2500); await write(f.p, { fish: false }); await p.waitForFunction(() => /2 people have written here/.test(document.querySelector('#room').textContent)); assert.deepEqual([...errors, ...f.errors], []);
      await f.p.route('**/api/room/*', (x) => x.abort()); await f.p.evaluate(() => localStorage.clear()); await f.p.goto('about:blank'); await f.p.goto(url); await f.p.waitForSelector('text=This cone did not open'); await f.p.unroute('**/api/room/*'); await f.p.click('[data-act="again"]'); await f.p.waitForFunction(() => /Bobo/.test(document.querySelector('h1')?.textContent || '')); await f.c.close(); await c.close();
    }),
    t('a name in Tamil, Chinese or with accents keeps every letter', async () => {
      for (const name of ['கயல்விழி', '小明和小红一起加油', 'Zoë Müller-Ño']) {
        const { p, c, errors } = await open(); await p.click('[data-act="type"]'); await p.fill('[name="w"]', name); await p.click('#typed .btn'); await p.waitForSelector('#strip'); const x = await p.evaluate(() => { const t = document.querySelector('#cone .marks textPath'), g = document.querySelector('#cone .marks .guide'); return { t: t.textContent, w: t.getComputedTextLength(), l: g.getTotalLength(), line: getComputedStyle(g).stroke, seen: [...t.textContent].length }; });
        assert.equal(x.t, name); assert.ok(x.w <= x.l, `${name}: ${x.w} on ${x.l}`); assert.equal(x.line, 'none'); assert.deepEqual(errors, []); await c.close();
      }
    }),
    t('a friend who wrote while you were away is waiting on the first page', async () => {
      const { p, c, errors } = await open('#/bill/oyen'); await write(p); await p.click('[data-act="leave"]'); await p.click('[data-act="pass"]'); const url = await p.inputValue('#link'); await p.waitForTimeout(200); await p.goto('about:blank');
      const fc = await br.newContext({ viewport: PHONE }), q = await fc.newPage(); await q.goto(url); await q.waitForSelector('#cone svg'); await q.waitForTimeout(2500); await write(q); await q.waitForTimeout(300);
      await p.goto(`${srv.url}/#/pool`); await p.waitForTimeout(500); await p.click('.nav a[href="#/"]'); await p.waitForSelector('#room'); assert.match(await p.textContent('main'), /2 people have written here/); assert.deepEqual(errors, []); await fc.close(); await c.close();
    }),
    t('without the small server the link still carries the writing, and says so', async () => {
      const { p, c } = await open(); await p.route('**/api/room/*', (r) => r.fulfill({ status: 404 })); await write(p); await payStrip(p); await inked(p); await p.click('[data-act="pass"]'); await p.waitForFunction(() => /travels inside the link/.test(document.querySelector('#pass-how').textContent)); const url = await p.inputValue('#link');
      const fc = await br.newContext({ viewport: PHONE }), q = await fc.newPage(); await q.route('**/api/room/*', (r) => r.abort()); await q.goto(url); await q.waitForSelector('[data-act="wrote"]'); await fc.close(); await c.close();
    }),
    t('you find your cone, and what you can do with it, after a reload', async () => {
      const { p, c } = await open(); await write(p); await p.reload(); await p.waitForSelector('#strip'); assert.match(await p.textContent('.stage h1'), /Kopi/); await payStrip(p); await inked(p); await p.goto(`${srv.url}/#/pool`); await p.goto(`${srv.url}/#/bill/kopi`); await p.waitForSelector('#under [data-act="pass"]'); assert.match(await p.textContent('#under'), /Your writing is on her cone/); assert.equal(await p.locator('#under [data-act="tell"]').count(), 1);
      await p.click('#under [data-act="tell"]'); assert.equal(await p.locator('.msgs li').count(), 3); assert.match(await p.textContent('.msgs'), /what your RM10 did/); await p.click('[data-act="close"]'); await p.click('summary:has-text("What the clinic would sign")'); assert.match(await p.textContent('details[open]'), /30% on the day of the yes/);
      await p.goto(`${srv.url}/#/care/kopi`); await p.click('summary'); await p.click('[data-act="sure"]'); await p.click('[data-what="died"]'); await p.waitForSelector('.stage-died'); assert.equal(await p.locator('[data-act="pass"]').count(), 0); await p.goto(`${srv.url}/#/`); await p.waitForSelector('main h1'); assert.doesNotMatch(await p.textContent('main h1'), /Kopi/); assert.equal(await p.locator('[data-act="pass"], [data-act="tell"]').count(), 0); await c.close();
    }),
    t('an animal that waits for its yes: a friend helps, the clinic hears yes, and both see it', async () => {
      const { p, c, errors } = await open('#/bill/milo'); await p.click('#under [data-act="pass"]'); assert.match(await p.textContent('.quote'), /Milo needs RM\d+ more before his clinic gets its yes/); const url = await p.inputValue('#link'); await p.click('[data-act="close"]'); await p.waitForTimeout(300);
      const fc = await br.newContext({ viewport: PHONE }), q = await fc.newPage(); await q.goto(url); await q.waitForSelector('.detail'); await q.click('button.line'); assert.match(await q.textContent('#pay'), /stays open for 14 more days. After that, the clinic is paid for the work it has done, at least the first RM100, because Milo cannot wait/); await q.locator('#pay [value="other"]').check({ force: true }); await q.fill('[name="own"]', '100'); await q.click('#pay-go');
      await q.waitForSelector('text=Milo\'s clinic has its yes'); await q.waitForSelector('.stage-soon'); await p.waitForSelector('.stage-soon', { timeout: 15000 }); assert.match(await p.textContent('h1'), /cone goes on tomorrow/); assert.doesNotMatch(await p.textContent('main'), /had his operation/); assert.deepEqual(errors, []); await fc.close(); await c.close();
    }),
    t('three messages are shown before anything is sent, and the calendar file works', async () => {
      const { p, c } = await open('#/bill/kopi'); await write(p); await p.click('[data-act="leave"]'); await p.click('[data-act="tell"]'); assert.equal(await p.locator('.msgs li').count(), 2); /* who only wrote hears two things, as in the money table */ const [file] = await Promise.all([p.waitForEvent('download'), p.click('[data-act="cal"]')]); assert.equal(file.suggestedFilename(), 'cone-comes-off.ics'); await p.click('#tell .btn'); assert.match(await p.textContent('#told'), /Nothing was sent.*WhatsApp/); await c.close();
    }),
    t('phone numbers and links are refused with the reason, on the cone and on a bill', async () => {
      const { p, c } = await open(); await p.click('[data-act="type"]'); await p.fill('[name="w"]', 'TNG 0123456789'); await p.click('#typed .btn'); assert.match(await p.textContent('#type-err'), /only to the clinic/); await p.goto(`${srv.url}/#/post`); await p.waitForSelector('#post'); await p.fill('#post [name="story"]', 'Please help, send to 1234567890 quickly for this dog.'); await p.click('#post .btn:not([data-act])'); assert.match(await p.textContent('[data-err="story"]'), /only to the clinic/); await c.close();
    }),
    t('writing never moves the page; a button at the bottom leads to the gift; the saved picture keeps every ink', async () => {
      const { p, c } = await open('#/', { viewport: { width: 360, height: 560 } }); await p.evaluate(() => scrollTo(0, 90)); await write(p, { text: 'hi', fish: false }); await p.waitForTimeout(500); assert.equal(await p.evaluate(() => scrollY), 90); await p.waitForSelector('#below:not([hidden])'); await p.click('#below'); await p.waitForFunction(() => document.querySelector('#below').hidden); await payStrip(p); await inked(p);
      const inks = await p.evaluate(async () => { const { picture } = await import('/js/coneview.js'), st = await import('/js/store.js'), v = st.bill('kopi'), marks = [{ id: 'aaaaa', t: 'mmmmmm', a: 1, z: 22, ink: true }, { id: 'bbbbb', t: 'mmmmmm', a: 4, z: 22, ink: true }], want = marks.map(st.inkOf), b = await createImageBitmap(await picture({ pet: v.pet, marks, sponsor: '', open: true, caption: 'Kopi' })), cv = document.createElement('canvas'); cv.width = cv.height = 1080; const g = cv.getContext('2d'); g.drawImage(b, 0, 0); const d = g.getImageData(0, 0, 1080, 1080).data; return want.map((h) => { const n = [1, 3, 5].map((k) => parseInt(h.slice(k, k + 2), 16)); let hit = 0; for (let i = 0; i < d.length; i += 4) if (n.every((x, k) => Math.abs(d[i + k] - x) < 6)) hit++; return hit; }); });
      assert.ok(inks.every((n) => n > 150), JSON.stringify(inks)); await c.close();
    }),
    t('day four: the cone turns to the new word so it can be read, then back to the free space', async () => {
      const { p, c, errors } = await open('#/bill/kopi'), off = () => p.evaluate(async () => { const { middleOf, turnFor } = await import('/js/cone.js'), st = await import('/js/store.js'), m = st.marks('kopi').find((x) => /shoe/.test(x.t || '')), now = parseFloat(document.querySelector('#cone .turn').getAttribute('transform').match(/-?[\d.]+/)[0]); return Math.abs((((now - turnFor(middleOf(m))) % 360) + 540) % 360 - 180); });
      await p.click('[data-act="jump"]'); await p.waitForTimeout(1500); assert.ok(await off() < 3); await p.waitForTimeout(3600); assert.ok(await off() > 20); assert.deepEqual(errors, []); await c.close();
    }),
    t('a cone passed on after it came off opens on the same day, with a way to ask', async () => {
      const { p, c } = await open(); await write(p); await payStrip(p); await inked(p); await p.goto(`${srv.url}/#/bill/kopi`); for (const d of [4, 10]) { await p.click('[data-act="jump"]'); await p.waitForFunction((x) => document.querySelector('.days .past:last-of-type, .days')?.textContent && JSON.parse(localStorage.getItem('cukup-demo-v6')).today === x, d); }
      await p.waitForSelector('.stage-off'); await p.click('#under [data-act="pass"]'); const url = await p.inputValue('#link'); const fc = await br.newContext({ viewport: PHONE }), q = await fc.newPage(); await q.goto(url); await q.waitForSelector('.stage-off'); assert.match(await q.textContent('#under'), /needs a home/); await q.click('[data-act="ask"]'); await q.click('#asked .btn'); assert.match(await q.textContent('#copied'), /Nothing was sent/);
      await q.goto(`${srv.url}/#/cone/kopi/1/99/zzz`); await q.waitForSelector('main h1'); assert.equal((await saved(q)).today, 10); await fc.close(); await c.close();
    }),
    t('Chinese stories and invoices work, a price can be typed the usual way, and the last sen can be paid', async () => {
      const { p, c, errors } = await open('#/post'); const fill = async (inv, clinic) => { for (const [k, v] of Object.entries({ name: '小一', story: '今天早上在路边发现它，右前爪被割伤，还发烧，需要马上去诊所。', invoice: inv, rescuer: '美仪' })) await p.fill(`#post [name="${k}"]`, v); await p.selectOption('#post [name="clinic"]', 'other'); await p.fill('#post [name="other"]', clinic); await p.fill('[data-l="0"][data-k="rm"]', 'RM 50'); await p.fill('[data-l="1"][data-k="rm"]', '1,060.50'); };
      await fill('发票一', '动物诊所'); assert.match(await p.textContent('#preview'), /RM1,110\.50/); await p.fill('[data-l="1"][data-k="rm"]', 'abc'); assert.match(await p.textContent('#preview'), /cannot be read/); await p.fill('[data-l="1"][data-k="rm"]', '60'); assert.equal(await p.isVisible('#peek'), true); await p.click('#post .btn'); await p.waitForSelector('text=A person is checking this bill');
      await p.goto(`${srv.url}/#/post`); await fill('发票二', '宠物医院'); await p.fill('[data-l="1"][data-k="rm"]', '60'); await p.click('#post .btn'); await p.waitForSelector('text=A person is checking this bill');
      await p.goto(`${srv.url}/#/bill/susu`); await p.click('button.line'); const need = await p.evaluate(() => Number(document.querySelector('.bill .total b').textContent.replace(/[^\d.]/g, ''))); await p.locator('#pay [value="other"]').check({ force: true }); await p.fill('#own input', String(need - .5)); await p.click('#pay-go'); await p.waitForSelector('text=RM0.50 still to pay');
      await p.click('button.line'); await p.click('#pay-go'); await p.waitForSelector('.stamp.cukup'); assert.deepEqual(errors, []); await c.close();
    }),
    t('going back returns to the same place on the page', async () => {
      const { p, c } = await open(); await p.locator('.slip[href="#/bill/nenek"]').scrollIntoViewIfNeeded(); await p.evaluate(() => scrollBy(0, 60)); await p.waitForTimeout(150); const y = await p.evaluate(() => scrollY); assert.ok(y > 500); await p.click('.slip[href="#/bill/nenek"]'); await p.waitForSelector('h1:has-text("Nenek")'); assert.equal(await p.evaluate(() => scrollY), 0); await p.goBack(); await p.waitForSelector('.pile'); await p.waitForTimeout(100); assert.ok(Math.abs(await p.evaluate(() => scrollY) - y) < 5); await c.close();
    }),
    t('one gift to the pool, without a plan', async () => {
      const { p, c } = await open('#/plan'); await p.locator('#plan [value="once"]').check({ force: true }); assert.match(await p.textContent('#plan .btn'), /Give RM20 once/); assert.match(await p.textContent('#whatif'), /Nenek/); await p.click('#plan .btn'); await p.waitForSelector('text=Your RM20 is in the pool. It let the pool promise Nenek');
      assert.equal((await saved(p)).plan, null); await c.close();
    }),
    t('an animal that dies before treatment is asked for nothing more', async () => {
      const { p, c } = await open('#/bill/milo'); await p.click('a[href="#/care/milo"]'); await p.click('summary'); await p.click('[data-act="sure"]'); await p.click('[data-what="died"]'); await p.waitForSelector('h1:has-text("Milo died")'); assert.match(await p.textContent('main'), /RM190 of work\. The gifts paid it, and the other RM355 joined the pool/); assert.equal(await p.locator('button.line, [data-act="pass"], #cone').count(), 0); await c.close();
    }),
    t('every bill can be taken to its due date and a promised one is always paid', async () => {
      const { p, c, errors } = await open();
      for (const id of ['milo', 'oyen', 'tok', 'susu', 'bolt', 'kopi', 'nenek', 'dua']) {
        await p.goto(`${srv.url}/#/bill/${id}`); await p.waitForFunction((x) => location.hash.endsWith(x) && document.querySelector('.bill'), id); const promised = await p.locator('.bill .stamp:not(.wait)').count();
        for (let i = 0; i < 6 && await p.locator('[data-act="jump"]').count(); i++) { await p.click('[data-act="jump"]'); await p.waitForTimeout(60); }
        const d = await saved(p), full = await p.locator('.stamp.cukup').count(); assert.ok(d.settled[id] || full, `${id} never reached its due date`); if (promised) assert.equal(await p.locator('.stamp.cukup').count(), 1, `${id} was promised but not paid`);
      }
      await p.goto(`${srv.url}/#/pool`); assert.doesNotMatch(await p.textContent('main'), /NaN|undefined|RM-|−RM−/); assert.deepEqual(errors, []); await c.close();
    }),
    t('saving blocked, broken saved data and unknown addresses do not break the app', async () => {
      const { p, c } = await open(); await p.evaluate((k) => localStorage.setItem(k, '{"payments":[]'), KEY); await p.reload(); await p.waitForSelector('.bill'); await p.goto(`${srv.url}/#/bill/nope`); await p.waitForSelector('text=That bill is not here'); await p.goto(`${srv.url}/#/%E0%A4%A`); await p.waitForSelector('main h1, main h2'); await c.close();
      const c2 = await br.newContext({ viewport: PHONE }); await c2.addInitScript(() => { Storage.prototype.setItem = () => { throw new Error('blocked'); }; }); const q = await c2.newPage(), errors = []; q.on('pageerror', (e) => errors.push(e.message)); await q.goto(srv.url); await q.waitForSelector('.cone'); await write(q); await payStrip(q); assert.deepEqual(errors, []); await c2.close();
    }),
    t('the whole gift works with a keyboard only', async () => {
      const { p, c } = await open(); await p.locator('[data-act="type"]').focus(); await p.keyboard.press('Enter'); await p.waitForSelector('dialog[open]'); assert.equal(await p.evaluate(() => document.activeElement.name), 'w'); await p.keyboard.type('Ravi'); await p.keyboard.press('Enter'); await p.waitForSelector('#strip');
      for (let i = 0; i < 12 && !(await p.evaluate(() => document.activeElement.closest?.('#strip'))); i++) await p.keyboard.press('Tab'); await p.keyboard.press('Enter'); await p.waitForSelector('#under [data-act="pass"]'); assert.equal((await saved(p)).payments.length, 1); assert.ok(await p.evaluate(() => document.activeElement.closest('#under'))); assert.match(await p.textContent('#say'), /^$|paid/); await c.close();
    }),
    t('with motion turned off everything still arrives', async () => {
      const { p, c, errors } = await open('#/', { reducedMotion: 'reduce' }); await write(p); await payStrip(p); await p.waitForFunction(() => document.querySelector('#cone .inked[data-m]')); await p.goto(`${srv.url}/#/bill/kopi`); for (let i = 0; i < 4 && await p.locator('[data-act="jump"]').count(); i++) { await p.click('[data-act="jump"]'); await p.waitForTimeout(120); } assert.match(await p.textContent('main'), /cone is off/); assert.deepEqual(errors, []); await c.close();
    }),
    t('on real touch the ring writes, and a finger on the face or the page still scrolls', async () => {
      const { p, c } = await open('#/', { hasTouch: true, isMobile: true }); const cdp = await c.newCDPSession(p), b = await p.locator('#cone svg').boundingBox(), at = (x, y) => ({ x: b.x + x / 400 * b.width, y: b.y + y / 400 * b.height });
      const drag = async (a, to) => { await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [a] }); for (let i = 1; i <= 8; i++) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: a.x + (to.x - a.x) * i / 8, y: a.y + (to.y - a.y) * i / 8 }] }); await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await p.waitForTimeout(250); };
      await drag(at(200, 370), at(200, 310)); assert.equal(await p.evaluate(() => scrollY), 0, 'writing must not scroll'); assert.equal(await p.locator('#cone .live path').count(), 1); assert.match(await p.textContent('#cone-hint'), /./);
      await drag(at(200, 210), at(200, 60)); await p.waitForFunction(() => scrollY > 20, null, { timeout: 4000 }).catch(() => assert.fail('the face must scroll')); await c.close();
    }),
    t('a quick swipe that starts on the ring scrolls the page and is never taken for writing', async () => {
      const { p, c } = await open('#/', { hasTouch: true, isMobile: true }); const cdp = await c.newCDPSession(p), b = await p.locator('#cone svg').boundingBox(), at = (x, y) => ({ x: b.x + x / 400 * b.width, y: b.y + y / 400 * b.height });
      for (const x of [200, 150, 240]) { await p.evaluate(() => scrollTo(0, 0)); const a = at(x, 368), z = at(x + 6, 120); await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [a] }); for (let i = 1; i <= 8; i++) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: a.x + (z.x - a.x) * i / 8, y: a.y + (z.y - a.y) * i / 8 }] }); await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await p.waitForTimeout(150); assert.ok(await p.evaluate(() => scrollY) > 60, `from ${x}: ${await p.evaluate(() => scrollY)}`); }
      await p.waitForTimeout(1300); assert.equal(await p.locator('#strip').count(), 0); const d = await saved(p); assert.ok(!d?.marks?.kopi?.length && !d?.site); assert.equal(await p.locator('#cone .hint').count(), 1); assert.equal(await p.locator('#cone .live').count(), 0); await c.close();
    }),
    t('nothing sticks out sideways and the writing space is on the first screen, from 320 px up', async () => {
      for (const [w, h] of [[320, 568], [360, 640], [390, 844], [768, 1024], [1280, 720], [1440, 900]]) {
        const { p, c } = await open('#/', { viewport: { width: w, height: h } }); await p.evaluate(() => document.fonts.ready); const low = await p.evaluate(() => { const r = document.querySelector('#cone svg').getBoundingClientRect(), nav = document.querySelector('.nav').getBoundingClientRect(); return { free: r.bottom, view: nav.top > 200 ? nav.top : innerHeight }; });
        if (w > 320) assert.ok(low.free <= low.view + 1, `${w}x${h}: cone ends at ${Math.round(low.free)}, screen at ${Math.round(low.view)}`);
        for (const x of ['#/', '#/bill/kopi', '#/bill/nenek', '#/care/bolt', '#/pool', '#/plan', '#/post']) { await p.goto(`${srv.url}/${x}`); await p.waitForSelector('main h1, main h2'); assert.ok(await sideways(p) <= 0, `${x} at ${w}px`); } await c.close();
      }
    }),
    t('one link for three friends: each finds the empty part of the cone, and nobody writes over another', async () => {
      const { p, c } = await open(); await write(p, { fish: false }); await p.click('[data-act="leave"]'); await p.click('#under [data-act="pass"]'); const url = await p.inputValue('#link'), ps = [];
      for (let i = 0; i < 3; i++) { const f = await br.newContext({ viewport: PHONE, reducedMotion: 'reduce' }), q = await f.newPage(); await q.goto(url); await q.waitForFunction((n) => document.querySelectorAll('#cone [data-m]').length >= n, 3 + i, { timeout: 15000 }); await q.waitForTimeout(700); ps.push(q); await draw(q, { text: ['Amir', 'Siti', 'Lee'][i], fish: false, pace: 0 }); await q.waitForSelector('#strip'); await q.waitForTimeout(800); }
      const list = (await saved(ps[2])).marks.kopi, at = list.map((m) => { const xs = m.s.flat().map((q) => q[0] - 200), ys = m.s.flat().map((q) => q[1] - 200), x = xs.reduce((u, v) => u + v) / xs.length, y = ys.reduce((u, v) => u + v) / ys.length; return Math.atan2(y, x); }); assert.equal(at.length, 4);
      for (let i = 0; i < 4; i++) for (let k = i + 1; k < 4; k++) { const d = Math.abs(at[i] - at[k]), gap = Math.min(d, 2 * Math.PI - d); assert.ok(gap > .4, `marks ${i} and ${k} are ${gap.toFixed(2)} apart`); }
      await c.close(); for (const q of ps) await q.context().close();
    }),
    t('on a small phone the fixed button hides neither the writing nor the next step', async () => {
      for (const [w, h] of [[360, 640], [393, 659]]) {
        const { p, c } = await open('#/', { viewport: { width: w, height: h } }); await write(p); await p.waitForFunction(() => document.querySelector('#below:not([hidden])')); const free = () => p.evaluate(() => { const m = [...document.querySelectorAll('#cone .mark')].at(-1).getBoundingClientRect(), b = document.querySelector('#below').getBoundingClientRect(), n = document.querySelector('.nav').getBoundingClientRect(); return { over: m.bottom - b.top, tall: n.top - b.top }; });
        let r = await free(); assert.ok(r.over <= 0 && r.tall <= 1, JSON.stringify(r)); await p.click('#below .btn'); await payStrip(p); await p.waitForTimeout(900); r = await free(); assert.ok(r.over <= 0, `after paying ${JSON.stringify(r)}`); assert.match(await p.textContent('#below'), /Pass the cone on/); await p.click('#below .btn'); await p.waitForSelector('#link'); await c.close();
      }
    }),
    t('a line nobody knows goes to a person, the page never blames the clinic, and a reload keeps the form', async () => {
      const { p, c, errors } = await open('#/post'); for (const [k, v] of Object.entries({ name: 'Bobo', story: 'Found by the road with a cut paw and a fever.', invoice: 'KB-91', rescuer: 'Sara' })) await p.fill(`#post [name="${k}"]`, v); await p.selectOption('#post [name="clinic"]', 'Vet Kecil Shah Alam');
      await p.fill('[data-l="0"][data-k="rm"]', '50'); await p.selectOption('[data-l="1"][data-k="item"]', 'Something else'); await p.fill('[data-l="1"][data-k="rm"]', '60'); await p.click('#post .btn:not([data-act])'); assert.match(await p.textContent('#post'), /Say what this line is for/); await p.fill('[data-l="1"][data-k="what"]', 'Eye drops');
      await p.reload(); await p.waitForSelector('#post'); assert.equal(await p.inputValue('[data-l="1"][data-k="what"]'), 'Eye drops'); assert.equal(await p.inputValue('#post [name="kind"]'), 'illness'); await p.selectOption('#post [name="kind"]', 'surgery'); assert.match(await p.textContent('#kind-note'), /look like an illness/);
      await p.click('#post .btn:not([data-act])'); await p.waitForSelector('text=Only you see the reason'); const id = (await saved(p)).posted[0].id, b = (await saved(p)).posted[0]; assert.match(b.why, /Eye drops.*not on our list.*look like an illness/); assert.doesNotMatch(b.review, /far above|usual|Eye drops/); assert.ok(id); await p.goto(`${srv.url}/#/`); await p.waitForSelector('h2:has-text("Waiting for a check")'); assert.deepEqual(errors, []); await c.close();
    }),
    t('whoever gets a link reads a line meant for them, not for the sender', async () => {
      const { p, c } = await open('#/bill/milo'); await p.click('#under [data-act="pass"]'); const url = await p.inputValue('#link'); await p.keyboard.press('Escape'); assert.match(await p.textContent('#room'), /Nobody has opened your link/); const f = await br.newContext({ viewport: PHONE }), q = await f.newPage(); await q.goto(url); await q.waitForSelector('#room'); assert.match(await q.textContent('#room'), /A friend sent you this bill/); await f.close(); await c.close();
    }),
    t('leaving a page while the cone opens does not open the next animal\'s cone', async () => {
      const { p, c } = await open('#/bill/kopi'); for (let i = 0; i < 2; i++) { await p.click('[data-act="jump"]'); await p.waitForTimeout(120); } await p.goto(`${srv.url}/#/bill/bolt`); await p.waitForTimeout(700); assert.match(await p.textContent('h1'), /Bolt/); assert.equal(await p.locator('#cone .flat, #cone .open, .stage-off').count(), 0); assert.ok(await p.locator('[data-act="type"]').isVisible()); await c.close();
    }),
    t('the small PetFinder add-on shows the animal, the open bill and a way in', async () => {
      const c = await br.newContext({ viewport: { width: 360, height: 420 } }), p = await c.newPage(), errors = []; p.on('pageerror', (e) => errors.push(e.message)); await p.goto(`${srv.url}/embed.html?pet=kopi`); await p.waitForSelector('.go'); assert.match(await p.textContent('body'), /Kopi/); assert.match(await p.textContent('.go'), /Write on the cone/); assert.deepEqual(errors, []); await c.close();
    }),
  ]);
});
