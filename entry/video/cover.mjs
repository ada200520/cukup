// Draws the cover image with the app's own cone and handwriting. Run: node entry/video/cover.mjs [folder]
import { fileURLToPath } from 'node:url';
import { launch } from '../../tests/browser.mjs';
import { serve } from '../../tests/serve.mjs';
const out = process.argv[2] || fileURLToPath(new URL('..', import.meta.url)), s = await serve(), b = await launch(), p = await b.newPage({ viewport: { width: 1120, height: 560 }, deviceScaleFactor: 2 });
await p.goto(s.url); await p.waitForSelector('.cone');
await p.evaluate(async () => {
  const { coneSvg } = await import('/js/coneview.js'), { SEED_BILLS } = await import('/js/data.js'), { sizeFor } = await import('/js/cone.js'), pet = SEED_BILLS.find((x) => x.id === 'kopi').pet, w = (id, t, a, z) => ({ id, t, a, z: z || sizeFor(t, 1.2), ink: true });
  const fish = { id: 'fish1', ink: true, s: [[[238, 338], [252, 326], [270, 324], [286, 332], [296, 344], [310, 334], [309, 352], [296, 345], [282, 356], [264, 358], [248, 350], [238, 338]], [[258, 338], [258.5, 338.5]]] };
  document.body.innerHTML = `<style>body{margin:0;width:1120px;height:560px;background:#F7DC6F;color:#3A0C1E;font-family:Archivo;overflow:hidden;position:relative}h1{position:absolute;left:64px;top:84px;margin:0;font-size:78px;line-height:1.02;font-weight:850;font-stretch:88%;letter-spacing:-.025em;width:520px}p{position:absolute;left:66px;bottom:56px;margin:0;font-size:30px;font-weight:650;font-stretch:110%}.c{position:absolute;right:-52px;top:-44px;width:648px}</style><h1>Write on<br>the cone.<br>Pay part of<br>the bill.</h1><p>Cukup</p><div class="c">${coneSvg({ pet, marks: [w('aaaa1', 'still fierce', 1.45, 22), w('bbbb7', '10 days', 5.1, 19), w('ccc33', 'Ravi', 3.62, 26), fish, w('ddd21', 'Mei', 4.32, 24)], sponsor: 'Whisker & Bowl (invented sponsor)', turn: 0 })}</div>`; await document.fonts.ready;
});
await p.waitForTimeout(300); await p.screenshot({ path: `${out}/cover.png` }); await b.close(); s.close(); console.log('cover.png');
