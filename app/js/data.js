// Demo bills. Every animal, person, clinic and sponsor here is invented.
// "posted" = days since it went up, "due" = days left. The clock stands still until you write, pay or press the demo button.
// "on": the day of the demo on which this animal comes in. Whoever comes back finds somebody new.
// "crowd": what invented people wrote on the cone before you came: a word, or * and a small drawing, its place, size and distance from the middle.
// "urgent": why the clinic says it cannot wait two weeks. Those bills go first.
// "cone": how many days it stays on, why, and what the rescuer and the clinic wrote. "later": the rescuer's word on day four; "reply": the dotted words that ask you to answer it. "after" replaces the story once the animal is treated.
const pet = (o) => ({ species: 'dog', age: 12, gender: 1, mixed: true, size: 2, fur: 1, vaccinated: 1, dewormed: 1, sterilized: 2, health: 2,
  photos: 4, listings: 3, fee: 0, coat: 'brown', ...o });

export const SEED_BILLS = [
  { id: 'milo', kind: 'surgery', clinic: 'Klinik Haiwan Seri Bayu', invoice: 'SB-0217', rescuer: 'Aina R.', followers: 640, posted: 4, due: 9, urgent: 'a broken leg has to be pinned within days',
    raised: 545, gifts: 21, last3: 290, story: 'Hit by a motorbike outside a market in Klang. His back leg is broken in one place and he still wags at everyone who walks past. The clinic can pin the leg this week.',
    after: 'Hit by a motorbike outside a market in Klang. The clinic pinned his leg. He still wags at everyone who walks past, which now knocks things over.',
    cone: { off: 12, why: 'stops him chewing the stitches', word: 'wag wag', vet: '12 days', later: 'stole a sock', reply: 'draw it' },
    healed: 'The pins held and the cone is off. He can wag again without clearing the table.',
    pet: pet({ name: 'Milo', age: 18, coat: 'brown', injured: true, photos: 6 }),
    lines: [['Consultation', 50], ['X-ray', 140], ['Fracture surgery', 850], ['Medicine', 65], ['Ward stay, per night', 80]] },
  { id: 'oyen', kind: 'illness', clinic: 'Pet Medika Ampang', invoice: 'PM-1183', rescuer: 'Farid', followers: 150, posted: 1, due: 13, urgent: 'he could lose the eye', raised: 45, gifts: 2, last3: 45,
    story: 'Found under a food stall, thin and sneezing, with one eye glued shut. Oyen eats well now and needs a course of medicine and two nights in the ward.',
    after: 'Found under a food stall with one eye glued shut. The eye is open, he has seen the clinic and he does not approve.',
    cone: { off: 7, why: 'keeps his paws off the eye', word: 'hungry!', vet: '7 days', later: 'two eyes!', reply: 'draw them', crowd: [['Zul', 2.12, 18, 148], ['*heart', 4.2, 30, 148]] },
    healed: 'Both eyes are open and the cone is off. He watches the food stall with the two of them.',
    pet: pet({ name: 'Oyen', species: 'cat', age: 4, coat: 'ginger', photos: 5 }),
    lines: [['Consultation', 45], ['Blood test', 130], ['Medicine', 60], ['Ward stay, per night', 75], ['Ward stay, per night', 75]] },
  { id: 'tok', kind: 'illness', clinic: 'Klinik Haiwan Seri Bayu', invoice: 'SB-0209', rescuer: 'Uncle Lim', followers: 60, posted: 5, due: 15, raised: 40, gifts: 2, last3: 40,
    story: 'Ten years old and left at a petrol station. Tok Wan has a skin infection that has gone on for months. He sleeps with his head on your shoe.',
    after: 'Ten years old and left at a petrol station. His skin treatment has started. He sleeps with his head on your shoe, cone and all.',
    cone: { off: 13, why: 'stops him licking the sore skin', word: 'good boy', vet: '13 days', later: 'new fur', reply: 'draw it', crowd: [['*paw', 2.2, 32, 148], ['pak cik', 5.74, 16, 148]] },
    healed: 'His fur is growing back. He still sleeps with his head on your shoe.',
    pet: pet({ name: 'Tok Wan', age: 120, coat: 'black', photos: 2, size: 2, fur: 1 }),
    lines: [['Consultation', 50], ['Skin treatment', 110], ['Blood test', 145], ['Medicine', 75]] },
  { id: 'susu', kind: 'sterilisation', clinic: 'Vet Kecil Shah Alam', invoice: 'VK-0451', rescuer: 'Mei Yee', followers: 420, posted: 5, due: 6, raised: 175, gifts: 9, last3: 70,
    story: 'Susu has raised two litters behind a school canteen. Spaying her means this was the last one. All five kittens have homes.',
    after: 'Susu has raised two litters behind a school canteen. She has been spayed now, so that was the last one. All five kittens have homes.',
    cone: { off: 10, why: 'stops her licking the stitches', word: 'retired mum', vet: '10 days', later: 'asleep', reply: 'her dream?', crowd: [['Auntie Rose', 5.76, 14, 148], ['well done', 4.2, 15, 148], ['*star', 2.4, 28, 148]] },
    healed: 'Healed, and retired from having kittens. She sleeps through the school bell.',
    pet: pet({ name: 'Susu', species: 'cat', age: 24, gender: 2, coat: 'white', health: 1, photos: 5 }),
    lines: [['Consultation', 40], ['Spay or neuter', 180], ['Vaccination', 55]] },
  { id: 'bolt', kind: 'surgery', clinic: 'Pet Medika Ampang', invoice: 'PM-1170', rescuer: 'Paws of Puchong', followers: 2100, posted: 2, due: 18, urgent: "a puppy's broken leg sets crooked within days", raised: 610, gifts: 26, last3: 610,
    story: 'Three months old, pulled out of a storm drain with a deep cut and a broken front leg. The cut is clean now. The leg needs surgery.',
    after: 'Three months old, pulled out of a storm drain with a broken front leg. The clinic fixed the leg. He is learning to run in a cone and hits every door.',
    cone: { off: 14, why: 'stops him chewing the bandage', word: 'zoom', vet: '14 days', later: 'door 4 me 0', reply: 'draw it', crowd: [['Hafiz', 1.98, 16, 148], ['*paw', 2.42, 28, 150], ['the Tans', 4.2, 15, 148], ['go go go', 5.76, 15, 148]] },
    healed: 'The leg is straight and the cone is off. The doors have stopped losing paint.',
    pet: pet({ name: 'Bolt', age: 3, coat: 'cream', ears: 'up', injured: true, photos: 9, fur: 2 }),
    lines: [['Consultation', 55], ['Wound cleaning', 120], ['Fracture surgery', 780], ['Drip and fluids', 90], ['Medicine', 70]] },
  { id: 'kopi', kind: 'sterilisation', clinic: 'Vet Kecil Shah Alam', invoice: 'VK-0448', rescuer: 'Devi', followers: 95, posted: 0, due: 14, urgent: 'she was caught once and will not be caught twice', raised: 0, gifts: 0, last3: 0,
    story: 'Kopi guards a car park in Section 7 and lets only the security uncle touch her. She was finally caught yesterday and can be spayed as soon as the clinic has its yes.',
    after: "Kopi guarded a car park in Section 7 until Devi caught her. The clinic spayed her the next morning. She is spending her cone days in Devi's kitchen, and she is not pleased.",
    cone: { off: 10, why: 'stops her licking the stitches', word: 'still fierce', vet: '10 days', later: 'ate a shoe', reply: 'draw it' },
    healed: "The stitches have healed and the cone is off. She now guards Devi's kitchen, and Devi is one shoe short.",
    pet: pet({ name: 'Kopi', age: 30, gender: 2, coat: 'brown', ears: 'one', cross: true, health: 1, photos: 3 }),
    lines: [['Consultation', 45], ['Spay or neuter', 260], ['Vaccination', 60], ['Medicine', 25]] },
  { id: 'nenek', kind: 'illness', clinic: 'Klinik Haiwan Seri Bayu', invoice: 'SB-0221', rescuer: 'Hanis', followers: 45, posted: 2, due: 20, urgent: 'her kidneys need fluids now', raised: 20, gifts: 1, last3: 20,
    story: 'Eleven years old. Her owner moved away and left her at the flat. Nenek has a bad kidney result and needs fluids and one more test.',
    pet: pet({ name: 'Nenek', species: 'cat', age: 132, gender: 2, coat: 'grey', photos: 1, fur: 2, size: 2 }),
    lines: [['Consultation', 50], ['Blood test', 170], ['Drip and fluids', 130], ['Medicine', 80]] },
  { id: 'dua', kind: 'checkup', clinic: 'Pet Medika Ampang', invoice: 'PM-1191', rescuer: 'Farid', followers: 150, posted: 6, due: 5, raised: 150, gifts: 8, last3: 45,
    story: 'Dua was the second kitten out of the same drain in a week. She is healthy and noisy, and needs her first jabs before anyone can take her home.',
    pet: pet({ name: 'Dua', species: 'cat', age: 2, gender: 2, coat: 'tabby', health: 1, vaccinated: 2, photos: 7 }),
    lines: [['Consultation', 45], ['Vaccination', 60], ['Deworming', 25], ['Blood test', 40]] },
  { id: 'teh', on: 2, kind: 'checkup', clinic: 'Vet Kecil Shah Alam', invoice: 'VK-0455', rescuer: 'Mei Yee', followers: 420, posted: 0, due: 12, raised: 0, gifts: 0, last3: 0,
    story: 'A boy carried her into the clinic in his school bag. Teh is healthy and loud, and needs her first jabs before she can go home with anyone.',
    pet: pet({ name: 'Teh', species: 'cat', age: 2, gender: 2, coat: 'ginger', health: 1, vaccinated: 2, photos: 6 }),
    lines: [['Consultation', 45], ['Vaccination', 60], ['Deworming', 25]] },
  { id: 'satay', on: 5, kind: 'surgery', clinic: 'Pet Medika Ampang', invoice: 'PM-1204', rescuer: 'Farid', followers: 150, posted: 0, due: 14, urgent: 'the cut is open', raised: 0, gifts: 0, last3: 0,
    story: 'Satay works the night market for leftovers. Last night one of them still had its stick, and it cut his lip. The clinic can stitch it as soon as it has its yes.',
    after: 'Satay works the night market for leftovers. One of them still had its stick, and it cut his lip. The clinic stitched it. He is off sticks.',
    cone: { off: 8, why: 'keeps his paws off the stitches', word: 'no sticks', vet: '8 days', later: 'found rice', reply: 'draw it' },
    healed: 'The lip has healed and the cone is off. He is back at the night market, where they now take the sticks out for him.',
    pet: pet({ name: 'Satay', age: 26, coat: 'cream', ears: 'one', injured: true, photos: 4 }),
    lines: [['Consultation', 50], ['Wound cleaning', 120], ['Medicine', 45]] },
  { id: 'kuih', on: 9, kind: 'sterilisation', clinic: 'Klinik Haiwan Seri Bayu', invoice: 'SB-0236', rescuer: 'Hanis', followers: 45, posted: 0, due: 14, raised: 0, gifts: 0, last3: 0,
    story: 'Kuih lives above a bakery and has raised three litters in its flour store. She can be spayed as soon as the clinic has its yes.',
    after: 'Kuih lives above a bakery and has raised three litters in its flour store. She has been spayed. The baker has moved the flour.',
    cone: { off: 10, why: 'stops her licking the stitches', word: 'no flour', vet: '10 days', later: 'ate the tape', reply: 'draw it' },
    healed: 'Healed. She is back above the bakery, with no kittens in the flour.',
    pet: pet({ name: 'Kuih', species: 'cat', age: 36, gender: 2, coat: 'white', health: 1, photos: 5 }),
    lines: [['Consultation', 45], ['Spay or neuter', 190], ['Vaccination', 55]] },
  { id: 'bulat', on: 13, kind: 'illness', clinic: 'Vet Kecil Shah Alam', invoice: 'VK-0467', rescuer: 'Devi', followers: 95, posted: 0, due: 16, raised: 0, gifts: 0, last3: 0,
    story: 'Bulat means round, and he was, until somebody left him at a bus stop. He is thin now and his skin is sore. He eats as if he plans to be round again.',
    after: 'Bulat means round, and he was, until somebody left him at a bus stop. His skin is being treated. He eats as if he plans to be round again.',
    cone: { off: 12, why: 'stops him licking the sore skin', word: 'feed me', vet: '12 days', later: 'rounder', reply: 'draw him' },
    healed: 'The skin has healed and the cone is off. He is on his way to being round.',
    pet: pet({ name: 'Bulat', age: 60, coat: 'black', photos: 4 }),
    lines: [['Consultation', 50], ['Skin treatment', 110], ['Medicine', 60]] },
];

// Clinics that have signed the terms. Any other clinic is called by a person before its first bill opens.
export const CLINICS = [...new Set(SEED_BILLS.map((b) => b.clinic))].sort();

// A small first pool. This morning was picked because RM10 for Kopi frees Nenek's clinic today. The Pool page says so, with how often that happens in the notebook's tests.
// What the pool had promised before you came. Tok Wan, Susu and Dua were posted before Milo. The three that came after him could not wait either, and their bills were small enough to fit.
export const SEED_PROMISED = ['dua', 'susu', 'tok', 'bolt', 'oyen', 'kopi'];
export const SEED_POOL = { cash: 1205, inflow: 25 }; // RM in hand, RM a day from monthly plans
export const SPONSOR = { name: 'Whisker & Bowl (invented sponsor)', short: 'Whisker & Bowl', rim: 'Whisker & Bowl (invented)', perMark: 0.12 };
export const SEED_LEDGER = [
  { t: 'Monthly plans, this week', rm: SEED_POOL.inflow * 7, dir: 'in' }, { t: 'Whisker & Bowl (invented sponsor) to PetFinder.my, for 214 real marks on cones', rm: 25.68, dir: 'site' },
  { t: "Paid to Vet Kecil Shah Alam: last part of Comel's bill", rm: -62, dir: 'out' },
];
