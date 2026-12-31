// Makes the pictures for the entry's gallery from the running app. Nothing on a screen is mocked. Run: node entry/gallery.mjs [folder]
import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { launch } from '../tests/browser.mjs';
import { draw } from '../tests/draw.mjs';
import { serve } from '../tests/serve.mjs';
const out = process.argv[2] || fileURLToPath(new URL('gallery', import.meta.url)); mkdirSync(out, { recursive: true });
const s = await serve(), b = await launch(), phone = { width: 390, height: 780 };
const open = async (hash = '', viewport = phone) => { const c = await b.newContext({ viewport, deviceScaleFactor: 2 }), p = await c.newPage(); await p.goto(hash.startsWith('http') ? hash : `${s.url}/${hash}`); await p.waitForSelector('main h1, main h2'); await p.waitForTimeout(600); return p; };
const top = (p) => p.evaluate(() => { document.activeElement?.blur(); scrollTo({ top: 0, behavior: 'instant' }); });
const shot = async (p, sel, pad = 16) => { if (sel) await p.evaluate(([q, y]) => scrollBy({ top: document.querySelector(q).getBoundingClientRect().top - y, behavior: 'instant' }), [sel, pad]); await p.waitForTimeout(2600); return (await p.screenshot()).toString('base64'); };
const pics = [];
const a = await open(); await draw(a); await a.waitForSelector('#strip'); await top(a); const pencil = await shot(a), pay = await shot(a, '#strip', 250); await a.click('#strip .btn'); await a.waitForSelector('#under .next'); await top(a); await a.waitForTimeout(2400); const ink = await shot(a);
pics.push(['ink', '#6B1433', '#fff', 'Write in pencil. Pay part of the bill, and it turns to ink.', [pencil, pay, ink]]);
await a.click('#under [data-act="pass"]'); const url = await a.inputValue('#link'); await a.click('[data-act="close"]'); const f = await open(url); await f.waitForTimeout(3200); await draw(f, { text: 'Mei', fish: false }); await f.waitForSelector('#strip'); await f.waitForTimeout(1500); await f.click('#strip .btn'); await f.waitForFunction(() => /You are both/.test(document.querySelector('h1').textContent)); await top(f); await a.waitForFunction(() => /paid RM20/.test(document.querySelector('#room').textContent), null, { timeout: 20000 }); await top(a); await a.waitForTimeout(3000);
pics.push(['two-phones', '#F7DC6F', '#3A0C1E', 'Pass the cone on. Each phone sees the other write.', [await shot(a), await shot(f)]]);
const day = async () => { await a.goto(`${s.url}/#/bill/kopi`); await a.waitForSelector('[data-act="jump"]'); await a.click('[data-act="jump"]'); await a.waitForTimeout(2800); await top(a); return shot(a); };
const four = await day(), ten = await day(); pics.push(['days', '#6B1433', '#fff', 'Day four, there is news. Day ten, the cone comes off.', [four, ten, await shot(a, '#under h2', 90)]]);
const w = await open('#/pool', { width: 1280, height: 860 }); pics.push(['pool', '#12503A', '#fff', 'The pool says yes only when its forecast says it can pay.', [await shot(w)]]);
const t = await open('#/bill/kopi'), m = await open('#/bill/milo'); pics.push(['bills', '#6B1433', '#fff', 'Every bill shows its lines, its forecast, and what is missing.', [await shot(m), await shot(t, '.cols .split', 150), await shot(t, '.bill', 84)]]);
const p = await (await b.newContext({ viewport: { width: 1920, height: 1080 } })).newPage(); await p.goto(s.url); await p.waitForSelector('main h1');
for (const [name, bg, ink2, text, imgs] of pics) {
  const wide = imgs.length === 1, W = wide ? 1240 : 400;
  await p.evaluate(([bg, c, text, imgs, W]) => { document.body.innerHTML = `<style>body{margin:0;width:1920px;height:1080px;background:${bg};color:${c};font-family:Archivo;overflow:hidden;display:flex;align-items:center;justify-content:space-between;gap:56px;padding:0 72px;box-sizing:border-box}h1{margin:0;font-size:${imgs.length > 2 ? 50 : 60}px;line-height:1.06;font-weight:850;font-stretch:88%;letter-spacing:-.02em;color:${c};flex:1;text-wrap:balance}div{display:flex;gap:26px}img{width:${W}px;border-radius:14px;display:block}</style><h1>${text}</h1><div>${imgs.map((x) => `<img src="data:image/png;base64,${x}">`).join('')}</div>`; }, [bg, ink2, text, imgs, W]);
  await p.waitForTimeout(300); await p.screenshot({ path: `${out}/${pics.findIndex((x) => x[0] === name) + 1}-${name}.png` });
}
await b.close(); s.close(); console.log(`${pics.length} pictures in ${out}`);
