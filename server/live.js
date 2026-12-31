// The site on Cloudflare: the static app, and one small room for each shared cone.
import { room, ROOM_PATH, KEEP_DAYS } from './rooms.js';
export class Room {
  constructor(state) { this.store = state.storage; }
  async fetch(req) { const r = await room(req, this.store); if (req.method === 'PUT' && r.ok) await this.store.setAlarm(Date.now() + KEEP_DAYS * 864e5); return r; }
  async alarm() { await this.store.deleteAll(); } // nobody has written for 60 days
}
const no = (status) => new Response(null, { status });
// Chat apps show the picture of a link only from a full address, so the page gets its own.
async function page(req, env, origin) {
  const r = await env.ASSETS.fetch(req); if (r.status !== 200 || !/text\/html/.test(r.headers.get('content-type') || '')) return r;
  const html = (await r.text()).replace('content="cover.jpg"', `content="${origin}/cover.jpg"><meta property="og:url" content="${origin}/"`);
  return new Response(html, { headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'public, max-age=0, must-revalidate' } });
}
export default {
  async fetch(req, env) {
    const { pathname, origin } = new URL(req.url), m = pathname.match(ROOM_PATH);
    if (!m) return pathname.startsWith('/api/') ? no(404) : page(req, env, origin);
    if (req.method === 'PUT' && req.headers.get('origin') !== origin) return no(403); // only our own page writes
    // One office or one phone network can share an address. Watching a cone is counted for each cone, writing for the whole address.
    if (!(await env.LIMIT.limit({ key: `${req.headers.get('cf-connecting-ip') || ''}${req.method === 'PUT' ? '' : m[1]}` })).success) return no(429);
    return env.ROOM.get(env.ROOM.idFromName(m[1])).fetch(req);
  },
};
