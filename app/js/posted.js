// A bill somebody posted, in the form that may travel to a friend: known fields only, short plain texts, sensible numbers.
// The room server and the friend's browser both run it, so neither has to trust the other. A photo is never part of it.
import { unkind, contact } from './cone.js';
import { COAT_NAMES } from './pet.js';
const words = (x, most) => (typeof x === 'string' ? [...x.normalize('NFC').replace(/[\p{Cc}\u202a-\u202e\u2066-\u2069]+/gu, ' ').trim()].slice(0, most).join('') : '');
const whole = (x, lo, hi, or) => (Number.isFinite(x) ? Math.round(Math.min(hi, Math.max(lo, x))) : or);
const one = (x, list) => (list.includes(x) ? x : list[0]);
export const MOST_PHOTOS = 20; // past this the forecast had too few examples to go by
// What a bill is for, read from its lines. It changes the forecast, so it is not left to whoever types the bill.
export const OTHER = 'Something else';
export function kindOf(items) {
  const has = (...x) => items.some((i) => x.includes(i)); if (has('Fracture surgery', 'Wound cleaning')) return 'surgery'; if (has('Spay or neuter')) return 'sterilisation';
  return has('Vaccination', 'Deworming') && !has('Medicine', 'Drip and fluids', 'Skin treatment', 'Ward stay, per night', OTHER) ? 'checkup' : 'illness';
}
export const word14 = (x) => { const t = words(x, 14); return unkind(t) ? '' : t; }; // a word somebody writes on the cone
export function cleanBill(b) {
  if (!b || typeof b !== 'object' || !/^p-[0-9A-Za-z]{5,20}$/.test(b.id) || !b.pet || typeof b.pet !== 'object' || !Array.isArray(b.lines)) return null;
  const lines = b.lines.slice(0, 20).filter((l) => Array.isArray(l) && words(l[0], 60) && l[1] > 0 && l[1] <= 20000).map(([t, rm]) => [words(t, 60), Math.round(rm * 100) / 100]), name = words(b.pet.name, 24), clinic = words(b.clinic, 60), rescuer = words(b.rescuer, 40);
  if (!lines.length || !name || !clinic || !rescuer || [name, rescuer, clinic, ...lines.map((l) => l[0])].some(unkind) || contact(words(b.story, 600))) return null; const p = b.pet;
  return { id: b.id, kind: one(b.kind, ['illness', 'surgery', 'sterilisation', 'checkup']), clinic, rescuer, invoice: words(b.invoice, 30), story: words(b.story, 600), followers: 40, due: whole(b.due, 1, 30, 14), urgent: b.urgent === true, lines,
    cone: b.cone ? { off: whole(b.cone.off, 1, 30, 10), word: word14(b.cone.word), vet: `${whole(b.cone.off, 1, 30, 10)} days` } : null,
    pet: { name, species: one(p.species, ['dog', 'cat']), age: whole(p.age, 0, 300, 12), gender: whole(p.gender, 1, 3, 3), mixed: p.mixed !== false, size: 2, fur: whole(p.fur, 1, 3, 1), vaccinated: 3, dewormed: 3, sterilized: 3, health: whole(p.health, 1, 3, 2), photos: whole(p.photos, 0, MOST_PHOTOS, 0), listings: 1, fee: 0, coat: one(p.coat, COAT_NAMES), injured: p.injured === true } };
}
