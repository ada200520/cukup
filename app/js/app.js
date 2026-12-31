import * as st from './store.js';
import { setModels, models, priceCheck, priceItems, countWords } from './models.js';
import { portrait, groundOf, COAT_NAMES } from './pet.js';
import { SPONSOR, CLINICS } from './data.js';
import { pack, unpack, calendarFile, roomiest, middleOf, seat, isFull, rude, contact, unkind, elsewhere } from './cone.js';
import { mountCone, picture, thumb, fitType, coneSvg } from './coneview.js';
import { writable } from './hand.js';
import { newRoom, pull, push, unsent, alone } from './rooms.js';
import { MOST_PHOTOS, OTHER, kindOf } from './posted.js';

const $ = (s, root = document) => root.querySelector(s);
const main = $('#main'), sheet = $('#sheet');
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const rm = (x) => `RM${st.fmt(x)}`;
const rmr = (x) => `RM${st.fmt(Math.round(x))}`;
const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const pc = (x) => `${Math.round(x * 100)}%`;
const say = (t) => { const el = $('#say'); el.textContent = ''; setTimeout(() => { el.textContent = t; }, 60); };
const ageText = (m) => (m < 12 ? plural(m, 'month') : plural(Math.round(m / 12), 'year')) + ' old';
const daysText = (n) => (n === 0 ? 'due today' : `${plural(n, 'day')} left`);
let news = null; // the word the rescuer has just added
let freshStamp = null; // bill whose stamp should drop in on the next draw
const word = (v) => (v.pet.gender === 2 ? { she: 'she', her: 'her', She: 'She', obj: 'her' } : v.pet.gender === 1 ? { she: 'he', her: 'his', She: 'He', obj: 'him' } : { she: 'it', her: 'its', She: 'It', obj: 'it' });
const wears = (v) => ['on', 'soon'].includes(v.stage);
const face = (v) => portrait(v.pet, 'portrait', wears(v), v.stage === 'died' ? 'rest' : v.stage === 'off' ? 'happy' : wears(v) && v.pet.cross ? 'cross' : '');
const treated = (v) => v.stage !== 'died' || st.state().died[v.id] !== 'before';
// What may not be written, and why.
const NO_NUMBERS = 'Gifts go only to the clinic. Leave out phone numbers, accounts, links and other ways to pay or chat.';
const SAFE = 'Pay only on this page. Nobody from Cukup, and no rescuer, will ask you to bank in to a person.';
const refused = (t) => (rude(t) ? 'Choose a kinder word. Children see this cone too.' : unkind(t) ? NO_NUMBERS : '');
const hasCone = (v) => ['on', 'soon', 'off'].includes(v.stage) || (v.stage === 'died' && !!v.cone && treated(v));

// ---------- pieces ----------
function stampFor(v, small) {
  if (v.stage === 'died') return '';
  const f = freshStamp === v.id ? ' fresh' : '';
  if (v.full) return `<span class="stamp cukup${f}">CUKUP</span>`;
  if (v.settled) return small ? '' : '<span class="stamp wait">UNPAID</span>';
  if (v.review) return '<span class="stamp wait">BEING CHECKED</span>';
  if (v.promised && !small) return `<span class="stamp${f}">PROMISED</span>`;
  if (v.part && !small) return `<span class="stamp part${f}">${rm(st.FIRST())} PROMISED</span>`; // it cannot wait, and the pool cannot promise all of it yet
  return '';
}
const status = (v) => (v.stage === 'died' ? '<span class="tag no">Closed</span>' : v.full ? '<span class="tag">Paid in full</span>' : v.settled ? '<span class="tag bad">Not paid in full</span>' : v.review ? '<span class="tag bad">Being checked</span>'
  : v.promised ? '<span class="tag">Promised</span>' : v.part ? `<span class="tag part">First ${rm(st.FIRST())} promised</span>` : '<span class="tag no">Not promised yet</span>');

function lineRow(v, l, i) {
  const left = l.rm - l.paid, done = left <= 0.004;
  const who = l.names.length ? '<span class="who">You paid part of this</span>' : '';
  const open = !done && (!v.settled || v.late) && !v.review && v.stage !== 'died', body = `${done ? '<span class="box"></span>' : `<span class="tap" aria-hidden="true">${open ? 'Pay' : ''}</span>`}<span class="item">${esc(l.item)}${who}</span>
    <span class="rm">${rm(l.rm)}${!done && l.paid > 0 ? `<span class="left">${rm(left)} to go</span>` : ''}</span>`;
  const p = Math.round((l.paid / l.rm) * 100);
  if (!treated(v)) { const did = st.DONE_FIRST.includes(l.item), ok = did && !v.settled.unpaid; return `<li><div class="line${ok ? ' done' : ''}" style="--p:${ok ? 100 : 0}%"><span class="${ok ? 'box' : 'tap'}"></span><span class="item">${esc(l.item)}${did ? '' : '<span class="who">Not done</span>'}</span><span class="rm">${rm(l.rm)}</span></div></li>`; } // it died before the yes: only the work already done is paid
  if (!open) return `<li><div class="line${done ? ' done' : ''}" style="--p:${done ? 100 : p}%">${body}${done ? '<span class="sr">Paid</span>' : ''}</div></li>`;
  return `<li><button type="button" class="line" style="--p:${p}%" data-act="pay" data-id="${esc(v.id)}" data-line="${i}"><span class="sr">Pay for </span>${body}</button></li>`;
}

function billSheet(v, { story = true, heading = 'h1', link = false } = {}) {
  const name = link ? `<a href="#/bill/${esc(v.id)}" style="color:inherit;text-decoration:none">${esc(v.pet.name)}</a>` : esc(v.pet.name);
  return `<article class="bill" aria-label="${esc(v.pet.name)}'s bill">
    <div class="bill-head">${face(v)}<div><${heading} class="bill-name">${name}</${heading}>
      <p class="bill-meta">${esc(ageText(v.pet.age))}. ${esc(v.clinic)}<br>Invoice ${esc(v.invoice)}, sent by ${esc(v.rescuer)}</p></div></div>
    ${story && v.stage !== 'died' ? `<p class="story">${esc(v.stage === 'off' && v.healed ? v.healed : hasCone(v) && v.after && v.stage !== 'soon' ? v.after : v.story)}</p>${v.id.startsWith('p-') ? `<p class="safe">${SAFE}</p>` : ''}` : ''}
    <ul class="lines">${v.lines.map((l, i) => lineRow(v, l, i)).join('')}</ul>
    <div class="total${v.full && v.stage !== 'died' ? ' full' : ''}">${!treated(v) ? `<b>${v.settled.unpaid || !v.settled.work ? 'Closed' : `${rm(v.settled.work)} paid`}</b>${v.settled.returned ? `<span>The other ${rm(v.settled.returned)} joined the pool.</span>` : ''}` : v.stage === 'died' && !v.full && !v.settled ? `<b>The pool pays the last ${rm(v.gap)}</b><span>on the due date. Nobody is asked for more.</span>` : v.full ? `<b>${rm(v.total)} paid</b><br><span>${esc(v.clinic)} has all of it. Receipt ${esc(v.invoice)}-R (example).</span>`
    : v.settled?.closed ? `<b>Closed</b><span>${rm(v.raised)} went to the clinic.</span>` : `<b>${rm(v.gap)} still to pay</b><span>of ${rm(v.total)}, ${v.late ? `open until day ${v.ends}` : daysText(v.days_left)}</span>`}</div>
    ${stampFor(v)}</article>`;
}

function slip(v) {
  return `<li><a class="slip" href="#/bill/${esc(v.id)}"><div class="slip-head">${face(v)}<div><h3>${esc(v.pet.name)}</h3>
    <span class="small muted">${st.myMark(v.id) ? 'Your writing is on this cone' : `${v.came && v.day <= 4 ? `Came in ${v.day ? `${plural(v.day, 'day')} ago` : 'today'}` : esc(ageText(v.pet.age))}, ${v.late ? 'past its due date' : v.settled || v.full ? 'closed' : daysText(v.days_left)}`}</span></div></div>
    <ul>${v.lines.map((l) => `<li style="--p:${Math.round((l.paid / l.rm) * 100)}%"><span>${esc(l.item)}</span><span>${rm(l.rm)}</span></li>`).join('')}</ul>
    <div class="slip-foot"><span>${v.stage === 'died' ? '' : v.full ? 'Cukup' : v.settled ? `${rm(v.gap)} missing` : `${rm(v.gap)} to go`}</span>${status(v)}</div></a></li>`;
}

// How the missing money is expected to arrive
function forecastBlock(v) {
  if (v.full || v.settled || v.review) return '';
  const crowd = Math.round(v.crowd.expected), rest = Math.max(0, Math.round(v.gap) - crowd);
  const w = (x) => `flex:${Math.max(0, x)} 1 0`, carries = v.promised ? 0 : Math.min(rest, st.carries(v.id));
  const head = v.promised ? (v.stage === 'on' ? 'Why the clinic did not wait' : 'The clinic can start today') : v.part ? `The first ${rm(st.FIRST())} is promised` : 'The pool cannot promise this one yet';
  const took = v.urgent ? st.yesToday(v.id) : [], own = v.promised ? null : st.ownYes(v.id), w0 = word(v), why = typeof v.urgent === 'string' ? `: ${esc(v.urgent)}` : '', hurry = !v.urgent ? '' : v.promised ? `${esc(v.clinic)} says ${w0.she} ${v.stage === 'on' ? 'could not' : 'cannot'} wait${why}. ` : `${esc(v.clinic)} says ${w0.she} cannot wait${why}. So ${w0.her} bill goes before the ones that can wait${v.part ? `, and the pool has promised its first ${rm(st.FIRST())}. The clinic gets that much on the due date, even if the bill never fills` : ''}. `, text = hurry + (v.promised
    ? `The pool has promised ${esc(v.clinic)} that this bill will be paid in full by the due date. It pays only what is still missing on that day. If it were ever short, the clinic would get the rest from the next money in, at the latest 30 days later.`
    : `The pool says yes${v.part ? ' to all of it' : ''} only when the forecast says it can keep every promise. ${own ? `About ${rm(own)} more for ${esc(v.pet.name)}, or ${rm(st.needs(v.id))} <a href="#/plan">in the pool</a>, and the clinic has its yes.` : `About ${rm(st.needs(v.id))} more <a href="#/plan">in the pool</a>, and the clinic has its yes.`}${took.length ? ` It was less this morning. ${took.map((x) => `${esc(st.bill(x).pet.name)}'s`).join(' and ')} clinic got its yes since then, and the same money cannot stand behind two bills.` : ''} If money is still missing on the last day, the pool pays it if it can.`);
  return `<section class="block"><h2>${head}</h2><p>${text}</p>
    <div class="split" role="img" aria-label="${rm(v.raised)} given so far, about ${rm(crowd)} more expected from strangers, about ${rm(rest)} ${v.promised ? 'from the pool' : 'likely to be missing'}">
      <i class="k-in" style="${w(v.raised)}"></i><i class="k-crowd" style="${w(crowd)}"></i><i class="${v.promised ? 'k-pool' : 'k-miss'}" style="${w(rest)}"></i>${carries ? `<b class="limit" style="right:${((carries / v.total) * 100).toFixed(2)}%"></b>` : ''}</div>${carries ? `<p class="limit-note">The pool can carry ${rm(carries)} of this bill today. The missing part has to come down to the line.</p>` : ''}
    <ul class="key"><li><i class="k-in"></i><span>Given so far</span><b>${rm(v.raised)}</b></li>
      <li><i class="k-crowd"></i><span>Likely still to come from strangers</span><b>${rmr(crowd)}</b></li>
      <li><i class="${v.promised ? 'k-pool' : 'k-miss'}"></i><span>${v.promised ? 'The pool expects to add' : 'Likely to be missing'}</span><b>${rmr(rest)}</b></li></ul>
    <details><summary>See the whole forecast</summary>
      <table><tr><th>Strangers bring at least</th><th class="n">Chance</th></tr>${[1, 4, 6, 9].map((k) => {
    const p = Math.min(...v.crowd.curve.slice(0, k + 1));
    return `<tr><td>${rmr(v.gap * models().pool.grid[k])}${k === 9 ? ', the whole gap' : ''}</td><td class="n">${pc(p)}</td></tr>`;
  }).join('')}</table>
      <p class="small muted" style="margin-top:.6rem">The model looks at the size of the bill, the days left, gifts so far and the rescuer's followers. It learned from invented history, so read it as a working example.${v.crowd.brief ? ' This bill is due in under 10 days, sooner than any it learned from, so it counts on less.' : ''}</p></details>${v.promised ? `<details><summary>What the clinic would sign</summary><p>In a real pilot, ${esc(v.clinic)} would get 30% on the day of the yes and the rest on the due date, up to the amount it confirmed. A higher bill needs a new confirmation. If ${esc(v.pet.name)} died, the pool would still pay for the work done.</p><p class="small muted" style="margin-top:.6rem">No clinic has seen these terms yet. This demo pays everything on the due date.</p></details>` : ''}</section>`;
}
const WAITS = ['The same day', 'Within a week', 'Within a month', '1 to 3 months', 'Over 100 days'];
const waitBars = (care) => `<div class="waits">${care.probs.map((p, i) => `<div><span>${WAITS[i]}</span><i style="width:${Math.max(1, p * 100 / Math.max(...care.probs))}%"></i><span class="n">${pc(p)}</span></div>`).join('')}</div>`;
function careBlock(pet, care, note = '') {
  const she = pet.gender === 2 ? 'her' : pet.gender === 1 ? 'him' : 'them';
  return `<section class="block"><h2>After the clinic</h2><p>How long animals like ${esc(pet.name || 'this one')} usually wait for a home:</p>
    ${waitBars(care)}
    <p>Feeding ${she} for a wait like that costs about ${rm(care.foodRm)}. ${care.longWait >= models().pool.long_cut ? 'A wait that long moves the bill up the pool\'s queue.' : ''}</p>${note}</section>`;
}

// ---------- screens ----------
let flow = null;   // what just happened on a cone: { id, step: 'pencil' | 'paid' | 'left' | 'free', ... }
let friend = null; // a cone opened from someone's link: { id, ids }
let cone = null;   // the cone on the page
const opOf = (v) => (['surgery', 'sterilisation'].includes(v.kind) ? `had ${word(v).her} operation` : 'was treated');

// What happens to the gifts when an animal dies before the pool could say yes.
function beforeYes(v) {
  const { work, gave, paid, unpaid, returned } = v.settled, she = word(v).She; if (!work) return `${she} was not treated yet, so there is nothing to pay.${returned ? ` The ${rm(returned)} people gave joined the pool for the next animal.` : ''}`;
  return `${she} was not treated yet, but the clinic had done ${rm(work)} of work. ${!unpaid ? `${gave && paid ? 'The gifts and the pool' : gave ? 'The gifts' : 'The pool'} paid it${returned ? `, and the other ${rm(returned)} joined the pool for the next animal` : ''}.` : `${gave ? `The gifts paid ${rm(gave)} of it. ` : ''}${paid ? `The pool paid ${rm(paid)}, the part it had promised` : 'The pool had not promised this bill'}, so ${esc(v.rescuer)} still has to find ${rm(unpaid)}.`}`;
}
const offDay = (v) => st.diary(v.id).find((e) => e.what === 'off')?.day;
function heading(v) {
  const n = esc(v.pet.name), w = word(v), who = esc(v.clinic), mine = st.myMark(v.id)?.ink, more = st.friendsOn(v.id);
  if (v.stage === 'died') return [`${n} died`, !treated(v) ? `${beforeYes(v)} Nobody is asked for more.` : `The clinic did the work on ${w.her} bill, so ${v.full ? 'it is paid' : v.settled ? `${rm(v.gap)} still has to be found by ${esc(v.rescuer)}` : `the pool pays the last ${rm(v.gap)} on the due date, day ${v.due}`}. Everything people wrote is kept here.`];
  if (v.stage === 'off') return [`${n}'s cone is off`, `${v.day === offDay(v) ? 'The vet said today' : `The vet took it off on day ${offDay(v)}`}. This is ${w.her} cone, unclipped and laid flat, with the writing that reached you.`];
  if (friend?.id === v.id && !friend.back && !mine) return [`Someone you know wrote on ${n}'s cone`, v.stage === 'soon' ? `It goes on tomorrow. Add yours${v.full ? ' in the space that is left' : ', then help with the bill'}.` : v.full ? `${w.She} ${opOf(v)}, and ${w.her} bill is paid. Add yours in the space that is left.` : `${w.She} ${opOf(v)} before ${w.her} bill was paid. Add yours, then help with the bill.`];
  if (v.stage === 'soon') return [`${n}'s cone goes on tomorrow`, `${st.onPromise(v.id) ? `The pool has just promised ${who}, so ${w.she} can be treated.` : `${w.her[0].toUpperCase() + w.her.slice(1)} bill is paid, so ${who} can treat ${w.obj} now.`} ${st.others(v.id).length ? 'There is room next to what others wrote.' : `Nobody ${st.myMark(v.id) ? 'else ' : ''}has written on ${w.her} cone yet.`}`];
  const late = st.diary(v.id).filter((e) => e.t && e.day <= v.day).pop(); // the last word the rescuer wrote after some days
  if (late) return [`${esc(v.rescuer)} wrote "${esc(late.t)}" on ${n}'s cone`, `It is ${v.day ? `day ${v.day}` : 'the first day'}. ${st.canAnswer(v.id) ? 'Answer with a drawing. ' : ''}${v.full ? `${w.her[0].toUpperCase() + w.her.slice(1)} bill is paid, and the` : 'The'} vet takes the cone off in ${plural(offDay(v) - v.day, 'day')}.`];
  if (mine && more) return [more === 1 ? `You are both on ${n}'s cone now` : `You and ${more} others are on ${n}'s cone now`, `${w.She} ${opOf(v)} before ${w.her} bill was paid.${v.full ? ' Now it is.' : ''}`];
  if (v.full) return [`${n}'s bill is paid`, st.onPromise(v.id) ? `${w.She} still wears the cone. ${w.She} ${opOf(v)} before anyone knew who would pay.` : `${w.She} wears the cone now. ${who} started as soon as the bill was full.`];
  return [`${n} ${opOf(v)} before ${v.raised > 0 ? `${w.her} bill was paid` : 'anyone paid'}`, `Cukup promised ${w.her} clinic the money${mine ? `, and you paid a bit of ${w.her} bill` : `. Write on ${w.her} cone and pay a bit of the bill`}.`];
}
const HINT = (id) => `${st.canAnswer(id) ? 'Draw your answer' : 'Write or draw'} with your ${matchMedia('(pointer: coarse)').matches ? 'finger' : 'mouse'}, or`;
// Who may write now: one mark each, and one answer to every word the rescuer adds. A cone with no room left takes nobody new.
const noRoom = (v) => st.friendsOn(v.id) + st.strangersOn(v.id) > 5 && isFull(st.marks(v.id));
const mayWrite = (v) => { const m = st.myMark(v.id); return wears(v) && (m ? !m.ink || st.canAnswer(v.id) : !noRoom(v)); };
const hint = (t) => { if (!$('#cone-hint')) return; $('#cone-hint').textContent = t || HINT(pageId() || $('.stage')?.dataset.id); $('[data-act="type"]').hidden = !!t; $('[data-act="rub"]').hidden = !t; };
// Who shares this cone, once it has been passed on.
function roomLine(v) {
  const took = st.state().took[v.id], gave = st.myGifts(v.id);
  if (took && wears(v)) return `${v.rescuer} took your writing off.${gave ? ` Your ${rm(gave)} still pays ${word(v).her} bill.` : ''}`;
  const before = st.strangersOn(v.id); if (!st.roomOf(v.id) && before && hasCone(v) && v.stage !== 'died') return `${plural(before, 'person', 'people')} wrote here before you. They are invented, like the animals.`;
  if (!st.roomOf(v.id) || v.stage === 'died') return ''; if (unsent(v.id)) return 'Not sent yet. It goes out by itself when you are back online.';
  if (st.state().left[v.id]) return 'The shared cone is full. Your writing stays on your own screen, and a gift still counts.';
  const n = st.crew(v.id), all = Math.min(v.total, gave + st.friendGifts(v.id)), friends = st.friendGifts(v.id) > 0;
  if (!hasCone(v)) return friends ? `You and your friends gave ${rm(all)} so far.` : alone() ? '' : st.speaksFor(v.id) ? 'Nobody has opened your link and paid yet. Their gifts will show here.' : gave ? 'Your friend sees what you gave on their screen too.' : 'A friend sent you this bill. What you give shows on their screen too.';
  if (st.others(v.id).length) return `${plural(n, 'person', 'people')} ${n === 1 ? 'has' : 'have'} written here${all ? n === 1 ? ` and paid ${rm(all)}` : `. Together they paid ${rm(all)}` : ''}.`;
  return friends ? `Together you paid ${rm(all)}.` : alone() || v.stage === 'off' ? '' : st.myMark(v.id) ? 'Nobody has written next to you yet. Their writing will appear here.' : 'You are the first one here. Friends who join write next to you.';
}
const pageId = () => $('.stage, .detail')?.dataset.id || null; // the animal this page is about
const roomText = (id) => { if (pageId() === id && $('#room')) $('#room').textContent = roomLine(st.bill(id)); };
const whose = (v) => `${v.stage === 'off' || st.others(v.id).length ? 'Tap any writing to see it written again. ' : ''}${v.stage !== 'died' && st.others(v.id).length ? `<button type="button" class="link" data-act="wrote" data-id="${esc(v.id)}">Hide someone's writing</button>` : ''}`;
function coneBlock(v) {
  const [h, lead] = heading(v), can = mayWrite(v), full = !can && wears(v) && !st.myMark(v.id);
  return `<section class="stage stage-${v.stage}" data-id="${esc(v.id)}" style="--ground:${groundOf(v.pet)}"><div class="stage-text"><h1>${h}</h1><p class="lead">${lead}</p></div>
    <div class="cone-box" id="cone"></div>
    ${can ? `<div class="cone-tools"><p><span id="cone-hint">${HINT(v.id)}</span> <button type="button" class="link" data-act="type">type it</button><button type="button" class="link" data-act="rub" hidden>rub out</button></p></div>` : full ? '<div class="cone-tools"><p>This cone is full. There is no room left to write.</p></div>' : ''}<p class="room" id="room" role="status">${roomLine(v)}</p><p class="who-wrote" id="whose">${whose(v)}</p></section>`;
}
// ----- under the cone: the bill, one step at a time -----
function lineFor(v) { let best = -1; v.lines.forEach((l, i) => { const left = l.rm - l.paid; if (left > 0.004 && (best < 0 || left < v.lines[best].rm - v.lines[best].paid)) best = i; }); return best; }
function giftPicks(v) {
  const i = lineFor(v), l = v.lines[i], left = Math.max(Math.round((l.rm - l.paid) * 100) / 100, st.least(v)), next = st.nextYes(v.id), item = esc(l.item.toLowerCase().replace(/, per night/, '')), out = next ? [{ rm: next.rm, why: next.rm < left ? `Part of the ${item}` : next.rm > left ? `The ${item} and a little more` : `The whole ${item}` }] : [];
  for (const x of [10, 20]) if (x < left && out.length < 2 && !out.some((o) => o.rm === x)) out.push({ rm: x, why: `Part of the ${item}` });
  if (!out.some((o) => o.rm === left)) out.push({ rm: left, why: l.paid ? `The rest of the ${item}` : `The whole ${item}` });
  out.sort((a, b) => a.rm - b.rm); return { line: i, picks: out, next, start: next?.rm ?? out[0].rm }; // the smallest gift that starts one more clinic is chosen for you
}
let strip = null; const payLabel = (x) => `Pay ${rm(x + Math.round(st.FEES.qr.fee(x) * 100) / 100)}`;
// What the page offers when you come back: the same as when you left.
function kept(v) { const m = st.myMark(v.id); return !m || !wears(v) ? null : m.ink ? { step: 'back' } : v.full || v.settled ? null : { step: 'pencil' }; }
const underHtml = (v) => (v.stage === 'off' ? homeBlock(v) : wears(v) && !st.myMark(v.id) && noRoom(v) ? togetherBlock(v) : stripHtml(v));
function stripHtml(v) {
  const now = v.stage === 'died' ? null : flow?.id === v.id && flow.step !== 'news' ? flow : kept(v); if (!now) return '';
  const n = esc(v.pet.name), w = word(v), paidBy = now.hand && !now.hand.repeat ? (now.hand.held ? `<p class="small muted">${esc(SPONSOR.short)} (invented) pays PetFinder.my for writing done by hand. We could not tell this time, so it did not count. Nothing changes for you.</p>` : `<p class="small muted">A real hand drew that, so ${esc(SPONSOR.short)} (invented) pays PetFinder.my ${rm(SPONSOR.perMark)}. In a live version only signed-in members count.</p>`) : '';
  if (now.step === 'pencil') {
    if (v.full || v.settled) return ''; const g = giftPicks(v), u = g.next && st.bill(g.next.id); strip = { id: st.newPaymentId(), billId: v.id, line: g.line, picks: g.picks }; const first = g.start;
    return `<form class="strip" id="strip"><h2>It is in pencil. Pay part of ${w.her} bill and it turns to ink.</h2>
      ${u ? `<p class="also">${portrait(u.pet)}<span>${rm(g.next.rm)} or more also lets ${esc(u.pet.name)}'s clinic start.</span></p>` : ''}
      <div class="gifts" role="radiogroup" aria-label="How much">${g.picks.map((x) => `<label class="gift"><input type="radio" name="g" value="${x.rm}"${x.rm === first ? ' checked' : ''}><span><b>${rm(x.rm)}</b><span>${x.why}</span></span></label>`).join('')}</div>
      <p class="err" id="strip-err" role="alert"></p><button class="btn wide">${payLabel(first)}</button>
      <div class="row links"><button type="button" class="link" data-act="other">Another amount</button><button type="button" class="link" data-act="leave">Leave it in pencil</button></div>
      <p class="small muted">Simulated payment, bank fee included. No money moves.</p>${paidBy}</form>`;
  }
  const pass = passRow(v);
  if (now.step === 'back') { const off = st.diary(v.id).find((e) => e.what === 'off').day - v.day; return `<section class="strip"><h2>Your writing is on ${w.her} cone</h2><p>The vet takes it off in ${plural(off, 'day')}. ${v.full ? '' : `${rm(v.gap)} of ${w.her} bill is still open.`}</p>${pass}</section>`; }
  if (now.step === 'left') return `<section class="strip"><h2>Your pencil stays on ${w.her} cone</h2><p>It turns to ink whenever you pay part of a line. A friend may want the space next to it.</p>${pass}${paidBy}</section>`;
  if (now.step === 'all') return `<section class="strip"><h2>Cukup. ${w.her[0].toUpperCase() + w.her.slice(1)} bill is full</h2><p>So every pencil on ${w.her} cone turns to ink, and yours does too.</p>${pass}</section>`;
  if (now.step === 'free') return `<section class="strip"><h2>${now.answer ? `Your answer is on ${w.her} cone` : 'Straight to ink'}</h2><p>${now.gave ? `Your ${rm(now.gave)} already went to ${esc(v.clinic)}, so there is nothing to pay now.` : v.full || v.settled ? `${n}'s bill is already paid, so there is nothing to pay here.` : 'There is nothing to pay for it.'}</p>${pass}${paidBy}</section>`;
  if (now.step !== 'paid') return '';
  const got = (now.added || []).map((id) => st.bill(id)).filter(Boolean), who = got[0], gift = rm(now.rm);
  if (v.full) return `<section class="strip"><h2>Cukup. That is enough.</h2><p>${now.over ? `Two of you paid the last part of ${w.her} bill at the same moment. One gift filled the bill, and ${rm(now.over)} joined the pool for the next animal.` : now.last ? `Your ${gift} was the last of ${w.her} bill.` : `Your ${gift} and what others gave paid ${w.her} whole bill.`} ${esc(v.clinic)} has all of it.</p>${who ? nextCard(who, `The money the pool kept ready for ${n} can now stand behind ${esc(who.pet.name)}.`) : ''}${v.stage === 'none' ? '<a class="btn" href="#/">See who is next</a>' : pass}${more()}</section>`;
  if (now.yes) return `<section class="strip"><h2>${n}'s clinic has its yes</h2><p>Your ${gift} was what the pool was waiting for. ${v.cone ? `${w.She} is treated tomorrow and the cone goes on, so you can write on it now.` : `${w.She} can be treated now.`} The pool pays what is still missing on the last day.</p>${pass}${more()}</section>`;
  if (who) return `<section class="strip"><h2>${esc(who.pet.name)}'s clinic has its yes too</h2>${nextCard(who, `Your ${gift} for ${n} freed enough of the pool to promise ${esc(who.pet.name)}.`)}${behind(who)}${pass}${more()}</section>`;
  const own = st.ownYes(v.id);
  return `<section class="strip"><h2>${gift} is ${v.promised ? 'on its way to' : 'kept for'} ${esc(v.clinic)}</h2><p>${rm(v.gap)} of ${w.her} bill is still open. ${own ? `About ${rm(own)} more for ${n} and ${w.her} clinic can start. A friend may have it.` : ''}</p>${pass}${more()}</section>`;
}
// Every open bill can be sent to a friend, with a cone or without, before and after you pay.
const passRow = (v) => `<div class="row"><button type="button" class="btn" data-act="pass" data-id="${esc(v.id)}">${hasCone(v) ? 'Pass the cone on' : `Send ${word(v).her} bill to a friend`}</button><button type="button" class="btn plain" data-act="tell" data-id="${esc(v.id)}">Tell me what happens</button></div>${wears(v) ? ahead(v) : ''}`;
// The demo's calendar. Somebody who opened a friend's link moves only their own screen: the days belong to whoever passed the cone on.
const onlyMe = (v) => (st.roomOf(v.id) && !st.speaksFor(v.id) ? ' on my screen only' : '');
const ahead = (v) => { const e = v.settled ? null : st.nextEvent(v.id); return e ? `<button type="button" class="link" data-act="jump" data-id="${esc(v.id)}">See day ${e.day} now${onlyMe(v)} (demo)</button>` : ''; };
// Three messages at most, and what they will say.
const endOf = (v) => (hasCone(v) && v.stage !== 'off' ? { what: 'off', day: offDay(v) } : { what: 'due', day: v.due });
function messages(v) {
  const n = esc(v.pet.name), r = esc(v.rescuer), gave = st.myGifts(v.id), when = (d) => `Day ${d}`, closed = [when(v.due), gave ? `${n}'s bill is closed. This is what your ${rm(gave)} did, and here is the clinic's receipt.` : `${n}'s bill is closed. This is how it was paid.`];
  const list = hasCone(v) ? st.diary(v.id).filter((e) => e.day > v.day && (e.what !== 'due' || gave)).map((e) => (e.what === 'word' ? [when(e.day), `${r} wrote something new on ${n}'s cone.`] : e.what === 'off' ? [when(e.day), `${n}'s cone is off. See everything people wrote on it.`] : e.what === 'due' ? closed : null)).filter(Boolean)
    : [...(v.promised ? [] : [['The same hour', `The pool said yes. ${n}'s clinic can start.`]]), closed];
  return list.length || v.day >= v.due ? list.slice(0, 3) : [closed];
}
const more = () => (st.state().plan ? '' : '<p class="small">Want the next clinic to hear yes too? In our tests, money given to the pool saved almost twice as many bills as the same money given bill by bill. <a href="#/plan">Give RM10 a month</a>.</p>'); // metrics.gift_test
const nextCard = (u, why) => `<a class="next" href="#/bill/${esc(u.id)}">${portrait(u.pet)}<span><b>${esc(u.pet.name)}</b><span>${why}${u.cone ? ` ${word(u).She === 'It' ? 'Its' : word(u).her[0].toUpperCase() + word(u).her.slice(1)} cone goes on tomorrow.` : ''}</span></span><span class="stamp fresh">PROMISED</span></a>`;

// A smaller bill went ahead of the first in the queue. The page says so.
function behind(who) { const v = st.poolHealth().waiting[0]; return v && v.id !== who.id ? `<p class="small muted">${esc(v.pet.name)} is first in the queue and still waits. ${word(v).her[0].toUpperCase() + word(v).her.slice(1)} bill is larger than the pool can promise today. ${esc(who.pet.name)}'s fits.</p>` : ''; }

const stillOpen = (v) => !v.full && !v.settled && !v.review && v.stage !== 'died';
const worn = (all) => all.filter((v) => stillOpen(v) && wears(v)).sort((a, b) => (st.myMark(a.id) ? 1 : 0) - (st.myMark(b.id) ? 1 : 0) || a.raised / a.total - b.raised / b.total); // the ones you have not written on, the emptiest bill first
// The next cone for you and the people who wrote on this one. Only animals that are in every browser already.
const nextCone = (id) => { const all = worn(st.bills()).filter((v) => v.id !== id && !st.myMark(v.id) && !v.id.startsWith('p-')), at = (v) => st.conesInOrder.indexOf(v.id); return all.sort((a, b) => at(a) - at(b))[0] || null; }; // friends on two phones are offered the same one
const movedOn = (id) => { const x = st.state().next[id], u = x && st.bill(x.animal); return u?.cone && !['off', 'died'].includes(u.stage) ? { ...x, u } : null; }; // where the people of this cone went. Your own pool may not have said yes to that animal yet: theirs has, and joining their room brings it
const joinLink = (x) => (st.roomOf(x.animal) === x.room ? `#/bill/${esc(x.animal)}` : `#/cone/${esc(x.animal)}//0/${esc(x.room)}`);
function togetherBlock(v) {
  const x = movedOn(v.id), u = x?.u || nextCone(v.id), n = esc(v.pet.name); if (!u) return '';
  const un = esc(u.pet.name), many = st.roomOf(v.id) && st.friendsOn(v.id) > 0;
  const [h, p, b] = x ? st.roomOf(x.animal) === x.room ? [`You took ${un}'s cone`, `Everyone who wrote on ${n}'s cone sees that on this page, and can join you there.`, `<a class="btn plain" href="${joinLink(x)}">Go to ${un}'s cone</a>`]
    : [`Your friends are on ${un}'s cone now`, `Somebody who wrote on ${n}'s cone took the next one. There is room next to them.`, `<a class="btn" href="${joinLink(x)}">Join them on ${un}'s cone</a>`]
    : [many ? 'Take the next cone together' : 'Take the next cone', `${un} is wearing one. ${many ? `Everyone who wrote on ${n}'s cone will see where you went.` : `Your writing on ${n}'s cone stays on your shelf.`}`, `<button type="button" class="btn plain" data-act="together" data-id="${esc(v.id)}" data-next="${esc(u.id)}">Write on ${un}'s cone</button>`];
  return `<section class="block after"><h2>${h}</h2><div class="after-row">${portrait(u.pet, 'portrait', true, u.pet.cross ? 'cross' : '')}<div><p>${p}</p>${b}</div></div></section>`;
}
// Every cone you wrote on, unclipped and laid flat once it is off. The empty place is the next one.
function shelf(first) {
  const ids = st.myCones().filter((id) => st.bill(id)?.stage === 'off' || id !== first).reverse(); if (!ids.length) return ''; const u = nextCone(first);
  return `<section class="pile"><h2>Your cones</h2><ul class="shelf">${ids.map((id) => { const v = st.bill(id), off = v.stage === 'off', n = st.crew(id); return `<li><a href="#/bill/${esc(id)}" style="--ground:${groundOf(v.pet)}">${coneSvg({ pet: v.pet, marks: st.marks(id), sponsor: '', open: off ? 1 : 0, turn: 0 })}<b>${esc(v.pet.name)}</b><span>${v.stage === 'died' ? 'Closed' : off ? (n > 1 ? `${n} people wrote` : 'You wrote') : `Off in ${plural(offDay(v) - v.day, 'day')}`}</span></a></li>`; }).join('')}${u ? `<li><a class="empty" href="#/bill/${esc(u.id)}">${portrait(u.pet, 'portrait', true)}<b>${esc(u.pet.name)}</b><span>Room for you</span></a></li>` : ''}</ul></section>`;
}
const names = (ids) => { const n = ids.map((id) => st.bill(id)?.pet.name).filter(Boolean); return n.length < 2 ? n.join('') : `${n.slice(0, -1).join(', ')} and ${n.at(-1)}`; };
function home() {
  const all = st.bills(), open = all.filter(stillOpen), cones = worn(all);
  const mine = st.myCones().map((id) => all.find((v) => v.id === id)).find((v) => v && wears(v)); // your own cone is where you left it
  const first = (flow && all.find((v) => v.id === flow.id && hasCone(v) && v.stage !== 'died')) || mine || cones[0] || open[0] || all.find((v) => v.stage !== 'died') || all[0], rest = all.filter((v) => v !== first), left = rest.filter((v) => open.includes(v)), wait = rest.filter((v) => v.review), done = rest.filter((v) => !open.includes(v) && !v.review), since = st.sincePlan(true), tell = st.news().filter((x) => x.id !== first.id), gone = Object.keys(st.state().next).map((id) => ({ from: st.bill(id), x: movedOn(id) })).filter((g) => g.from && g.x && !st.roomOf(g.x.animal));
  return `${st.storageBlocked() ? '<p class="tell">This browser does not keep anything, so what you write is gone after a reload. Copy your cone link before you leave.</p>' : ''}${since?.yes.length ? `<p class="tell"><a href="#/plan">Your monthly plan: since you were here the pool said yes to ${esc(names(since.yes))}.</a></p>` : ''}${gone.map(({ from, x }) => `<p class="tell"><a href="${joinLink(x)}">Friends from ${esc(from.pet.name)}'s cone are on ${esc(x.u.pet.name)}'s cone now. Join them.</a></p>`).join('')}${st.waitingFor().filter((id) => id !== first.id).map((id) => `<p class="tell"><a href="#/bill/${esc(id)}">A friend wrote on ${esc(st.bill(id).pet.name)}'s cone. Watch it.</a></p>`).join('')}${tell.map((x) => { const v = st.bill(x.id); return `<p class="tell"><a href="#/bill/${esc(x.id)}">${x.what === 'off' ? `${esc(v.pet.name)}'s cone came off. See what everyone wrote.` : x.what === 'on' ? `${esc(v.pet.name)}'s cone is on.${st.state().helped.includes(x.id) ? ` Your gift helped ${word(v).her} clinic start.` : ''}${st.others(x.id).length || st.myMark(x.id) ? '' : ' Nobody has written on it yet.'}` : `${esc(v.rescuer)} wrote something new on ${esc(v.pet.name)}'s cone.`}</a></p>`; }).join('')}
    ${hasCone(first) ? `<div class="meet">${coneBlock(first)}<div class="under" id="under">${underHtml(first)}</div>${billSheet(first, { heading: 'h2', link: true })}</div>` : `<div class="hero"><div class="hero-text"><h1>Pay one line of ${esc(first.pet.name)}'s vet bill</h1><p class="lead">Tap a line and pay any part of it. The money goes to the clinic.</p></div>${billSheet(first, { heading: 'h2', link: true })}</div>`}
    <p class="what">Cukup is Malay for "enough". It is a shared pool for PetFinder.my rescuers. It promises the clinic the money on the first day, and gifts fill the bill later. <a href="#/pool">See how it keeps its promises</a></p>${shelf(first.id)}
    ${wait.length ? `<section class="pile"><h2>Waiting for a check</h2><p class="pile-note">These open for gifts when the clinic, or a person, has confirmed them.</p><ul class="pile-list">${wait.map(slip).join('')}</ul></section>` : ''}<section class="pile"><h2>${left.length ? `${plural(left.length, 'more bill')} open` : 'No other bill is open'}</h2>${left.length ? `<p class="pile-note">An animal in a cone has been treated already. One without is waiting for its yes, or needs no cone.</p><ul class="pile-list">${left.map(slip).join('')}</ul>` : ''}</section>
    ${done.length ? `<section class="pile"><h2>Closed</h2><ul class="pile-list">${done.map(slip).join('')}</ul></section>` : ''}`;
}

// ----- the clinic's days -----
const jumpButton = (v) => { const e = (v.settled && !v.late) || v.full || v.review || v.stage === 'died' ? null : st.nextEvent(v.id); return e ? `<p><button type="button" class="btn plain" data-act="jump" data-id="${esc(v.id)}">Jump to day ${e.day}${onlyMe(v)} (demo)</button></p>` : ''; };
function daysBlock(v) {
  const list = st.diary(v.id), nx = st.nextEvent(v.id), n = esc(v.pet.name), r = esc(v.rescuer), w = word(v);
  const says = { on: ['The cone went on', 'The cone goes on'], word: [`${r} wrote on it`, `A word from ${r}`], off: ['The cone came off', 'The vet takes the cone off'], due: [v.full ? 'The bill was paid' : 'The bill was due', 'The bill is due. The pool pays what is missing.'] };
  return `<section class="block"><h2>${n}'s days</h2><ol class="days">${list.map((e) => { const past = e.day <= v.day; return `<li class="${past ? 'past' : ''}"><b>${e.day === v.day ? 'Today' : `Day ${e.day}`}</b><span>${past && e.t ? `${r} wrote "${esc(e.t)}"` : says[e.what][past ? 0 : 1]}</span></li>`; }).join('')}</ol>
    ${nx ? `<button type="button" class="btn plain" data-act="jump" data-id="${esc(v.id)}">Jump to day ${nx.day}${onlyMe(v)} (demo)</button><p class="small muted">Every animal in the demo moves on with ${w.obj}, and so does the pool. Once you have written or paid, real days count as well.</p>` : ''}
    <p class="small"><a href="#/care/${esc(v.id)}">I look after ${n} (demo)</a></p></section>`;
}
function homeBlock(v) {
  const w = word(v), n = esc(v.pet.name), p = v.care.longWait, real = !/SYNTH/.test(models().source);
  return `<section class="block"><h2>Now ${w.she} needs a home</h2><p>About ${Math.max(1, Math.round(p * 10))} in 10 ${v.pet.species === 'cat' ? 'cats' : 'dogs'} like ${n} wait more than 100 days for one${real ? ', going by 14,993 real PetFinder.my profiles' : ''}. Somebody you know may be looking.</p>${waitBars(v.care)}
    <div class="row"><button type="button" class="btn" data-act="pass" data-id="${esc(v.id)}">Show ${n} to someone</button><button type="button" class="btn plain" data-act="ask" data-id="${esc(v.id)}">Ask ${esc(v.rescuer)} about ${w.obj}</button></div><button type="button" class="link" data-act="save" data-id="${esc(v.id)}">Save the picture</button></section>${togetherBlock(v)}`;
}
let cut = null; // a link that lost its end on the way
function detail(id) {
  const v = st.bill(id), torn = cut === id ? `<p class="tell">Part of this link is missing, so your friend's writing may not be here. Ask them to send it again.</p>` : '';
  if (!v && torn) return '<div class="intro"><h1>Part of this link is missing</h1><p>Ask your friend to send it again. Until then you can <a href="#/">see the open bills</a>.</p></div>';
  return torn + detailOf(id, v);
}
// What the clinic keeps when the bill never fills, in words. The same rule as keeps() in store.js.
const keepsText = (v) => { const did = v.lines.filter((l) => st.DONE_FIRST.includes(l.item)).map((l) => (l.item === 'X-ray' ? l.item : l.item.toLowerCase())), keep = st.keeps(v), x = rm(keep); if (v.urgent && keep > v.lines.reduce((a, l) => a + (st.DONE_FIRST.includes(l.item) ? l.rm : 0), 0)) return `${esc(v.clinic)} keeps the first ${x}, because ${esc(v.pet.name)} could not wait`; return did.length ? `${esc(v.clinic)} keeps ${x} for the work it has done (${esc(did.join(' and ').replace(/ and (?=.* and )/g, ', '))})` : `${esc(v.clinic)} keeps ${x}`; };
function settledBlock(v) {
  const n = esc(v.pet.name), who = esc(v.clinic), x = v.settled, first = x.part ? `The pool had promised the first ${rm(st.FIRST())}, so ${who} ${x.pool ? `gets ${rm(x.pool)} from it, next to the gifts` : 'has that from the gifts'}. ` : '',
    late = x.short ? ` It was ${rm(x.short)} short that day, so ${who} gets that part ${plural(x.late, 'day')} late, from the next monthly money. This is rare, and it is why the pool keeps a margin.` : '';
  if (v.full) return `<section class="block"><h2>The due date came</h2><p>${x.missing ? `${rm(x.missing)} was missing that day. People gave it in the days after.` : x.pool ? `The pool paid the last ${rm(x.pool)}.` : 'Strangers paid the rest.'}${late || ` ${who} was paid in full.`}</p></section>`;
  if (x.closed) return `<section class="block"><h2>This bill never filled</h2><p>${who} was paid ${rm(x.closed.keep)} for the work it had done. ${x.closed.returned ? `The other ${rm(x.closed.returned)} that people gave joined the pool for the next animal.` : ''}</p><p>${esc(v.rescuer)} still has to find the rest. In our tests about 4 bills in 10 end like this, against 6 in 10 without the pool.</p></section>`;
  return `<section class="block"><h2>The due date came</h2><p>${first}${rm(x.missing)} is missing.${late}</p><p>The pool never promised ${x.part ? 'the rest' : 'this bill'}, and paying it now would risk a promise it has made.</p><p>So the bill stays open until day ${v.ends}. If it is not full by then, ${keepsText(v)}${v.raised > st.keeps(v) ? ', and the rest joins the pool for the next animal' : ''}.</p></section>`;
}
function detailOf(id, v) {
  if (!v) return `<div class="intro"><h1>That bill is not here</h1><p>It may have been removed when the demo was started over. <a href="#/">See the open bills</a>.</p></div>`;
  let extra = '';
  if (v.settled && v.stage !== 'died') extra = settledBlock(v);
  else if (v.review) extra = `<section class="block"><h2>${v.checker === 'clinic' ? 'Waiting for the clinic' : 'A person is checking this bill'}</h2><p>${esc(v.review)}</p>${v.why && !v.theirs ? `<p class="small muted">Only you see the reason: ${esc(v.why)}</p>` : ''}<p>Until then nobody can give to it and the pool promises nothing.</p>${/^data:image\/jpeg;base64,/.test(v.paper || '') ? `<img class="paper" src="${esc(v.paper)}" alt="Photo of invoice ${esc(v.invoice)}">` : ''}
      <p><b>Can ${esc(v.pet.name)} wait two weeks?</b> The clinic answers that when it confirms the bill. Animals that cannot wait go first. If the pool cannot promise their whole bill, it tries to promise the first ${rm(st.FIRST())}.</p>
      <div class="row">${[['1', 'cannot'], ['', 'can']].map(([u, t]) => `<button type="button" class="btn plain" data-act="approve" data-urgent="${u}" data-id="${esc(v.id)}">${v.checker === 'clinic' ? 'Confirm' : 'Approve'}: ${word(v).she} ${t} wait (demo)</button>`).join('')}</div></section>`;
  else if (v.full && !hasCone(v) && !(flow?.id === v.id && flow.step === 'paid')) extra = `<section class="block"><h2>Cukup. That is enough.</h2><p>Every line is paid, so the pool is free to promise another animal's bill.</p><a class="btn" href="#/">See who is next</a></section>`;
  else if (!v.full && v.stage !== 'died') extra = forecastBlock(v);
  const money = `<section class="block"><h2>Where the money goes</h2><p><b>${SAFE}</b></p><p>Every gift goes into one separate account that can only pay clinics, never through a personal account. ${esc(v.clinic)} is paid from it against invoice ${esc(v.invoice)}. The clinic confirms each invoice, and its number can be used once. In a live version this page also shows ${esc(v.pet.name)}'s own photos and the clinic's receipt.</p></section>`;
  if (v.stage === 'died' && !hasCone(v)) { const [h, lead] = heading(v); return `<div class="intro"><h1>${h}</h1><p>${lead}</p></div><div class="detail"><div>${billSheet(v, { heading: 'h2' })}</div></div>`; }
  if (!hasCone(v)) return `<div class="detail" data-id="${esc(v.id)}"><div>${billSheet(v)}<p class="room" id="room" role="status">${roomLine(v)}</p><div class="under" id="under">${stripHtml(v) || (v.full || v.settled || v.review ? '' : `<section class="strip">${passRow(v)}</section>`)}</div></div><div class="side">${extra}${v.cone && !v.full && !v.settled ? `<section class="block"><h2>No cone yet</h2><p>${esc(v.pet.name)} starts treatment when the pool can promise the bill, or when it is paid.</p></section>` : ''}${money}${jumpButton(v)}${v.review || v.settled ? '' : `<p class="small"><a href="#/care/${esc(v.id)}">I look after ${esc(v.pet.name)} (demo)</a></p>`}</div></div>`;
  if (v.stage === 'died') return `<div class="meet">${coneBlock(v)}${billSheet(v, { heading: 'h2' })}</div>${st.others(v.id).length ? `<p class="small"><a href="#/care/${esc(v.id)}">I looked after ${esc(v.pet.name)} (demo)</a></p>` : ''}`; // no sponsor, no sharing, no asking
  return `<div class="meet">${coneBlock(v)}<div class="under" id="under">${underHtml(v)}</div>${billSheet(v, { heading: 'h2' })}</div><div class="cols">${v.stage === 'off' && v.gap > 0 && !v.settled ? `<section class="block"><h2>${rm(v.gap)} is still open</h2><p>${v.promised ? `The pool pays what is missing in ${plural(v.days_left, 'day')}.` : ''}</p></section>` : extra}${daysBlock(v)}${money}</div>`;
}

function wroteList(id, verb) {
  const list = st.others(id);
  return list.length ? `<ul class="wrote">${list.map((m) => `<li>${thumb(m)}<button type="button" class="btn plain" data-act="hide" data-id="${esc(id)}" data-mark="${esc(m.id)}">${verb}</button>${verb === 'Remove' && m.from && list.find((x) => x.from === m.from) === m && list.filter((x) => x.from === m.from).length > 1 ? `<button type="button" class="link" data-act="hideall" data-id="${esc(id)}" data-from="${esc(m.from)}">Remove all ${list.filter((x) => x.from === m.from).length} from this phone</button>` : ''}</li>`).join('')}</ul>` : '<p>Nobody else has written here yet.</p>';
}
// ----- the rescuer's side: under a minute, two or three times per animal -----
function careScreen(id) {
  const v = st.bill(id); if (v?.stage === 'died' && st.others(id).length) return `<div class="intro"><h1>What people wrote for ${esc(v.pet.name)}</h1><p>Take away anything that does not belong here. It goes for everyone.</p></div><section class="block" id="wrote" style="max-width:34rem">${wroteList(id, 'Remove')}</section><p><a href="#/bill/${esc(id)}">Back to ${esc(v.pet.name)}</a></p>`;
  if (!v || v.review || v.stage === 'died') return `<div class="intro"><h1>Nothing to report here</h1><p><a href="#/bill/${esc(id)}">Back to the bill</a></p></div>`;
  const n = esc(v.pet.name), w = word(v), wrong = `<details><summary>Something went wrong</summary><p>If ${n} died, the page goes quiet: no sharing, no sponsor, no more asking for money. If the clinic has done the work, it is still paid.</p><button type="button" class="btn plain" data-act="sure" data-id="${esc(id)}">${n} died</button></details>`;
  if (!hasCone(v)) return `<div class="intro"><h1>How is ${n}?</h1><p>${v.cone ? `The cone is not on yet, so there is` : 'There is'} only one thing to report here.</p></div><div class="care">${wrong}</div>`;
  return `<div class="intro"><h1>How is ${n}?</h1><p>${!st.roomOf(id) ? 'One tap is enough. People who wrote on the cone see it when they come back.' : st.speaksFor(id) ? 'One tap is enough. Everyone with the link sees it on their own screen.' : `This cone was passed to you, so in this demo your taps change only your own screen. In a live version only ${esc(v.rescuer)} can open this page.`}</p></div>
    <div class="care"><button type="button" class="btn" data-act="care" data-what="on" data-id="${esc(id)}"${v.stage === 'soon' ? '' : ' disabled'}>${v.stage === 'soon' ? 'The cone is on' : 'The cone is on. You told us.'}</button>
      ${st.wordsLeft(id) > 0 ? `<form id="careword" class="form" data-id="${esc(id)}"><label class="field"><span>Write a word on the cone</span><span class="hint">${st.wordsLeft(id) === st.MOST_WORDS ? `Up to ${st.MOST_WORDS} words, on any day you like.` : `Your last word stays. There is room for ${plural(st.wordsLeft(id), 'more', 'more')}.`}</span><input name="w" maxlength="14" autocomplete="off" placeholder="ate a shoe"></label><p class="err" id="word-err" role="alert"></p><button class="btn plain">Write it</button></form>` : `<p>You have written ${st.MOST_WORDS} words. The rest of the cone is for the people who visit.</p>`}
      <button type="button" class="btn" data-act="care" data-what="off" data-id="${esc(id)}"${v.stage === 'off' ? ' disabled' : ''}>${v.stage === 'off' ? 'The cone is off. You told us.' : 'The cone is off'}</button>
      ${wrong}</div><section class="block" id="wrote" style="margin-top:2.4rem;max-width:34rem"><h2>What people wrote</h2>${wroteList(id, 'Remove')}</section>`;
}

// What a monthly giver finds when they come back.
function planStory() {
  const x = st.sincePlan(), next = st.poolHealth().waiting[0]; if (!x.days) return `<section class="block" style="margin-top:2rem"><p>${next ? `${esc(next.pet.name)} is first in the queue now.` : 'Every open bill is promised.'} Come back tomorrow and this page tells you what the pool did.</p></section>`;
  return `<section class="block" style="margin-top:2rem"><h2>${plural(x.days, 'day')} since you started</h2><p>${x.yes.length ? `The pool said yes to ${esc(names(x.yes))}.` : 'The pool has not said yes to a new clinic yet.'} ${x.paid ? `It paid the last part of ${plural(x.paid, 'bill')}, ${rm(x.rm)} in all.` : ''} ${next ? `${esc(next.pet.name)} is first in the queue.` : ''}</p></section>`;
}
let planPick = 20, planOnce = false, gaveOnce = null;
const planButton = () => (planOnce ? `Give RM${planPick} once (demo)` : `Start giving RM${planPick} a month (demo)`), planFee = () => (planOnce ? 'By DuitNow QR. The bank keeps 1%.' : `By bank direct debit. The bank keeps ${rm(st.PLAN_FEE)} each time. You can stop on this page with one tap.`);
function planScreen() {
  const s = st.state();
  if (s.plan) {
    const added = (s.plan.added || []).map((id) => st.bill(id)).filter(Boolean);
    return `<div class="intro"><h1>You give ${rm(s.plan.rm)} a month</h1><p>${added.length ? `It let the pool promise ${esc(added.map((v) => v.pet.name).join(' and '))} straight away.` : 'It is in the pool now. When enough comes in, the next bill in the queue is promised.'}</p></div>
      ${added.length ? `<ul class="pile-list">${added.map(slip).join('')}</ul>` : ''}${planStory()}<p style="margin-top:2rem"><button type="button" class="btn plain" data-act="stop">Stop my plan</button></p>`;
  }
  return `<div class="intro"><h1>Be the reason a clinic says yes today</h1><p>${gaveOnce ? `Your ${rm(gaveOnce.rm)} is in the pool. ${gaveOnce.added.length ? `It let the pool promise ${esc(gaveOnce.added.map((id) => st.bill(id).pet.name).join(' and '))} straight away.` : 'It brings the next promise closer.'}` : 'Money in the pool is not spent on one animal. It stands behind promises: the clinic starts now, strangers pay part of the bill, and the pool pays what is left.'}</p></div>
    <div class="cols"><form id="plan" class="form"><fieldset><legend>How often</legend><div class="picks"><label class="pick"><input type="radio" name="often" value="month"${planOnce ? '' : ' checked'}><span>Each month</span></label><label class="pick"><input type="radio" name="often" value="once"${planOnce ? ' checked' : ''}><span>Once</span></label></div></fieldset><fieldset><legend>I give</legend><div class="picks">${[10, 20, 30, 50].map((x) => `<label class="pick"><input type="radio" name="rm" value="${x}"${x === planPick ? ' checked' : ''}><span>RM${x}</span></label>`).join('')}</div></fieldset>
      <button class="btn">${planButton()}</button><p class="small muted"><span id="plan-fee">${planFee()}</span> In this demo nothing is charged.</p></form>
    <section class="block" id="whatif" aria-live="polite">${whatIf(planPick)}</section></div>`;
}
function whatIf(x) {
  const got = st.whatIfPlan(x, planOnce), w = st.poolHealth().waiting;
  if (got.length) return `<h2>With RM${x}${planOnce ? '' : ' a month'}, today the pool could promise</h2><ul class="key">${got.map((v) => `<li style="grid-template-columns:3.4rem minmax(0,1fr) auto">${portrait(v.pet, 'mini')}<span><b>${esc(v.pet.name)}</b><br><span class="small muted">${esc(v.clinic)}</span></span><b>${rm(v.gap)}</b></li>`).join('')}</ul>`;
  if (!w.length) return '<h2>Every open bill is promised</h2><p>Your money would stand behind the next one that is posted.</p>';
  return `<h2>RM${x} alone does not reach ${esc(w[0].pet.name)} today</h2><p>${esc(w[0].pet.name)} is first in the queue. About ${rm(st.needs(w[0].id))} more in the pool, and ${word(w[0]).her} clinic has its yes. Your money moves it closer.</p>`;
}

let metrics = null;
function ladder(h) {
  const small = innerWidth < 640, W = small ? 360 : 620, HT = small ? 240 : 230, L = small ? 42 : 52, B = 30, T = 14, R = 12, // drawn narrower on a phone so the labels stay readable
    top = Math.max(...h.fund, ...h.need) * 1.08 || 1;
  const x = (d) => L + (d / 30) * (W - L - R), y = (v) => T + (1 - v / top) * (HT - T - B);
  const step = (a) => a.map((v, d) => (d ? `H${x(d).toFixed(1)}V${y(v).toFixed(1)}` : `M${x(0).toFixed(1)} ${y(v).toFixed(1)}`)).join('');
  const nice = [200, 250, 500, 1000, 2000, 5000].find((n) => top / n <= 5) || 10000, ticks = [];
  for (let t = 0; t <= top; t += nice) ticks.push(t);
  return `<svg class="chart" viewBox="0 0 ${W} ${HT}" role="img" aria-label="Money the pool will have against money it must keep ready, for the next 30 days. It has ${rmr(h.fund[30])} against ${rmr(h.need[30])} on day 30.">
    ${ticks.map((t) => `<path d="M${L} ${y(t)}H${W - R}" stroke="#E7D3DA"/><text x="${L - 8}" y="${y(t) + 4}" text-anchor="end">${t}</text>`).join('')}
    ${[0, 10, 20, 30].map((d) => `<text x="${x(d)}" y="${HT - 8}" text-anchor="${d === 30 ? 'end' : small && !d ? 'start' : 'middle'}">${d ? `day ${d}` : 'today'}</text>`).join('')}
    <g class="plot"><path d="${step(h.need)}V${y(0)}H${x(0)}Z" fill="#F7DC6F"/><path d="${step(h.need)}" fill="none" stroke="#3A0C1E" stroke-width="1.5"/>
    <path d="${step(h.fund)}" fill="none" stroke="#12583F" stroke-width="3"/></g></svg>`;
}
function poolScreen() {
  const h = st.poolHealth(), s = st.state();
  const names = (a) => a.map((v) => `<a href="#/bill/${esc(v.id)}">${esc(v.pet.name)}</a>`).join(', ');
  const m = metrics, by = (rows, key, name) => rows.find((x) => x[key].startsWith(name)), YES = 'clinic has a yes in 2 days', SAVED = 'saved per 100 bills';
  const full = m && by(m.pool_pilot, 'rule', 'Full reserve'), wait0 = m && by(m.pool_pilot, 'rule', 'Finish at the deadline'), ours = m && by(m.pool_pilot, 'rule', 'Cukup'), late = m && m.pool_pilot_broken;
  const c = st.compare(), sameYes = c.with.length === c.without.length && c.with.every((x) => c.without.includes(x)), rank = (id) => (c.without.includes(id) ? 0 : c.with.includes(id) ? 1 : 2), row = [...c.all].sort((a, b) => rank(a) - rank(b)), next = st.cheapestYes();
  const faces = (yes) => `<ul class="faces">${row.map((id, i) => { const v = st.bill(id), on = yes.includes(id); return `<li class="${on ? '' : 'no'}" style="--i:${i}">${portrait(v.pet, 'portrait')}<span>${esc(v.pet.name)}</span><span class="sr">${on ? 'can start' : 'has to wait'}</span></li>`; }).join('')}</ul>`;
  return `<div class="intro"><h1>How the pool keeps its promises</h1><p>It says yes to a clinic before the gifts arrive, because strangers usually pay part of each bill. The forecast says how much.</p></div>
    ${row.length ? `<section class="versus"><div><h2>${plural(c.with.length, 'clinic')} can start today with the forecast</h2>${faces(c.with)}</div>${sameYes ? '' : `<div><h2>${plural(c.without.length, 'clinic')} could if every ringgit had to be there first</h2>${faces(c.without)}</div>`}${c.with.length > c.without.length ? '' : `<p>Today ${sameYes ? 'every ringgit is already there, so the forecast is not needed' : 'both ways start the same number of clinics'}.${full ? ` Over 200 test markets, ${pc(ours[YES])} of clinics had their yes within two days with the forecast, and ${pc(full[YES])} without it.` : ''}</p>`}
      ${next ? `<p>The smallest gift that starts one more: <a href="#/bill/${esc(next.from)}">${rm(next.rm)} for ${esc(st.bill(next.from).pet.name)}</a>, and ${esc(st.bill(next.id).pet.name)}'s clinic has its yes.</p>${m && !st.today() ? `<p class="small muted">We picked this morning to show it. In our tests a gift of RM20 or less can start another clinic on about 1 morning in ${Math.round(1 / m.gift_often.RM20_or_less.mornings_with_such_a_gift)}.</p>` : ''}` : ''}</section>` : ''}
    <div class="cols"><section class="block"><h2>In hand</h2><p class="big-n">${rm(h.cash)}</p><p>About ${rmr(h.inflow)} more comes in each day from monthly plans.${s.pool.owes ? ` ${rm(s.pool.owes)} of it goes to a clinic that was paid late.` : ''}</p></section>
      <section class="block"><h2>Promised</h2><p class="big-n">${rm(h.promisedRm)}</p><p>${h.expected < h.promisedRm / 2 ? 'Strangers are likely to pay most of it.' : 'Strangers are likely to pay part of it.'} The pool expects to pay about ${rmr(h.expected)}. ${h.worst > 0 ? `If every stranger stopped giving today, it would be ${rmr(h.worst)} short.` : 'If every stranger stopped giving today, it could still pay all of it.'}</p></section></div>
    <div class="cols"><section class="block"><h2>Can it keep every promise?</h2><ul class="key"><li><i style="background:var(--pine)"></i><span>Money it will have (RM)</span></li><li><i class="k-pool"></i><span>Money it must keep ready, with a safety margin</span></li></ul>
      <div class="scroll">${ladder(h)}</div><p class="small">A new bill is promised only if the yellow stays under the green line on every day. Today that means a new bill of up to about ${rm(st.ceiling())}. With RM5,000 more in the pool it would be ${rm(st.ceiling(5000))}.</p></section>
    <section class="block"><h2>The queue</h2><p>${h.promised.length ? `Promised: ${names(h.promised)}.` : 'Nothing is promised right now.'}</p>${h.parts.length ? `<p>First ${rm(st.FIRST())} promised, because they cannot wait: ${names(h.parts)}.</p>` : ''}<p>${h.waiting.length ? `Waiting for the whole bill, in order: ${names(h.waiting)}.` : 'Nobody is waiting.'}</p>
      <p class="small muted">Animals their clinic says cannot wait come first. After that, the bills strangers are least likely to finish, for each ringgit the pool must hold. Animals likely to wait longest for a home count one and a half times. A bill too large for the pool today lets a smaller one go ahead. If its animal cannot wait, the pool promises its first ${rm(st.FIRST())} at once.</p>
      <h2 style="margin-top:2rem">Money in and out</h2><ul class="ledger">${s.ledger.slice(0, 12).map((l) => `<li><span>${esc(l.t)}</span><b>${l.rm < 0 ? '−' : l.dir === 'in' ? '+' : ''}${rm(Math.abs(l.rm))}</b></li>`).join('')}</ul></section></div>
    <section class="block" style="margin-top:3rem;max-width:46rem"><h2>How good are the forecasts?</h2>
      <p>${/SYNTH/.test(models().source) ? 'All models here were trained on invented data, so these scores show that the method works, not what real donors will do.' : 'The waiting-time model was trained on 14,993 real PetFinder.my profiles. The others learned from bills, gifts and drawings we simulated, because no public log of those exists.'}</p>
      ${m ? `<div class="scroll"><table><tr><th>Question</th><th>Simple rule</th><th>Our model</th></tr>
        <tr><td>Will strangers bring this much? Average squared error, lower is better</td><td>${by(m.crowd, 'model', 'Current pace').Brier.toFixed(3)} (current pace)<br>${by(m.crowd, 'model', 'Logistic').Brier.toFixed(3)} (logistic regression)</td><td>${by(m.crowd, 'model', 'Gradient').Brier.toFixed(3)}</td></tr>
        <tr><td>Will this animal wait over 100 days? 0.5 is a coin toss, 1 is perfect</td><td>${by(m.care, 'model', 'Logistic')['AUC wait>100 days'].toFixed(2)} (logistic regression)</td><td>${by(m.care, 'model', 'Gradient boosting (used)')['AUC wait>100 days'].toFixed(2)}</td></tr></table></div>
        <h2 class="gap">How much sooner do clinics hear yes?</h2><p>Clinics with a yes within two days, with the same gifts and the same pool.</p>
        <ul class="bars" id="sooner">${[['The pool waits until the due date', wait0[YES], ''], ['It promises, but holds every ringgit', full[YES], ''], ['It promises with our forecast', ours[YES], 'ours']].map(([t, v, c]) => `<li class="${c}"><span>${t}</span><i style="width:${(v * 100 / .5).toFixed(1)}%"></i><b>${pc(v)}</b></li>`).join('')}</ul>
        <p>The pool saves about as many bills either way: ${ours[SAVED].toFixed(1)} in every 100 with the forecast, ${full[SAVED].toFixed(1)} without. What changes is how soon the clinic knows. The price of speed is risk. In ${late.markets.toLocaleString('en')} simulated pools, ${Math.round(late['pools_%'] * late.markets / 100)} ever paid a promise late, by ${rmr(late.RM_short_each)} on average. Those clinics are paid from the next money in.</p>
        <p class="small muted">From 200 simulated markets of 80 bills each.</p>` : ''}</section>`;
}

// ---------- post a bill ----------
const KINDS = { surgery: 'Surgery', illness: 'Illness', sterilisation: 'Spay or neuter', checkup: 'Check-up and jabs' };
const NEW_FOLLOWERS = 40; // a live version reads this from the account. Typed in, it could be used to win a promise
const newDraft = () => ({ name: '', species: 'dog', age: '6', unit: 'm', gender: '1', coat: 'brown', breed: 'mixed', fur: '1', health: '1', photos: '3', story: '', rescuer: '', clinic: '', other: '', invoice: '', kind: null, due: '14',
  lines: [{ item: 'Consultation', rm: '' }, { item: 'Spay or neuter', rm: '' }], cone: null, word: '', photo: '', paper: '' });
const DRAFT = 'cukup-draft', keepDraft = () => { try { sessionStorage.setItem(DRAFT, JSON.stringify({ ...draft, photo: '', paper: '' })); } catch { /* then a reload empties the form */ } }, dropDraft = () => { draft = newDraft(); tried = false; shot = null; try { sessionStorage.removeItem(DRAFT); } catch { /* nothing was kept */ } };
const lastDraft = () => { try { const d = JSON.parse(sessionStorage.getItem(DRAFT)); return d && Array.isArray(d.lines) ? { ...newDraft(), ...d } : newDraft(); } catch { return newDraft(); } }; // a phone may reload the page while you look for the invoice
const kindRead = () => kindOf(draft.lines.map((l) => l.item)), kindNow = () => draft.kind || kindRead(), oddKind = () => kindNow() !== kindRead();
let draft = lastDraft(), tried = false, shot = null; // shot: the photo being placed, with the nose at x, y
const coneDays = () => Number(draft.cone ?? (['surgery', 'sterilisation'].includes(kindNow()) ? 10 : 0)); // until you choose, an operation means a cone
const num = (x) => { const s = String(x).replace(/\s|rm/gi, ''), t = s.replace(/,/g, ''); return t === '' || /\.\d*,|,\d{1,2}$/.test(s) ? NaN : Number(t); }; // 'RM 1,200.50' is a number too. '1.200,50' could mean two things, so the form asks again
function draftBill() {
  const d = draft;
  return { kind: kindNow(), clinic: d.clinic === 'other' ? d.other.trim() : d.clinic, invoice: d.invoice.trim(), rescuer: d.rescuer.trim(), followers: NEW_FOLLOWERS, due: Math.min(30, Math.max(1, Math.round(num(d.due) || 14))),
    story: d.story.trim(), lines: d.lines.filter((l) => l.item && num(l.rm) > 0).map((l) => [l.item === OTHER ? (l.what || '').trim() || OTHER : l.item, Math.round(num(l.rm) * 100) / 100]),
    cone: coneDays() ? { off: coneDays(), word: [...d.word.trim()].slice(0, 14).join(''), vet: `${coneDays()} days` } : null, ...(d.photo ? { photo: d.photo } : {}), ...(d.paper ? { paper: d.paper } : {}),
    pet: { name: d.name.trim(), species: d.species, age: Math.max(0, Math.round((num(d.age) || 0) * (d.unit === 'y' ? 12 : 1))), gender: Number(d.gender), mixed: d.breed !== 'pure', size: 2, fur: Number(d.fur), vaccinated: 3, dewormed: 3, sterilized: 3, health: Number(d.health),
      photos: Math.min(MOST_PHOTOS, Math.max(0, Math.round(num(d.photos) || 0))), listings: 1, fee: 0, coat: d.coat, injured: kindNow() === 'surgery' } };
}
function draftErrors() {
  const d = draft, e = {}, total = d.lines.reduce((a, l) => a + (num(l.rm) || 0), 0);
  if (!d.name.trim()) e.name = 'Give the animal a name.'; else if (refused(d.name)) e.name = refused(d.name);
  if (!(num(d.age) >= 0) || num(d.age) * (d.unit === 'y' ? 12 : 1) > 300) e.age = 'Enter an age up to 25 years.';
  if (countWords(d.story) < 5 && (d.story.match(/\p{L}/gu) || []).length < 12) e.story = 'Write a sentence or two about what happened.'; else if (contact(d.story)) e.story = NO_NUMBERS;
  if (coneDays() && refused(d.word)) e.word = refused(d.word);
  if (!d.rescuer.trim()) e.rescuer = 'Enter your name or your group.'; else if (refused(d.rescuer)) e.rescuer = refused(d.rescuer);
  const at = d.clinic === 'other' ? d.other.trim() : d.clinic;
  if (!d.clinic) e.clinic = 'Choose the clinic. The money goes straight to it.'; else if (!at) e.other = 'Enter the name of the clinic.'; else if (refused(at)) e.other = refused(at);
  if (!d.invoice.trim()) e.invoice = 'Enter the number printed on the invoice.';
  else { const t = st.invoiceTaken(at, d.invoice); if (t) e.invoice = `This invoice is already posted, for ${t.pet.name}. Each invoice can be used once.`; }
  if (!(num(d.due) >= 1 && num(d.due) <= 30)) e.due = 'Enter 1 to 30 days.';
  if (!(num(d.photos) >= 0 && num(d.photos) <= 30)) e.photos = 'Enter 0 to 30.';
  d.lines.forEach((l, i) => { if (!(num(l.rm) > 0)) e[`line${i}`] = /\d/.test(l.rm) && !Number.isFinite(num(l.rm)) ? 'Write the price like this: 1200.50' : 'Enter the price, or remove this line.'; else if (l.item === OTHER && (!(l.what || '').trim() || refused(l.what))) e[`line${i}`] = refused(l.what || '') || 'Say what this line is for.'; });
  if (!d.lines.length) e.lines = 'Add at least one line.';
  else if (total > 20000) e.lines = 'A bill can be up to RM20,000. Split a larger one with the clinic.';
  return e;
}
// The same item on several lines is added up first, so a high price cannot be hidden by splitting it. Nights in the ward are the exception.
const sumOf = (item) => draft.lines.reduce((a, l) => a + (l.item === item ? num(l.rm) || 0 : 0), 0), checkLine = (l) => priceCheck(l.item, /per night/.test(l.item) ? num(l.rm) : sumOf(l.item));
const flagged = () => draft.lines.filter((l, i, all) => num(l.rm) > 0 && (/per night/.test(l.item) || all.findIndex((x) => x.item === l.item) === i)).map((l) => ({ ...l, rm: /per night/.test(l.item) ? num(l.rm) : sumOf(l.item), c: checkLine(l) })).filter((l) => l.c.flag);
const KIND_WORDS = { surgery: 'surgery', illness: 'an illness', sterilisation: 'a spay or neuter', checkup: 'a check-up' };
// Why a person should look at this bill first.
const doubts = (flags) => [...flags.map((l) => `${l.item} at ${rm(l.rm)} is far above the ${rmr(l.c.usual)} in our test data.`), ...draft.lines.filter((l) => l.item === OTHER && num(l.rm) > 0).map((l) => `"${(l.what || '').trim() || OTHER}" is not on our list, so no price is known for it.`), ...(elsewhere(draft.story) ? ['The story names another place to pay or to talk.'] : []), ...(oddKind() ? [`The lines look like ${KIND_WORDS[kindRead()]}, and the bill says ${KIND_WORDS[kindNow()]}.`] : [])];
// Every posted bill waits for somebody: the clinic, or a person when the clinic is new or a price is far off.
function checkFor(b, flags) {
  const why = doubts(flags).join(' ');
  if (!CLINICS.includes(b.clinic)) return { checker: 'person', review: `${b.clinic || 'This clinic'} is not on the list yet. PetFinder.my finds its number, calls it, and asks it to sign the terms and confirm invoice ${b.invoice}.`, why };
  if (why) return { checker: 'person', review: `A person at PetFinder.my goes through it with ${b.clinic} before it opens.`, why }; // the page never says in public that a clinic is dear: our prices are test data
  return { checker: 'clinic', review: `${b.clinic} confirms invoice ${b.invoice} with one tap.` };
}
const opt = (v, label, cur) => `<option value="${esc(v)}"${String(v) === String(cur) ? ' selected' : ''}>${esc(label)}</option>`;
function field(k, label, input, hint) {
  return `<label class="field"><span>${label}</span>${hint ? `<span class="hint">${hint}</span>` : ''}${input}<span class="err" data-err="${k}"></span></label>`;
}
const text = (k, attrs = '') => `<input name="${k}" value="${esc(draft[k])}" ${attrs}>`;
function lineInputs() {
  return draft.lines.map((l, i) => `<div class="rowline"><select data-l="${i}" data-k="item" aria-label="Line ${i + 1}: what is it for">${[...priceItems(), OTHER].map((p) => opt(p, p, l.item)).join('')}</select>
    <input data-l="${i}" data-k="rm" inputmode="decimal" placeholder="RM" aria-label="Line ${i + 1}: price in ringgit" value="${esc(l.rm)}"><button type="button" class="x" data-act="dropline" data-i="${i}" aria-label="Remove line ${i + 1}">×</button>${l.item === OTHER ? `<input class="what" data-l="${i}" data-k="what" maxlength="40" autocomplete="off" placeholder="What the invoice says" aria-label="Line ${i + 1}: what the invoice says" value="${esc(l.what)}">` : ''}
    <span class="note" data-note="${i}"></span><span class="err note" data-err="line${i}"></span></div>`).join('');
}
function postScreen() {
  const d = draft;
  return `<div class="intro"><h1>Post a vet bill</h1><p>Copy it line by line from the clinic's invoice. You see at once what strangers are likely to give and whether the pool can promise the rest.</p></div>
  <div class="post" style="margin-top:2.2rem"><form id="post" class="form" novalidate>
    <h2>The animal</h2><div class="two">${field('name', 'Name', text('name', 'maxlength="24" autocomplete="off"'))}
      ${field('species', 'Dog or cat', `<select name="species">${opt('dog', 'Dog', d.species)}${opt('cat', 'Cat', d.species)}</select>`)}
      ${field('age', 'Age', text('age', 'inputmode="numeric"'))}${field('unit', 'Counted in', `<select name="unit">${opt('m', 'Months', d.unit)}${opt('y', 'Years', d.unit)}</select>`)}
      ${field('gender', 'Sex', `<select name="gender">${opt(1, 'Male', d.gender)}${opt(2, 'Female', d.gender)}</select>`)}${field('coat', 'Colour', `<select name="coat">${COAT_NAMES.map((c) => opt(c, c[0].toUpperCase() + c.slice(1), d.coat)).join('')}</select>`)}
      ${field('breed', 'Breed', `<select name="breed">${opt('mixed', 'Mixed', d.breed)}${opt('pure', 'Pure breed', d.breed)}</select>`)}${field('fur', 'Hair', `<select name="fur">${opt(1, 'Short', d.fur)}${opt(2, 'Medium', d.fur)}${opt(3, 'Long', d.fur)}</select>`)}
      ${field('health', 'Condition', `<select name="health">${opt(1, 'Healthy', d.health)}${opt(2, 'Hurt or unwell', d.health)}${opt(3, 'Serious', d.health)}</select>`)}${field('photos', 'Photos you have', text('photos', 'inputmode="numeric"'))}</div>
    ${field('story', 'What happened', `<textarea name="story" rows="4" maxlength="600">${esc(d.story)}</textarea>`)}
    <h2>The invoice</h2><div class="two">${field('clinic', 'Clinic', `<select name="clinic">${opt('', 'Choose one', d.clinic)}${CLINICS.map((c) => opt(c, c, d.clinic)).join('')}${opt('other', 'Not on this list', d.clinic)}</select>`)}${field('invoice', 'Invoice number', text('invoice', 'maxlength="30" autocomplete="off"'))}
      ${field('kind', 'What it is for', `<select name="kind">${Object.entries(KINDS).map(([k, v]) => opt(k, v, kindNow())).join('')}</select>`)}${field('due', 'Days until it is due', text('due', 'inputmode="numeric"'))}</div><p id="kind-note" class="note bad" role="status"></p><div id="other"${d.clinic === 'other' ? '' : ' hidden'}>${field('other', 'Name of the clinic', text('other', 'maxlength="60" autocomplete="off"'))}</div>
    <fieldset><legend>Lines on the invoice</legend><div id="lines">${lineInputs()}</div><p class="err" data-err="lines"></p><button type="button" class="link" data-act="addline" style="margin-top:.5rem">Add a line</button></fieldset>
    <div class="field"><label for="paper"><span>A photo of the invoice</span><span class="hint">Whoever checks the bill compares it with your lines.</span></label><input type="file" id="paper" accept="image/*"><span class="err" id="paper-err"></span></div>
    <h2>You</h2>${field('rescuer', 'Your name or group', text('rescuer', 'maxlength="40" autocomplete="off"'))}
    <h2>The cone</h2><div class="two">${field('cone', 'Will it wear one?', `<select name="cone">${[[0, 'No cone'], [5, 'For 5 days'], [7, 'For 7 days'], [10, 'For 10 days'], [14, 'For 14 days']].map(([k, t]) => opt(k, t, coneDays())).join('')}</select>`)}<div id="word"${coneDays() ? '' : ' hidden'}>${field('word', 'Your first word on it', text('word', 'maxlength="14" autocomplete="off" placeholder="still fierce"'))}</div></div>
    <div class="field"><label for="pic"><span>A photo of its face</span><span class="hint">If you add one, it wears the cone. It stays in this browser, and friends see the drawing.</span></label><input type="file" id="pic" accept="image/*"><span class="err" id="pic-err"></span>
      <div id="shot" hidden><canvas id="shot-c" aria-label="Your photo. Tap the nose to put it in the middle."></canvas><p>Tap the nose.</p><label>Closer<input type="range" id="shot-s" min="20" max="100" value="60"></label></div></div>
    <div id="look">${look()}</div>
    <p class="err" id="post-err" role="alert"></p><button class="btn">Post this bill</button></form>
    <p class="peek" id="peek" hidden></p><div class="side" id="preview">${preview()}</div></div>`;
}
// The animal as it will look on its page.
function look() {
  const b = draftBill(), p = { ...b.pet, name: b.pet.name || 'Your animal', photo: b.photo };
  const marks = b.cone ? [...(b.cone.word && !unkind(b.cone.word) ? [{ id: 'first', t: b.cone.word, a: Math.PI, z: writable(b.cone.word) ? 22 : Math.round(fitType(b.cone.word, 2)), ink: true }] : [])] : [];
  return `<div class="look" style="--ground:${groundOf(p)}">${b.cone ? coneSvg({ pet: p, marks, sponsor: SPONSOR.rim, turn: 0, label: `${p.name} wearing a cone` }) : portrait(p)}</div>`;
}
const unread = (l) => String(l.rm).trim() !== '' && !(num(l.rm) > 0);
function preview() {
  const b = draftBill(), total = b.lines.reduce((a, l) => a + l[1], 0);
  if (draft.lines.some(unread)) return '<section class="block"><h2>What to expect</h2><p>One price cannot be read. Write it as a number, like 120.50.</p></section>';
  if (!total) return '<section class="block"><h2>What to expect</h2><p>Add a price to a line and the forecast appears here.</p></section>';
  const f = st.previewBill(b), odd = doubts(flagged()), crowd = Math.round(f.crowd.expected);
  const verdict = odd.length ? ['A person will look at it first', `${esc(odd.join(' '))} You can still post it. It opens for gifts after the check.`]
    : draft.clinic === 'other' ? ['A person calls the clinic first', 'A clinic that is new here signs the terms before its first bill can take money.']
    : f.promise ? ['The pool can promise it today', 'The clinic confirms the invoice with one tap, and then it has its yes.'] : ['The pool cannot promise it yet', 'It joins the queue when the clinic confirms the invoice. Gifts and monthly plans move it up.'];
  return `<section class="block"><h2>${verdict[0]}</h2><p>${verdict[1]}</p><p class="big-n">${rm(total)}</p>
      <div class="split" role="img" aria-label="About ${rmr(crowd)} from strangers, about ${rmr(total - crowd)} missing"><i class="k-crowd" style="flex:${crowd} 1 0"></i><i class="${f.promise ? 'k-pool' : 'k-miss'}" style="flex:${Math.max(0, total - crowd)} 1 0"></i></div>
      <ul class="key"><li><i class="k-crowd"></i><span>Likely from strangers in ${plural(b.due, 'day')}</span><b>${rmr(crowd)}</b></li><li><i class="${f.promise ? 'k-pool' : 'k-miss'}"></i><span>${f.promise ? 'The pool expects to add' : 'Likely to be missing'}</span><b>${rmr(total - crowd)}</b></li></ul>
      <p>${pc(f.crowd.pFull)} chance that strangers pay all of it on their own.${f.crowd.capped ? ' This bill is larger than nearly all the model has seen, so it expects no more than the most it knows.' : ''}${f.crowd.brief ? ' It is due in under 10 days, sooner than any bill the model has seen, so it counts on less.' : ''}</p><p class="small muted">You are new here, so the forecast assumes few followers.</p></section>${careBlock(b.pet, f.care, '<p class="small muted">We did not ask about size, vaccination or neutering, so the forecast takes a medium size and "not sure" for the rest.</p>')}`;
}
function refreshDraft() {
  $('#look').innerHTML = look(); $('#word').hidden = !coneDays(); if (draft.cone === null) $('[name="cone"]').value = String(coneDays()); $('[name="kind"]').value = kindNow(); keepDraft();
  $('#kind-note').textContent = oddKind() ? `The lines look like ${KIND_WORDS[kindRead()]}. A person will check it.` : '';
  $('#preview').innerHTML = preview(); const k = [...document.querySelectorAll('#preview .key b')].map((x) => x.textContent); $('#peek').hidden = k.length < 2; $('#peek').textContent = `Strangers about ${k[0]}. ${$('#preview .k-pool') ? 'The pool adds' : 'Missing'} ${k[1]}.`; $('#other').hidden = draft.clinic !== 'other';
  draft.lines.forEach((l, i) => {
    const n = $(`[data-note="${i}"]`), c = checkLine(l); if (!n) return;
    n.textContent = unread(l) ? 'Write it as a number, like 120.50.' : c.flag ? `Our test data says about ${rmr(c.usual)}. A person will check this line.` : l.item === OTHER ? 'A person will check this line.' : ''; n.classList.toggle('bad', c.flag || unread(l));
  });
  if (tried) showErrors();
}
function showErrors() {
  const e = draftErrors(); let first = null;
  document.querySelectorAll('#post [data-err]').forEach((el) => {
    const k = el.dataset.err, msg = e[k] || '', m = k.match(/^line(\d+)$/); el.textContent = msg;
    const input = m ? $(`[data-l="${m[1]}"][data-k="rm"]`) : $(`#post [name="${k}"]`);
    if (input) { if (msg) { input.setAttribute('aria-invalid', 'true'); first ||= input; } else input.removeAttribute('aria-invalid'); }
  });
  const n = Object.keys(e).length; $('#post-err').textContent = n ? `${plural(n, 'thing')} to fix above.` : '';
  return { n, first };
}

// ----- photos: read, made small and kept in this browser -----
async function readPhoto(file, most) {
  const url = URL.createObjectURL(file), img = new Image(); img.src = url; try { await img.decode(); } finally { URL.revokeObjectURL(url); }
  const k = Math.min(1, most / Math.max(img.naturalWidth, img.naturalHeight)), cv = document.createElement('canvas'); cv.width = Math.max(1, Math.round(img.naturalWidth * k)); cv.height = Math.max(1, Math.round(img.naturalHeight * k)); cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height); return cv;
}
function placePhoto() { // the square around the nose becomes the face
  const { cv, x, y } = shot, side = Math.min(cv.width, cv.height) * (1.2 - Number($('#shot-s').value) / 100), out = document.createElement('canvas'); out.width = out.height = 260;
  const g = out.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, 260, 260); g.drawImage(cv, x - side / 2, y - side / 2, side, side, 0, 0, 260, 260); draft.photo = out.toDataURL('image/jpeg', .82);
  const c = $('#shot-c'), d = c.getContext('2d'); c.width = cv.width; c.height = cv.height; d.drawImage(cv, 0, 0); d.fillStyle = 'rgba(58,12,30,.5)'; d.beginPath(); d.rect(0, 0, c.width, c.height); d.moveTo(x + side / 2, y); d.arc(x, y, side / 2, 0, Math.PI * 2); d.fill('evenodd'); $('#look').innerHTML = look();
}
async function photoChosen(input) {
  const file = input.files[0], err = $(`#${input.id}-err`); err.textContent = ''; if (!file) return;
  try {
    if (input.id === 'paper') { draft.paper = (await readPhoto(file, 1000)).toDataURL('image/jpeg', .7); return; }
    const cv = await readPhoto(file, 720); shot = { cv, x: cv.width / 2, y: cv.height / 2 }; $('#shot').hidden = false; placePhoto();
  } catch { err.textContent = 'This picture did not open. Try a JPG or PNG.'; }
}
document.addEventListener('change', (e) => { if (e.target.matches('#pic, #paper')) photoChosen(e.target); });
document.addEventListener('pointerdown', (e) => { if (e.target.id !== 'shot-c' || !shot) return; const r = e.target.getBoundingClientRect(); shot.x = ((e.clientX - r.left) / r.width) * shot.cv.width; shot.y = ((e.clientY - r.top) / r.height) * shot.cv.height; placePhoto(); });

// ---------- pay sheet ----------
let payState = null;
function openPay(id, i) {
  const v = st.bill(id), l = v.lines[i]; if (!l) return;
  payState = { id: st.newPaymentId(), billId: id, line: i, from: i };
  const left = Math.max(Math.round((l.rm - l.paid) * 100) / 100, st.least(v)), yes = v.promised ? null : st.ownYes(id), own = yes && yes <= 200 ? yes : null, next = st.nextYes(id)?.rm;
  const some = [...new Set([...[10, 20, 50].filter((x) => x < left), ...(own && own !== left ? [own] : [])])].sort((a, b) => a - b), picks = [...some, left], start = own ?? (some.includes(next) ? next : some.includes(20) ? 20 : some[0] ?? left); // a small gift is chosen for you, never the whole line
  payState.left = left;
  sheet.innerHTML = `<form class="sheet" id="pay" novalidate><div class="sheet-top"><h2 id="sheet-title">${esc(l.item)} for ${esc(v.pet.name)}</h2><button type="button" class="x" data-act="close" aria-label="Close">×</button></div>
    <fieldset><legend>How much?</legend><div class="picks">${picks.map((x) => `<label class="pick"><input type="radio" name="amt" value="${x}"${x === start ? ' checked' : ''}><span>${x === own ? `${rm(x)}, for the yes` : x !== left ? rm(x) : `${l.paid ? 'The rest' : 'All of it'}, ${rm(x)}`}</span></label>`).join('')}<label class="pick"><input type="radio" name="amt" value="other"><span>Other</span></label></div></fieldset>
    <label class="field" id="own" hidden><span>Amount in ringgit</span><input name="own" inputmode="decimal" autocomplete="off"></label>
    <fieldset><legend>Pay with</legend><div class="picks">${Object.entries(st.FEES).map(([k, f], n) => `<label class="pick"><input type="radio" name="method" value="${k}"${n ? '' : ' checked'}><span>${f.label}</span></label>`).join('')}</div></fieldset>
    <fieldset><legend>Add a tip to keep PetFinder.my running?</legend><div class="picks">${[0, 1, 2, 5].map((x) => `<label class="pick"><input type="radio" name="tip" value="${x}"${x ? '' : ' checked'}><span>${x ? `RM${x}` : 'No tip'}</span></label>`).join('')}</div></fieldset>
    <div class="sum" id="sum"></div><p class="err" id="pay-err" role="alert"></p>${v.promised ? '' : `<p class="small">If this bill is not full ${v.late ? `by day ${v.ends}` : `on its due date, it stays open for ${st.GRACE} more days. After that`}, the clinic is paid for the work it has done${v.urgent ? `, at least the first ${rm(st.FIRST())}, because ${esc(v.pet.name)} cannot wait` : ''}. The rest goes to the pool for the next animal.</p>`}<button class="btn wide" id="pay-go"></button><p class="small muted">Simulated payment. No money moves.</p></form>`;
  paySum(); sheet.showModal(); $('input[name="amt"]:checked', sheet).focus();
}
function payValues() {
  const f = new FormData($('#pay')), a = f.get('amt');
  const amount = a === 'other' ? num(f.get('own')) : Number(a);
  return { amount, method: f.get('method'), tip: Number(f.get('tip')), other: a === 'other' };
}
function paySum() {
  const p = payValues(), ok = p.amount >= st.least(st.bill(payState.billId)), fee = ok ? Math.round(st.FEES[p.method].fee(p.amount + p.tip) * 100) / 100 : 0;
  $('#own').hidden = !p.other;
  $('#sum').innerHTML = `<div><span>To the clinic</span><b>${ok ? rm(p.amount) : 'RM0'}</b></div>${p.tip ? `<div><span>Tip</span><b>${rm(p.tip)}</b></div>` : ''}<div><span>Bank fee</span><b>${rm(fee)}</b></div><div class="big"><span>Total</span><span>${ok ? rm(p.amount + p.tip + fee) : 'RM0'}</span></div>`;
  $('#pay-go').textContent = ok ? `Pay ${rm(p.amount + p.tip + fee)}` : 'Pay';
}
function submitPay() {
  const p = payValues();
  if (!Number.isFinite(p.amount)) { $('#pay-err').textContent = 'Enter an amount in ringgit.'; $('[name="own"]', sheet)?.focus(); return; }
  const r = st.pay({ id: payState.id, billId: payState.billId, line: payState.line, rm: p.amount, tip: p.tip, method: p.method });
  if (!r.ok) { $('#pay-err').textContent = r.why; return; }
  sheet.close(); paid(r, p.amount);
  ($(`[data-act="pay"][data-line="${payState.line}"]`) || $('[data-act="pay"]') || main).focus({ preventScroll: true });
}
// Shows what a gift did: ink on the cone, the line filled, and whoever else can start.
function paid(r, amount) {
  const id = r.bill.id, m = st.myMark(id), yes = !r.was && r.bill.promised, rest = r.added.filter((x) => x !== id); share(id); const was = flow?.id === id && ['pencil', 'left'].includes(flow.step);
  if (r.bill.full || yes) freshStamp = id;
  const ink = !!m && (was || !flow); flow = { id, step: 'paid', rm: amount, added: rest, yes, last: r.bill.full, turnInk: ink };
  draw(false); const c = ink || yes ? $('#cone') : null, at = c?.getBoundingClientRect(); if (!c || at.top < 0 || at.bottom > innerHeight - 56) (c || (yes ? $('.bill') : $('#under')))?.scrollIntoView({ block: c ? 'end' : 'nearest', behavior: calm() ? 'auto' : 'smooth' }); // you see your pencil turn to ink
  const others = rest.map((x) => st.bill(x).pet.name);
  say(`${rm(amount)} paid. ${r.bill.full ? `${r.bill.pet.name}'s bill is paid in full.` : `${rm(r.bill.gap)} still to pay.`} ${yes ? `The pool has promised ${r.bill.pet.name}'s clinic the rest.` : ''} ${others.length ? `The pool can now also promise ${others.join(' and ')}.` : ''}`);
}
function submitStrip(form) {
  const amount = Number(new FormData(form).get('g')), r = st.pay({ id: strip.id, billId: strip.billId, line: strip.line, rm: amount });
  if (!r.ok) { $('#strip-err').textContent = r.why; return; }
  paid(r, amount); $('#under .btn')?.focus({ preventScroll: true });
}

// ---------- the cone ----------
const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
function mount() {
  cone?.destroy(); cone = null; const box = $('#cone'); if (!box) return;
  const id = box.closest('.stage').dataset.id, since = st.takeFresh(id); if (since.length && !(friend?.id === id && friend.fresh)) friend = { id, ids: since.slice(-3), fresh: true, back: true };
  const v = st.bill(id), mine = st.myMark(id), turning = flow?.id === id && flow.turnInk && mine;
  const list = st.marks(id).map((m) => (turning && m.id === mine.id ? { ...m, ink: false } : m)), write = mayWrite(v), answer = st.canAnswer(id), flat = v.stage === 'off', opening = flat && flow?.id === id && flow.step === 'off';
  const fresh = friend?.id === id && friend.fresh, theirs = fresh && list.find((m) => m.id === friend.ids[0]);
  cone = mountCone(box, { mood: v.stage === 'died' ? 'rest' : undefined, angle: theirs ? middleOf(theirs) : mine ? middleOf(mine) : null, pet: v.pet, marks: list, sponsor: v.stage === 'died' ? '' : SPONSOR.rim, open: flat && !opening, write, patience: answer || v.full ? 2600 : 1100, hint: write && !fresh && !news ? (answer ? v.cone.reply || 'answer here' : mine ? '' : 'write here') : '', label: `${v.pet.name} ${flat ? 'next to the open cone' : 'wearing a cone'}. ${list.length ? `Written on it: ${list.map((m) => m.t || 'a drawing').join(', ')}.` : ''}`,
    onStart() { if (!answer) cone.hide(st.myMark(id)); hint('Keep going, or'); }, onDone: () => written(id), onNothing() { const m = answer ? null : st.myMark(id); if (m) cone.show(m); hint(m ? 'Draw again to change yours, or' : ''); } });
  if (write && mine && !answer) hint('Draw again to change yours, or');
  if (turning) { flow.turnInk = false; const c = cone; setTimeout(() => c === cone && c.ink(mine), 600); }
  else if (opening) { flow = null; const c = cone; setTimeout(() => c === cone && c.unclip(), 350); }
  else if (fresh) { // watch the friend write, then the empty space turns to your thumb
    friend.fresh = false; const c = cone; let t = 500; Promise.all(friend.ids.map((x) => { const p = c.replay(x, { wait: t }); t += 1100; return p; })).then(() => freeSpace(c, id));
  }
  if (news && !flat && list.some((m) => m.id === news.id)) { const c = cone; c.turnTo(middleOf(news)); c.replay(news.id, { wait: 700 }).then(() => { if (write) setTimeout(() => { if (c !== cone || c.strokes().length || c.busy()) return; if (answer) c.ask(v.cone.reply || 'answer here'); else c.turnTo(roomiest(list).angle); }, answer ? 900 : 1500); }); } // the rescuer's new word is written where you can read it
  news = null; st.markSeen(id);
}
function written(id) {
  const s = cone.strokes(); if (!s.length) return;
  const first = !st.myMark(id), answer = st.canAnswer(id), raw = cone.raw(), at = cone.shownAt(); const m = st.sign(id, { s }, raw[0]?.[0]?.[2]); if (m.s !== s) { cone.shift(m); cone.turnTo(middleOf(m)); } wrote(id, first ? st.checkHand(id, raw, at) : null, answer); share(id);
}
// Turns the emptiest part of the cone to your hand, unless you are writing already. Many people may have the same link, so it looks again whenever somebody else has written.
function freeSpace(c, id) {
  const v = st.bill(id); if (c !== cone || c.strokes().length || c.busy() || st.myMark(id) || !wears(v)) return;
  const free = roomiest(st.marks(id)); c.turnTo(free.angle); if (free.room < .5 && $('#cone-hint')) $('#cone-hint').textContent = 'It is getting crowded. Draw small, or';
}
// Tells the room, if this cone has one.
function share(id, what) { if (st.roomOf(id)) push(id, what).then((r) => { arrived(id, r); roomText(id); }); }
const tellAll = (id, what) => { if (st.speaksFor(id)) share(id, what); }; // what the rescuer reports reaches everyone with the link
function wrote(id, hand, answer = false) {
  const v = st.bill(id);
  const gave = st.myGifts(id);
  if (answer || v.full || v.settled || gave) { const m = st.myMark(id); st.setInk(id); flow = { id, step: 'free', hand, answer, gave: v.full ? 0 : gave, turnInk: true }; draw(false); say(`Your writing is on ${v.pet.name}'s cone.`); return m; }
  flow = { id, step: 'pencil', hand: hand || flow?.hand }; $('#under').innerHTML = stripHtml(v); below(); $('#room').textContent = roomLine(v); if (cone.strokes().length) hint('You can keep drawing, or');
  say(`Your writing is on ${v.pet.name}'s cone in pencil. Pay part of the bill to turn it to ink.`);
}
// The next step may be below the screen. The page never moves by itself while you write: a button at the bottom takes you there. On a phone it stands in for the tabs, so it covers nothing you wrote.
function below() {
  $('#below')?.remove(); const s = $('#strip'), pass = s || !['paid', 'free', 'left'].includes(flow?.step) ? null : $('#under [data-act="pass"]'), to = s || pass; if (!to) return;
  const b = document.createElement('div'); b.id = 'below'; b.hidden = true; b.innerHTML = `<button class="btn" type="button">${s ? 'Turn it to ink' : esc(pass.textContent)}</button>`; b.firstChild.onclick = () => { if (pass) { pass.click(); return; } s.scrollIntoView({ block: 'center', behavior: calm() ? 'auto' : 'smooth' }); $('input:checked', s)?.focus({ preventScroll: true }); }; document.body.append(b);
  new IntersectionObserver(([x]) => { b.hidden = x.isIntersecting || x.boundingClientRect.top < 0; }, { threshold: .4 }).observe(to);
}
function typeSheet(id) {
  sheet.innerHTML = `<form class="sheet" id="typed" data-id="${esc(id)}"><div class="sheet-top"><h2 id="sheet-title">Type it instead</h2><button type="button" class="x" data-act="close" aria-label="Close">×</button></div>
    <label class="field"><span>Your name, or a word for ${esc(st.bill(id).pet.name)}</span><span class="hint">Up to 14 letters. It is written on the cone for you.</span><input name="w" maxlength="14" autocomplete="off"></label><p class="err" id="type-err" role="alert"></p><button class="btn wide">Write it on the cone</button></form>`;
  sheet.showModal(); $('[name="w"]', sheet).focus();
}
function typed(form) {
  const t = String(new FormData(form).get('w')).trim(), id = form.dataset.id; if (!t || refused(t)) { $('#type-err').textContent = refused(t) || 'Type at least one letter.'; return; }
  const answer = st.canAnswer(id), old = answer ? null : st.myMark(id), { a, z, r, free } = seat(st.marks(id).filter((m) => m !== old), t);
  if (!free) { $('#type-err').textContent = 'There is no space left for this. Try a shorter word, or draw something small.'; return; }
  sheet.close(); const m = st.sign(id, { t, a, z, r }); draw(false); cone.replay(m.id); wrote(id, null, answer); share(id);
}

// ---------- passing it on ----------
const linkFor = (id) => `${location.origin}${location.pathname}#/cone/${encodeURIComponent(id)}/${pack(st.marks(id).filter((m) => !m.staff), st.state().mine)}/${st.dayOf(id)}/${st.roomOf(id) || '-'}`; // the last part is always there, so a link that lost its end can tell
function passText(v) {
  const n = v.pet.name, w = word(v), own = v.promised || v.full ? null : st.ownYes(v.id);
  if (v.stage === 'off') return `${n}'s cone is off and ${w.she} needs a home. Is it you?`;
  if (hasCone(v)) return st.myMark(v.id) ? `I wrote on ${n}'s cone. There is room next to me.` : `${n} ${v.stage === 'soon' ? 'gets a cone tomorrow' : 'is wearing a cone'}. There is room to write on it.`;
  return own ? `${n} needs ${rm(own)} more before ${w.her} clinic gets its yes. Can you give a part of it?` : `${n}'s vet bill is ${rm(v.gap)} short. Any part of a line helps.`;
}
const passHow = (v) => (v.stage === 'off' ? `Whoever opens the link sees the open cone with the writing on it, and can ask ${esc(v.rescuer)} about ${word(v).obj}.` : hasCone(v) ? 'Whoever opens the link watches you write and gets the space next to you. You see their writing here as soon as they are done.' : 'Whoever opens the link sees this bill and can pay any part of a line. What they give shows up here.');
async function pass(id) {
  if (!st.roomOf(id)) st.openRoom(id, newRoom()); const sent = push(id), v = st.bill(id), text = passText(v), url = linkFor(id); $('#room') && ($('#room').textContent = roomLine(v));
  if (navigator.share && matchMedia('(pointer: coarse)').matches) { try { await navigator.share({ text, url }); return; } catch (e) { if (e.name === 'AbortError') return; } }
  sheet.innerHTML = `<div class="sheet"><div class="sheet-top"><h2 id="sheet-title">${v.stage === 'off' ? `Show ${esc(v.pet.name)} to someone` : hasCone(v) ? `Pass ${esc(v.pet.name)}'s cone on` : `Send ${esc(v.pet.name)}'s bill to a friend`}</h2><button type="button" class="x" data-act="close" aria-label="Close">×</button></div>
    <p id="pass-how">${passHow(v)}</p><p class="quote">${esc(text)}</p>
    <label class="field"><span>Link</span><input id="link" readonly value="${esc(url)}"></label><div class="row"><button type="button" class="btn" data-act="copy">Copy the link</button><a class="btn plain" target="_blank" rel="noopener" href="https://wa.me/?text=${encodeURIComponent(`${text} ${url}`)}">Open WhatsApp</a></div>${hasCone(v) ? `<button type="button" class="link" data-act="save" data-id="${esc(id)}">Save it as a picture</button>` : ''}<p class="small muted">${hasCone(v) ? 'The writing is' : 'What friends give is'} kept for 60 days, without names or accounts.</p><p class="small muted" id="copied" role="status"></p></div>`;
  sheet.showModal(); $('[data-act="copy"]', sheet).focus();
  const ok = await sent; roomText(id); if (!ok && $('#pass-how')) $('#pass-how').textContent = st.travels(id) ? `${v.pet.name}'s bill lives in your browser and could not be sent just now, so the link would not open. Close this and try again in a moment.` : hasCone(v) ? 'The writing travels inside the link. Each browser keeps its own copy, so you will not see what your friend adds unless they pass it back.' : 'The link opens this bill. The shared copy did not answer, so you will not see here what your friend gives.';
}
function download(blob, name) { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); }

// ---------- routing and events ----------
function screen() {
  const [, path = '', arg = ''] = (location.hash || '#/').split('/'); let name = ''; try { name = decodeURIComponent(arg); } catch { /* a broken address shows 'not here' */ }
  return ({ '': home, bill: () => detail(name), cone: () => detail(name), care: () => careScreen(name), plan: planScreen, pool: poolScreen, post: postScreen }[path] || home)();
}
function draw(top = true) {
  let [, path = '', arg = '', load, on, room] = (location.hash || '#/').split('/'), name = ''; try { name = decodeURIComponent(arg); } catch { /* a broken address shows 'not here' */ }
  const shared = /^[0-9A-Za-z]{12}$/.test(room || ''); if (path === 'cone') cut = shared || room === '-' ? null : name; else if (top && cut !== name) cut = null;
  if (path === 'cone') st.arriveAt(name);
  if (path === 'cone' && !st.bill(name) && /^p-[0-9A-Za-z]{5,20}$/.test(name) && shared) { opening(name, room); return; } // a bill a friend posted: its details are in the room
  if (path === 'cone' && st.bill(name)) { // opened from a friend's link: keep the writing, tidy the address
    const day = /^\d{1,2}$/.test(on || '') ? Number(on) : 0, worn = !!st.bill(name).cone, joined = shared, list = unpack(load || ''), have = new Set(st.marks(name).map((m) => m.id)), ids = list.filter((m) => !have.has(m.id)).map((m) => m.id);
    const follow = () => { const to = Math.min(day, offDay(st.bill(name)) || 0); if (to > st.dayOf(name)) st.advance(name, to); }; // the demo calendar follows the friend who sent it
    if (list.length && worn) st.addFriends(name, list); if (ids.length) friend = { id: name, ids: ids.slice(0, 3), fresh: true }; flow = null; if (worn && !joined) follow();
    if (joined) { st.setRoom(name, room); push(name).then((r) => { if (r) arrived(name, r); else { const was = st.dayOf(name); follow(); if (st.dayOf(name) !== was) draw(false); } roomText(name); }); }
    history.replaceState({ n: here }, '', `#/bill/${encodeURIComponent(name)}`); path = 'bill';
  }
  if (top && flow && flow.id !== name && path !== '') flow = null;
  const bars = top ? null : widths(); $('#knock')?.remove(); main.innerHTML = screen(); mount(); below(); slide(bars);
  document.querySelectorAll('.nav a').forEach((a) => { const on = a.getAttribute('href') === `#/${path}`; if (on) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); });
  const h = $('h1', main)?.textContent; document.title = path === '' ? 'Cukup: write on the cone, help pay the bill' : `${h} | Cukup`;
  if (path === 'post') refreshDraft(); if (path === 'plan') st.planSeen();
  if (top) { scrollTo(0, 0); main.focus({ preventScroll: true }); const eye = new IntersectionObserver((xs) => xs.forEach((x) => { if (x.isIntersecting) { eye.unobserve(x.target); x.target.classList.add('go'); } }), { threshold: .6 }); main.querySelectorAll('.block > .split, .chart, #sooner, .waits, .faces').forEach((e) => { e.classList.add('grow'); eye.observe(e); }); } // a forecast fills in the order the money comes: given, strangers, pool
  freshStamp = null;
}
async function opening(id, room) {
  main.innerHTML = '<div class="intro"><h1>Opening the cone</h1></div>'; st.setRoom(id, room); await pull(id);
  if (st.bill(id)) draw(); else main.innerHTML = '<div class="intro"><h1>This cone did not open</h1><p>A friend posted this animal in their own browser, and the shared copy did not answer. Check your connection, then <button type="button" class="link" data-act="again">try again</button>.</p></div>';
}
const acts = {
  again() { draw(); },
  over() { sheet.innerHTML = `<div class="sheet"><div class="sheet-top"><h2 id="sheet-title">Start the demo over?</h2><button type="button" class="x" data-act="close" aria-label="Close">×</button></div><p>What you wrote, gave and posted is cleared from this browser. A cone you passed on stays as it is for your friends.</p><div class="row"><button type="button" class="btn" data-act="reset">Start over</button><button type="button" class="btn plain" data-act="close">Keep everything</button></div></div>`; sheet.showModal(); $('.btn.plain', sheet).focus(); },
  reset() { if (sheet.open) sheet.close(); flow = friend = gaveOnce = null; st.reset(); dropDraft(); if (location.hash && location.hash !== '#/') location.hash = '#/'; else draw(); say('The demo started over.'); },
  pay(b) { openPay(b.dataset.id, Number(b.dataset.line)); },
  close() { sheet.close(); },
  rub() {
    const { id } = $('.stage').dataset, answer = st.canAnswer(id); if (cone.undo()) { if (st.myMark(id) && !answer) st.sign(id, { s: cone.strokes() }); return; } if (answer) { hint(); return; }
    const old = st.myMark(id); cone.hide(old); st.unsign(id); if (old) share(id, { gone: [old.id] }); hint(); if (flow?.id === id) { flow = null; $('#under').innerHTML = ''; below(); } say('Rubbed out.');
  },
  type() { typeSheet($('.stage').dataset.id); },
  other() { const id = strip.billId; openPay(id, strip.line); },
  leave() { flow = { id: strip.billId, ...flow, step: 'left' }; $('#under').innerHTML = stripHtml(st.bill(flow.id)); below(); $('#under .btn').focus(); },
  pass(b) { pass(b.dataset.id); },
  async together(b) { // two friends may press this at the same moment: the room keeps the first choice, and both go there
    const { id, next } = b.dataset; let to = { animal: next };
    if (st.roomOf(id) && !alone()) {
      const room = st.roomOf(next) || newRoom(); b.disabled = true; b.textContent = 'Opening'; st.goOn(id, next, room); await push(id); to = st.state().next[id]; if (pageId() !== id) return;
      if (to.room === room) { if (!st.roomOf(next)) st.openRoom(next, room); push(next); }
    }
    location.hash = to.room ? joinLink(to) : `#/bill/${encodeURIComponent(next)}`;
  },
  async copy() { const i = $('#link'); try { await navigator.clipboard.writeText(`${$('.quote').textContent} ${i.value}`); } catch { i.select(); document.execCommand('copy'); } $('#copied').textContent = 'Copied. Paste it in a chat.'; },
  async save(b) { const v = st.bill(b.dataset.id); download(await picture({ pet: v.pet, marks: st.marks(v.id), sponsor: SPONSOR.rim, open: v.stage === 'off', mine: st.myMark(v.id), site: location.host, caption: v.stage === 'off' ? `${v.pet.name} needs a home` : `${v.pet.name}` }), `${v.pet.name.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'cone'}-cone.png`); },
  cal(b) { const v = st.bill(b.dataset.id), e = endOf(v), d = new Date(); d.setDate(d.getDate() + Math.max(1, e.day - v.day)); download(new Blob([calendarFile(e.what === 'off' ? `${v.pet.name}'s cone comes off` : `${v.pet.name}'s bill is due`, d, linkFor(v.id), e.what === 'off' ? 'See what everyone wrote on it.' : 'See what your gift did.')], { type: 'text/calendar' }), e.what === 'off' ? 'cone-comes-off.ics' : 'bill-is-due.ics'); $('#told').textContent = 'A calendar file was made. Open it to add the day.'; },
  tell(b) { const v = st.bill(b.dataset.id), n = esc(v.pet.name); sheet.innerHTML = `<form class="sheet" id="tell" data-id="${esc(v.id)}"><div class="sheet-top"><h2 id="sheet-title">What you will hear about ${n}</h2><button type="button" class="x" data-act="close" aria-label="Close">×</button></div><ul class="msgs">${messages(v).map(([day, t]) => `<li><b>${day}</b><span>${t}</span></li>`).join('')}</ul><p>Nothing else is sent.${wears(v) ? ` ${ahead(v)}` : ''}</p>
    <fieldset><legend>Where?</legend><div class="picks">${['WhatsApp', 'Email'].map((x, i) => `<label class="pick"><input type="radio" name="by" value="${x}"${i ? '' : ' checked'}><span>${x}</span></label>`).join('')}</div></fieldset><button class="btn wide">Send me these (demo)</button><button type="button" class="link" data-act="cal" data-id="${esc(v.id)}">Only put ${endOf(v).what === 'off' ? 'the day the cone comes off' : 'the due date'} in my calendar</button><p class="small muted" id="told" role="status"></p></form>`; sheet.showModal(); $('.btn', sheet).focus(); },
  jump(b) { if (sheet.open) sheet.close(); const id = b.dataset.id, was = st.bill(id).stage, e = st.nextEvent(id), had = st.marks(id).map((m) => m.id); if (!e) return; const r = st.advance(id, e.day), v = st.bill(id); news = st.marks(id).find((m) => !had.includes(m.id)); flow = v.stage === 'off' && was !== 'off' ? { id, step: 'off' } : r?.added.length ? { id, step: 'news', added: r.added } : null; if (v.settled && v.full) freshStamp = id; const wrote = !!news && v.stage === was; draw(v.stage !== was); if (wrote) $('.stage')?.scrollIntoView({ block: 'start', behavior: calm() ? 'auto' : 'smooth' }); say(`Day ${e.day}.`); tellAll(id); },
  care(b) { const { id, what } = b.dataset, was = st.bill(id).stage; if (what === 'died') { st.died(id); if (flow?.id === id) flow = null; } else { st.careWord(id, what); if (what === 'off' && was !== 'off') flow = { id, step: 'off' }; } tellAll(id); location.hash = `#/bill/${encodeURIComponent(id)}`; },
  ask(b) { const v = st.bill(b.dataset.id), w = word(v); sheet.innerHTML = `<form class="sheet" id="asked"><div class="sheet-top"><h2 id="sheet-title">Ask ${esc(v.rescuer)} about ${esc(v.pet.name)}</h2><button type="button" class="x" data-act="close" aria-label="Close">×</button></div><label class="field"><span>Your message</span><textarea name="q" rows="4" maxlength="400">Hi ${esc(v.rescuer)}, I saw ${esc(v.pet.name)}'s cone. Is ${w.she} still looking for a home?</textarea></label><button class="btn wide">Send (demo)</button><p class="small muted" id="copied" role="status"></p></form>`; sheet.showModal(); $('textarea', sheet).focus(); },
  sure(b) { const id = b.dataset.id, v = st.bill(id), box = b.parentElement; box.innerHTML = `<summary>Something went wrong</summary><p>Close ${esc(v.pet.name)}'s page? This cannot be undone.</p><div class="row"><button type="button" class="btn" data-act="care" data-what="died" data-id="${esc(id)}">Yes, ${esc(v.pet.name)} died</button><button type="button" class="btn plain" data-act="back">Go back</button></div>`; $('.btn.plain', box).focus(); },
  back() { draw(false); $('.care summary')?.focus(); },
  wrote(b) { const id = b.dataset.id; sheet.innerHTML = `<div class="sheet"><div class="sheet-top"><h2 id="sheet-title">Hide someone's writing</h2><button type="button" class="x" data-act="close" aria-label="Close">×</button></div><p>It disappears here and never travels in a link you send. ${esc(st.bill(id).rescuer)} can remove it for everyone.</p><div id="wrote">${wroteList(id, 'Hide')}</div></div>`; sheet.showModal(); },
  hide(b) { const { id, mark } = b.dataset, verb = b.textContent; st.hideMark(id, mark); if (verb === 'Remove') tellAll(id, { remove: [mark] }); if (sheet.open) { if (st.others(id).length) $('#wrote', sheet).innerHTML = wroteList(id, verb); else sheet.close(); } draw(false); say(verb === 'Remove' ? 'Removed.' : 'Hidden.'); },
  hideall(b) { const { id, from } = b.dataset, all = st.others(id).filter((m) => m.from === from).map((m) => m.id); all.forEach((x) => st.hideMark(id, x)); tellAll(id, { remove: all }); draw(false); say(`${all.length} removed.`); },
  approve(b) { st.approve(b.dataset.id, !!b.dataset.urgent); const v = st.bill(b.dataset.id); if (v.promised || v.part) freshStamp = v.id; draw(); },
  stop() { st.stopPlan(); draw(); say('Your plan has stopped.'); },
  addline() { draft.lines.push({ item: 'Medicine', rm: '' }); $('#lines').innerHTML = lineInputs(); refreshDraft(); $(`[data-l="${draft.lines.length - 1}"]`).focus(); },
  dropline(b) { draft.lines.splice(Number(b.dataset.i), 1); $('#lines').innerHTML = lineInputs(); refreshDraft(); $('[data-act="addline"]').focus(); },
};
document.addEventListener('click', (e) => { const b = e.target.closest('[data-act]'); if (b) acts[b.dataset.act]?.(b, e); else if (e.target === sheet) sheet.close(); });
document.addEventListener('input', (e) => {
  const t = e.target;
  if (t.closest('#strip')) { $('#strip .btn').textContent = payLabel(Number(t.value)); } else if (t.closest('#pay')) { $('#pay-err').textContent = ''; paySum(); if (t.name === 'amt' && t.value === 'other') $('[name="own"]', sheet).focus(); } else if (t.closest('#plan')) { if (t.name === 'often') planOnce = t.value === 'once'; else planPick = Number(t.value); $('#whatif').innerHTML = whatIf(planPick); $('#plan .btn').textContent = planButton(); $('#plan-fee').textContent = planFee(); } else if (t.id === 'shot-s') placePhoto(); else if (t.closest('#post')) {
    if (t.dataset.l) { draft.lines[Number(t.dataset.l)][t.dataset.k] = t.value; if (t.dataset.k === 'item') { $('#lines').innerHTML = lineInputs(); $(`[data-l="${t.dataset.l}"][data-k="${t.value === OTHER ? 'what' : 'item'}"]`).focus(); } } else if (t.name) draft[t.name] = t.value;
    refreshDraft();
  }
});
document.addEventListener('submit', (e) => {
  e.preventDefault();
  if (e.target.id === 'pay') submitPay();
  if (e.target.id === 'strip') submitStrip(e.target);
  if (e.target.id === 'typed') typed(e.target);
  if (e.target.id === 'tell') $('#told').textContent = `Nothing was sent. In a live version PetFinder.my sends these by ${new FormData(e.target).get('by')}.`;
  if (e.target.id === 'asked') $('#copied').textContent = 'Nothing was sent. In a live version this is a PetFinder.my message.';
  if (e.target.id === 'careword') { const t = String(new FormData(e.target).get('w')).trim(); if (t && !st.rescuerWord(e.target.dataset.id, t)) { $('#word-err').textContent = refused(t); return; } if (t) { tellAll(e.target.dataset.id); location.hash = `#/bill/${encodeURIComponent(e.target.dataset.id)}`; } }
  if (e.target.id === 'plan') { gaveOnce = planOnce ? { rm: planPick, added: st.givePool(planPick).added } : null; if (!planOnce) st.startPlan(planPick); draw(); }
  if (e.target.id === 'post') {
    tried = true; const { n, first } = showErrors(); if (n) { first?.focus(); return; }
    const b = draftBill(); Object.assign(b, checkFor(b, flagged()));
    const r = st.publish(b); dropDraft(); if (r.promised) freshStamp = r.id; location.hash = `#/bill/${r.id}`;
  }
});
// ---------- friends on the same cone ----------
// New writing is written out on your screen, ink turns to ink, and the bill, the forecast and the amounts follow. The cone itself is never redrawn under your finger.
function arrived(id, r) {
  if (!r || !(r.added.length || r.inked.length || r.changed.length || r.gone.length || r.rm || r.moved || r.took || r.next || r.shifted || r.reseated || r.allInk)) return; quiet = 0;
  if (pageId() !== id) { if (!location.hash || location.hash === '#/') draw(false); return; }
  if (!cone) { const y = scrollY, b = st.bill(id); if (r.moved && b.promised) freshStamp = id; draw(false); scrollTo(0, y); say(r.moved && b.promised ? `${b.pet.name}'s clinic has its yes.` : r.rm ? `A friend paid ${rm(r.rm)} of ${b.pet.name}'s bill.` : ''); return; } // a bill without a cone
  if (cone.busy()) { setTimeout(() => arrived(id, r), 900); return; } // you are writing: it waits
  const v = st.bill(id), c = cone; if (r.over && flow?.id === id && flow.step === 'paid') flow.over = r.over;
  if (r.moved) { // the rescuer reported something, so the page shows another day
    news = st.marks(id).find((m) => m.staff && !c.has(m.id)) || null; if (v.stage === 'off' && !$('.stage-off')) flow = { id, step: 'off' }; else if (v.stage === 'died') flow = null; if (v.stage !== 'off') friend = null; draw(false); say(`${v.rescuer} reported something new about ${v.pet.name}.`); return;
  }
  if (r.took) { flow = friend = null; draw(false); say(`${v.rescuer} took your writing off.`); return; }
  if (r.allInk) { flow = { id, step: 'all', turnInk: true }; draw(false); say(`${v.pet.name}'s bill is full, so every pencil on the cone turns to ink.`); return; }
  if (r.next && (v.stage === 'off' || noRoom(v))) { const y = scrollY; draw(false); scrollTo(0, y); say('Somebody took the next cone.'); return; }
  st.takeFresh(id); refresh(); const all = st.marks(id); let t = 200; for (const x of r.gone) c.hide({ id: x }); for (const x of r.changed) c.swap(all.find((m) => m.id === x)); if (r.reseated) for (const m of all) if (m.staff && c.has(m.id)) c.swap(m); if (r.shifted) { c.shift(all.find((m) => m.id === r.shifted)); c.turnTo(middleOf(all.find((m) => m.id === r.shifted))); share(id); }
  const play = () => { if (c !== cone) return; for (const x of r.added) c.add(all.find((m) => m.id === x)); Promise.all(r.added.slice(-3).map((x) => { const p = c.replay(x, { wait: t }); t += 1100; return p; })).then(() => freeSpace(c, id)); for (const x of r.inked) c.ink(all.find((m) => m.id === x)); };
  if (v.stage !== 'off' && (r.added.length || r.inked.length)) { if ($('#cone').getBoundingClientRect().bottom > 160) play(); else knock(r.added.length ? `A friend wrote on ${v.pet.name}'s cone` : 'A friend\'s pencil turned to ink', play); }
  if (r.added.length || r.inked.length || r.rm) say(r.added.length ? `A friend wrote on ${v.pet.name}'s cone.${r.rm ? ` They paid ${rm(r.rm)}.` : ''}` : r.rm ? `A friend paid ${rm(r.rm)} of ${v.pet.name}'s bill.` : 'A friend\'s writing turned to ink.');
}
// A forecast that changes while you look: the bar moves from what it said to what it says now.
const widths = () => [...document.querySelectorAll('.block > .split i')].map((i) => i.style.flexGrow);
function slide(old) {
  const now = [...document.querySelectorAll('.block > .split i')]; if (!old?.length || old.length !== now.length || calm()) return; const to = now.map((i) => i.style.flexGrow); if (to.every((x, k) => x === old[k])) return;
  now.forEach((i, k) => { i.style.flexGrow = old[k]; }); now[0].parentElement.offsetWidth; now.forEach((i, k) => { i.style.transition = 'flex-grow 1.1s cubic-bezier(.3, 0, .2, 1)'; i.style.flexGrow = to[k]; });
}
// Draws the page again around the cone, which stays as it is with everything on it.
function refresh() {
  const box = $('#cone'), tools = $('.cone-tools'), pick = $('#strip input:checked')?.value, inside = $('#under')?.contains(document.activeElement), y = scrollY, bars = widths(); main.innerHTML = screen(); slide(bars);
  $('#cone').replaceWith(box); if (tools && $('.cone-tools')) $('.cone-tools').replaceWith(tools);
  const same = pick && $(`#strip input[value="${pick}"]`); if (same) { same.checked = true; $('#strip .btn').textContent = payLabel(Number(pick)); } if (inside) ($('#strip input:checked') || $('#under .btn'))?.focus({ preventScroll: true }); scrollTo(0, y); below();
}
// You are further down the page: a small button takes you up to watch.
function knock(text, then) { $('#knock')?.remove(); const b = document.createElement('button'); b.type = 'button'; b.id = 'knock'; b.className = 'btn'; b.textContent = text; b.onclick = () => scrollTo({ top: 0, behavior: calm() ? 'auto' : 'smooth' }); document.body.append(b);
  const eye = new IntersectionObserver(([x]) => { if (x.isIntersecting) { eye.disconnect(); b.remove(); then(); } }, { threshold: .5 }); eye.observe($('#cone')); } // it plays when the cone is in view, by the button or by your own scrolling
let quiet = 0; // how many times in a row nothing was new: ask less often
async function listen() { const id = pageId(); if (ready && id && st.roomOf(id) && document.visibilityState === 'visible') { quiet++; arrived(id, await pull(id)); roomText(id); } setTimeout(listen, quiet < 40 ? 4000 : 20000); }
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') { quiet = 0; const id = pageId(); if (ready && id && st.roomOf(id)) pull(id).then((r) => arrived(id, r)); } });
let ready = false; // the forecasts have loaded
// Going back returns to the same place on the page; a tapped link starts at the top.
history.scrollRestoration = 'manual'; const spots = []; let here = 0, seen = 0; history.replaceState({ n: 0 }, '');
addEventListener('scroll', () => { spots[here] = scrollY; }, { passive: true });
addEventListener('hashchange', () => { if (!ready) return; if (sheet.open) sheet.close(); const n = history.state?.n; if (n === undefined) { here = ++seen; history.replaceState({ n: here }, ''); draw(); } else { here = n; const y = spots[n] || 0; draw(); scrollTo(0, y); } });
addEventListener('online', () => { quiet = 0; if (ready) for (const id of Object.keys(st.state().unsent)) pull(id).then((r) => { arrived(id, r); roomText(id); }); });
addEventListener('storage', () => { if (ready) { st.load(); draw(false); } });

try {
  const [mj, me] = await Promise.all([fetch('models/models.json').then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); }), fetch('models/metrics.json').then((r) => (r.ok ? r.json() : null)).catch(() => null)]);
  setModels(mj); metrics = me; ready = true; st.load(); draw(false);
  const shared = Object.keys(st.state().rooms).slice(-8); Promise.all(shared.map(pull)).then((all) => all.forEach((r, i) => arrived(shared[i], r))); setTimeout(listen, 4000);
  if (st.storageBlocked()) say('This browser blocks saving, so the demo forgets everything when you close it.');
} catch {
  main.innerHTML = '<div class="intro"><h1>The bills did not load</h1><p>Check your connection, then <a href="./">try again</a>.</p></div>';
}
