# Demo video (limit 3:00)

Judges choose the top 100 from this video alone. So it has to do three things for a tired judge: care about Kopi in five seconds, understand the promise in twenty, and believe the numbers.

1. `node entry/video/make.mjs film.mp4` films the running app with a scripted finger. No app screen is mocked. The car park, the vet, Devi with one shoe, the stairs, the three bars, the 100 small animals, the animal that watches the numbers, the money and pilot cards and the large stamps are drawn for the film, with the app's own heads. Before day ten, 24 invented names and drawings fill Kopi's cone, and the film says so. On Milo's bill the pool's limit from this morning stays on the picture while the forecast moves. For timing, the film may hold back a number or a bar the app has already worked out, and show it when it is spoken about. It also writes `film.srt` and `film.json`.
2. `.venv/bin/python entry/video/sound.py film.mp4` adds the narrator, the pencil and a small tune.

The words are in `entry/video/scenes.mjs`. Every number is read from `app/models/metrics.json` or from the page while it is filmed.

| Part | On screen | Why it is there |
|---|---|---|
| open | A finger already writing on Kopi's cone, her yellow fills the picture | The fun, in the first second |
| park | A car park. Devi catches Kopi with dinner in a crate, then a slip of paper: this morning a clinic could spay her, if somebody paid RM390 | One person, one dog, one price. A drawing, because the dog is invented |
| stake | Kopi's crate climbs fourteen days of gifts and stops short of her bill. Then the forecast brings that money back to day one and the pool, filled by past donors and a sponsor, adds the rest. A vet stamps PROMISED, and her cone goes on | The whole idea in one picture, before the fortieth second |
| ink | Pay RM10, and the pencil turns to ink in a close-up. Nenek's clinic gets its yes from the same gift | What a gift does, seen close, twice |
| pass | Two phones, one cone, live. The cone turns to an empty place, Mei writes next to Ravi, and it appears on both | How it spreads |
| milo | Milo watches his own bill. The narrator says what the model reads: his gifts, his bill, the days left. The missing part is wider than the pool's limit. A friend gives RM80, the bar moves to the line, PROMISED | The forecast changes its answer while we watch, and we see the rule |
| proof | Three bars: the error of today's pace, of a simple model, of our forecast | The model test, next to the scene that uses it, with the fair rival in sight |
| post | RM900 for a wound cleaning that costs about RM91. The app holds it for a person | Safety of the money, and a break between two charts |
| tests | 100 small animals that turn happy one by one. A yes within two days: 8, 24, 32. Then paid in full: 42, 59. Then the risk: 1 pool in 100 ever paid late | The test results, countable, with the plain pool in the middle and the failures said aloud |
| four | Day four: Devi writes on her phone, in one shoe and one sock. Kopi looks away. "Ate a shoe". A finger draws the shoe | Why people return, and the joke that belongs to the dog |
| money | One total, the rows it is made of, OUR GUESS. Hosting: RM0. Then 20 bills and the pilot's three pass marks | Cost and impact. No real donors yet, said before a judge has to ask |
| ten, home | Friends of friends fill the cone, then it comes off, how long dogs like her wait, the next cone together | PetFinder.my's own purpose |
| end | Tok Wan, the next animal. A finger draws half a heart on his cone and stops. Dots show the other half | The name, understood at the end, and an empty half for the viewer |

**Honesty.** Simulated payments, the invented sponsor and the simulated markets are named on screen. The finger is a script, so the app's own check refused to charge the sponsor for its drawings. When `entry/video/hand.json` exists (made with `hand.mjs`), one real person's writing is played back instead.

**Sound.** The narrator is a synthetic voice, designed from a text description, so it is nobody's voice (VoxCPM2, Apache 2.0). Its lines go in `entry/video/voice/`, one file per line, named by the line's own words. The pencil, the stamp and the tune are made by `sound.py`. There are no rights to clear, no real people and no real animals.
