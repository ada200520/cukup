# Cukup

A shared pool promises a rescue animal's vet bill, so treatment starts first and strangers pay after. The animal is already wearing a cone. You write on the
cone in pencil, pay part of the bill to turn it to ink, pass the cone to a friend, and come back when it comes off.

Made for the PetFinder.my AI Fur Good hackathon. *Cukup* is Malay for "enough". Every animal, clinic, sponsor and payment in
the demo is invented, and no money moves.

**Live demo: https://cukup.focus-lab-academy.workers.dev**

## Run it

Needs Node 20 or newer. Nothing to install to play.

```bash
node tests/serve.mjs      # then open http://127.0.0.1:8791
```

The `app` folder is a static site and works on any static host. With `server/live.js` beside it, everyone who opens the same link shares one
cone and sees new writing arrive. Without it, the link itself still carries the writing.

## What to try

1. Write on Kopi's cone, pay RM10, and open the link on a second phone. Each phone sees the other write.
2. Press "See day 4 now". The rescuer wrote "ate a shoe", and you answer with a drawing. Press "See day 10 now". The cone comes off, and the same friends can take the next cone together.
3. Press "Start over" at the top and open Milo. The forecast says "not yet". RM80 changes its answer. (Without "Start over" Milo needs more, because your RM10 for Kopi already let the pool promise another clinic.)
4. Post a bill of your own, with a photo. The clinic confirms it first, and says if the animal cannot wait. Those animals go first in the pool's queue. When the pool cannot promise their whole bill, it promises the first RM100 at once: open Nenek's bill to see it.

## Test it

```bash
cd tests && npm install && cd ..
node --test tests/*.test.mjs
```

| File | What it proves |
|---|---|
| `tests/models.test.mjs` | The browser gives the same forecasts and promises as the notebook |
| `tests/app.test.mjs` | A visitor, two friends on one cone, a monthly giver and a rescuer can each finish their job, by touch and by keyboard |
| `tests/cone.test.mjs` | Writing survives the link, 10,000 broken or hostile links do nothing, and typed names never lie on each other |
| `tests/store.test.mjs` | Money adds up and promises are paid over 400 random runs; the suggested gift does what it says |
| `tests/server.test.mjs` | On a shared cone only the writer can change a mark, only whoever passed it on first speaks for the rescuer, and ink and gifts never go back. For the sponsor, a drawing counts once per person and cone, and a copy counts once even when it was moved or turned. Payments need a true signature |

## What is where

| Folder | |
|---|---|
| `notebook/cukup.py`, `cukup.ipynb` | Data, training, validation, stress tests, export. `python notebook/build_nb.py` rebuilds the notebook |
| `app/` | The site. `js/models.js` runs the exported models, `js/store.js` holds the money rules, `js/cone.js` and `js/coneview.js` are the cone and its links, `js/rooms.js` talks to the shared cone, `js/posted.js` cleans a posted bill before it travels, `js/app.js` draws the screens |
| `app/embed.html?pet=milo` | A small bill to place on an animal's PetFinder.my page |
| `server/live.js`, `server/rooms.js` | The live site on Cloudflare: the static app, and one small room per shared cone. No accounts, no visitor's name, gone after 60 days |
| `server/worker.js` | Reference for real money: checking drawings for the sponsor, and payments. The demo does not call it |
| `entry/` | The writeup, and `entry/video/`, which films the real app and adds the sound |

## Honest limits

- There is no public record of rescue bills, gifts or drawings, so the crowd, price and hand models learn from data we simulated. The
  notebook says which parts are real.
- In the demo everything stays in your own browser, except a cone you pass on. Its drawings, the simulated amounts and what the rescuer reports go to its room, and so does the bill of an animal you posted. Photos never leave your browser.
- The checks a sponsor needs on a server (`server/worker.js`) are written and tested, but the demo does not run them.

MIT licence. Font: Archivo (SIL OFL). Built with Claude Code.
