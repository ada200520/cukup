import { launch } from './browser.mjs'; import { serve } from './serve.mjs';
const out = process.argv[2], srv = await serve(), br = await launch();
const go = async (w, h, f) => { const c = await br.newContext({ viewport: { width: w, height: h } }), p = await c.newPage(); await f(p); await c.close(); };
await Promise.all([
  go(390, 844, async (p) => { await p.goto(`${srv.url}/#/bill/dua`); await p.locator('button.line').first().click(); await p.waitForTimeout(200); await p.screenshot({ path: `${out}/s-pay.png` }); await p.click('#pay-go'); await p.waitForTimeout(700); await p.screenshot({ path: `${out}/s-stamp.png` }); }),
  go(390, 844, async (p) => { await p.goto(`${srv.url}/#/vote`); await p.waitForTimeout(300); await p.screenshot({ path: `${out}/s-vote.png` }); }),
  go(1280, 860, async (p) => { await p.goto(`${srv.url}/#/bill/bolt`); await p.waitForTimeout(300); await p.screenshot({ path: `${out}/s-bolt.png` }); await p.goto(`${srv.url}/#/plan`); await p.waitForTimeout(200); await p.screenshot({ path: `${out}/s-plan.png` }); }),
  go(1280, 1000, async (p) => { await p.goto(`${srv.url}/#/post`); await p.fill('[name="name"]', 'Bobo'); await p.fill('[data-l="0"][data-k="rm"]', '50'); await p.fill('[data-l="1"][data-k="rm"]', '900'); await p.click('#post .btn'); await p.evaluate(() => scrollTo(0, 260)); await p.waitForTimeout(200); await p.screenshot({ path: `${out}/s-post.png` }); }),
  go(420, 480, async (p) => { await p.goto(`${srv.url}/embed.html?pet=milo`); await p.waitForSelector('.slip'); await p.screenshot({ path: `${out}/s-embed.png` }); }),
]);
await br.close(); srv.close();
