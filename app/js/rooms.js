// Keeps one cone, or one bill without a cone, the same for everyone who has the same link. Everything still works when the server does not answer: the link carries the drawings.
import * as st from './store.js';
import { pack, unpack, newId } from './cone.js';
export const newRoom = () => (newId() + newId() + newId()).slice(0, 12);
let down = false; // no server at this address: stop asking until the page is opened again
const PATIENCE = 8000; // ms. A request that hangs must not stop the ones after it
const failed = new Set(); // animals whose last message did not arrive
export const unsent = (id) => failed.has(id) && !down && !!(st.myMark(id) || st.myGifts(id) || st.speaksFor(id)), // only if there was something to send
  alone = () => down;
async function call(id, body) {
  const room = st.roomOf(id); if (!room || down) return null;
  try {
    const signal = AbortSignal.timeout?.(PATIENCE), r = await fetch(`api/room/${room}`, body ? { method: 'PUT', signal, headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) } : { signal, cache: 'no-store' });
    if (r.status === 404) down = true; if (r.status === 400 || r.status === 409) return { refused: true }; if (!r.ok) return null; const got = await r.json();
    if (got.animal !== id) return got.animal ? { refused: true } : null; // null: nobody has written to this room yet
    return st.takeRoom(id, { ...got, marks: got.marks.flatMap(([d, from]) => unpack(d).slice(0, 1).map((m) => ({ ...m, from }))) });
  } catch { return null; }
}
// Sends your own mark, what you gave, and the writing that came to you in the link. What did not arrive is sent again with the next look.
export async function push(id, { gone = [], remove = [] } = {}) {
  const n = st.owe(id, gone, remove), owed = st.owed(id);
  const r = await call(id, { animal: id, key: st.myKey(), who: st.myTag(), gifts: st.myLines(id), gone: owed.gone, remove: owed.remove, ...(st.state().next[id] ? { next: st.state().next[id] } : {}), ...(st.speaksFor(id) ? { care: st.careOf(id), bill: st.travels(id) } : {}), marks: st.marks(id).filter((m) => !m.staff).map((m) => ({ d: pack([m]), ...(st.isMine(m) ? { mine: true } : {}) })) });
  if (r) { st.sent(id, n); failed.delete(id); } else failed.add(id);
  return r?.refused ? null : r;
}
export async function pull(id) { if (st.owed(id)) return push(id); const r = await call(id); return r?.refused ? null : r; }
