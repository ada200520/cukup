// Tiny static server for tests and local play: node tests/serve.mjs [port]
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { room, ROOM_PATH } from '../server/rooms.js';
const root = fileURLToPath(new URL('../app', import.meta.url));
const type = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.woff2': 'font/woff2' };
// extra: { '/path': file } for the film's own stage page. SITE=https://... runs the browser tests against a live site instead.
export const serve = (port = 0, extra = {}) => process.env.SITE ? { url: process.env.SITE, close() {} } : new Promise((ok) => {
  const rooms = new Map(), keep = (id) => { if (!rooms.has(id)) { const m = new Map(); rooms.set(id, { get: async (k) => structuredClone(m.get(k)), put: async (k, v) => void m.set(k, structuredClone(v)) }); } return rooms.get(id); }, s = http.createServer(async (q, a) => {
    const r = new URL(q.url, 'http://x').pathname.match(ROOM_PATH);
    if (r) { const parts = []; for await (const c of q) parts.push(c); const got = await room(new Request(`http://x${q.url}`, { method: q.method, body: ['GET', 'HEAD'].includes(q.method) ? undefined : Buffer.concat(parts) }), keep(r[1])); a.writeHead(got.status, Object.fromEntries(got.headers)).end(await got.text()); return; }
    const p = normalize(decodeURIComponent(new URL(q.url, 'http://x').pathname)).replace(/^(\.\.[/\\])+/, '');
    try { const f = extra[p] || join(root, p.endsWith('/') ? `${p}index.html` : p), body = await readFile(f); a.writeHead(200, { 'content-type': type[extname(f)] || 'application/octet-stream' }).end(body); } catch { a.writeHead(404).end('not found'); }
  }).listen(port, '127.0.0.1', () => ok({ url: `http://127.0.0.1:${s.address().port}`, close: () => s.close() }));
});
if (process.argv[1] === fileURLToPath(import.meta.url)) console.log((await serve(Number(process.argv[2]) || 8791)).url);
