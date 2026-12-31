import { launch } from './browser.mjs';
import { serve } from './serve.mjs';
const out = process.argv[2], srv = await serve(), br = await launch();
const pages = { home: '#/', bill: '#/bill/milo', nenek: '#/bill/nenek', vote: '#/vote', plan: '#/plan', pool: '#/pool', post: '#/post' };
await Promise.all([['d', 1280, 860], ['m', 390, 844]].map(async ([k, width, height]) => {
  const c = await br.newContext({ viewport: { width, height }, deviceScaleFactor: 1 }), p = await c.newPage();
  p.on('console', (m) => m.type() === 'error' && console.log(k, 'console:', m.text())); p.on('pageerror', (e) => console.log(k, 'error:', e.message));
  for (const [n, h] of Object.entries(pages)) {
    await p.goto(`${srv.url}/${h}`); await p.waitForSelector('main h1, main h2'); await p.evaluate(() => document.fonts.ready);
    await p.screenshot({ path: `${out}/${k}-${n}.png`, fullPage: true });
    const over = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth); if (over > 0) console.log(k, n, 'sideways scroll', over);
  }
}));
await br.close(); srv.close(); console.log('done');
