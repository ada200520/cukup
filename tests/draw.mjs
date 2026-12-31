// Writes on the cone the way a finger does: many small moves, slower in curves, at the bottom of the ring where the empty space is.
import { along } from '../app/js/cone.js';
const FISH = [[[232, 338], [246, 326], [264, 324], [280, 332], [290, 344], [304, 334], [303, 352], [290, 345], [276, 356], [258, 358], [242, 350], [232, 338]], [[252, 338], [252.5, 338.5]]];
export async function draw(p, { text = 'Ravi', fish = true, pace = 6, rnd = Math.random } = {}) {
  await p.evaluate(() => { const r = document.querySelector('#cone svg').getBoundingClientRect(); if (r.bottom > innerHeight - 50 || r.bottom < 200) scrollTo({ top: 0, behavior: 'instant' }); });
  const box = await p.locator('#cone svg').boundingBox(), to = ([x, y]) => [box.x + (x / 400) * box.width, box.y + (y / 400) * box.height];
  const strokes = [...along(text, Math.PI + (fish ? .28 : 0), 27), ...(fish ? FISH : [])];
  for (const s of strokes) {
    const pts = []; for (let i = 0; i < s.length - 1; i++) { const n = Math.max(2, Math.round(Math.hypot(s[i + 1][0] - s[i][0], s[i + 1][1] - s[i][1]) / 5)); for (let k = 0; k < n; k++) { const u = k / n; pts.push([s[i][0] + (s[i + 1][0] - s[i][0]) * u, s[i][1] + (s[i + 1][1] - s[i][1]) * u, u]); } } pts.push([...s[s.length - 1], 1]);
    await p.mouse.move(...to(pts[0])); await p.mouse.down();
    for (const q of pts) { await p.mouse.move(...to(q)); if (pace) await p.waitForTimeout(pace * (1 + (1 - Math.sin(Math.PI * q[2])) * 1.6 + rnd())); }
    await p.mouse.up(); if (pace) await p.waitForTimeout(60 + rnd() * 90);
  }
}
