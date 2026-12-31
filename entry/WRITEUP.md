# Cukup: write on the cone, pay part of the bill

**A shared pool promises small vet bills, so treatment starts first and strangers pay after.**

[Live demo](https://cukup.focus-lab-academy.workers.dev) · [Code](https://github.com/ada200520/cukup) · [Notebook](https://www.kaggle.com/code/adarshpratap20/cukup-the-models-behind-the-vet-bill) · [Video](https://youtu.be/JKnOGsOK_U0)

## The problem

Devi has finally caught the dog that guards a car park. The clinic can spay her today for RM390. Who pays? Most rescuers pay it themselves, the hosts tell us, and some owe clinics money. Strangers do give, but over two weeks, and nobody will catch this dog twice.

A donation page also asks at its dullest: a total, a bar, a button.

## The idea

*Cukup* is Malay for "enough".

1. **A shared pool promises the bill,** so the clinic can start. On the due date the pool pays only what strangers have not.
2. **So the animal is already in a cone.** You write or draw on it, in pencil, for free.
3. **Pay part of one line and your pencil turns to ink.** RM10 of the medicine is enough.
4. **Pass the cone on.** Your friend writes next to you, and it appears on your screen.
5. **Come back.** On day four the rescuer writes "ate a shoe", and you draw the shoe. On day ten the cone comes off, and the page looks for a home. Then the same friends take the next cone together.

In simulated tests with 80 bills, four months and a small pool of RM1,300 in all:

- **59 bills in 100 are paid in full, instead of 42.** Each ringgit from the pool completes RM4 of treatment.
- **32 in 100 get their yes within two days.** The same pool without a forecast manages 24. If it only pays at the end, 8.
- **Hosting and forecasts cost RM0** up to about 30,000 monthly users, if each comes once. Every forecast runs in the visitor's browser.

## The models

|Model|Question|What the app does with it|
|---|---|---|
|Crowd|What is the chance strangers still give at least RM *c*?|Draws the forecast on every bill|
|Underwriter|Which bills can the pool promise, whole or in part?|The Promised stamp, and the gift that starts one more clinic|
|Care|How long will this animal wait for a home?|Speaks when the cone is off. A long wait counts more in the queue|
|Hand guard (plain limits)|Did a person draw this?|The sponsor pays only for real hands|
|Price check|Is this far above the usual price?|A person looks at the bill|

**Real and simulated.** The care model learned from the 14,993 real profiles of the PetFinder.my Adoption Prediction data. We found no public log of rescue bills or cone drawings, so the other models learned from data we simulated. Those scores test the method, not real donors.

**Crowd.** Giving stops when a bill is full, so history hides how much more would have come. We ask "did at least RM *c* arrive?" for many amounts, and one monotone gradient boosting model learns the whole curve. Tested on later days than it was trained on:

||Brier score, lower is better|
|---|---|
|Current pace only|0.180|
|Logistic regression, same features|0.124|
|Gradient boosting|**0.119**|

Inside the pool, the logistic model does just as well.

**Underwriter.** For each of the next 30 days, the expected shortfalls plus a safety margin must fit inside the cash that will be there. The margin was set on practice pools. Then 200 fresh ones, with the same gifts and money:

|Rule|Yes within 2 days|Bills saved per 100|Pools that ever paid late|
|---|---|---|---|
|Wait, pay at the deadline|8%|16.2|0|
|Promise, hold every ringgit|24%|16.6|0|
|**Cukup**|**32%**|**16.4**|**1.0%**|

So the pool saves the bills, and the forecast makes the yes come sooner. The price: about 1 pool in 100 once paid a clinic late, by RM36 on average.

**Who goes first.** Animals their clinic says cannot wait two weeks. Only 22 in 100 get a full yes within two days. So the pool promises their first RM100 at once, by our prices the examination and most of the medicine. 96 in 100 have that part promised or given within two days, instead of 58. It costs 0.3 saved bills in 100, all of animals that can wait. But 54 in 100 of the bills that get this promise never fill, and we do not know what a clinic does then. A vet must agree first.

**Care.** Tested on rescuers it had never seen. AUC for "waits over 100 days" is **0.76**, against 0.72 for logistic regression.

## Where it breaks

- **The promise makes people give less.** If it cuts later gifts by 15%, Cukup saves fewer bills than waiting for the deadline (15.1 against 16.2 in 100). Cones would have to raise giving by about 3% to win that back.
- **If giving falls 40%,** 21 bills in 100 get a yes in two days, and 3 to 5 pools in 100 pay late.
- **With 1,200 bills instead of 80,** holding every ringgit saves 2 more bills in 100 than Cukup.
- **No clinic has said yes to this yet.** That is the first question.

## How a pilot would start

One clinic, three months, 20 bills, about 4,200 visitors a month. PetFinder.my names a charity that may already collect from the public. It holds the pool in a separate account and signs each promise. A sponsor or past donors put in RM3,000. The pool holds every ringgit it promises, so nobody can lose more. The forecast only watches.

It passes if the clinic is paid on the due date 20 times out of 20, gifts land within 25% of the forecast, and 2 in 10 writers come back by day ten. After about 100 bills the forecast may decide. Then the charity covers late parts, up to a ceiling it sets.

**What the clinic signs.** It gets 30% on the day of the yes and the rest on the due date, up to the amount it confirmed. If the bill grows, the extra is the rescuer's until the pool agrees to a new amount. If the animal dies, finished work is still paid. The demo pays no deposits yet.

**If a bill is not full on its due date,** it stays open for 14 days. Then its gifts pay the clinic for finished work, at least RM100 if the animal could not wait. The rest joins the pool.

## Safeguards

- **Invented bills.** No bill opens until its clinic confirms it, and a person calls any new clinic first. A clinic and a rescuer cheating together stay the main risk, so a pilot limits each clinic.
- **Padded bills.** Tripled prices are caught 90% of the time, doubled ones 56%, as honest clinics differ.
- **Fake hands.** Four plain limits stop 86% of simple scripts but almost no careful copies, and wrongly hold up to 2% of people. So a live server also refuses copies and asks for a PetFinder.my sign-in (tested, not running in the demo).
- **Scams and ugly writing.** Typed phone numbers, accounts, links and insults are refused. Drawn ones are not, but anybody can hide them.
- **Copied pages.** A real cone opens only on a petfinder.my address, and the bank shows the charity's name.
- **If an animal dies,** the page goes quiet: no sponsor, no sharing, no asking.

## Who pays, and what it costs

For every 1,000 monthly users, our middle guesses:

|Source|RM a month|
|---|---|
|**Ordinary gifts:** 1.6% pay RM28 of a line|448|
|**The pool:** 0.6% give RM20 a month|120|
|**The cone:** writers who come back and pay|54|
|Friends who open a passed cone|16|
|Sponsor's name on the rim, RM0.12 for each real drawing|17|
|WhatsApp messages (e-mail is free)|−10|
|Bank fees|−11|
|Hosting and forecasts|0|
|**Left**|**634**|

About RM627 goes to clinics, against invoices, and RM7 to PetFinder.my, plus tips. Rescuers and shelters get no cash.

Only the 1.6% has a source (M+R Benchmarks 2026, mostly US charities). When we vary every guess, 8 of 10 results lie between about RM490 and RM1,100. With every guess at its worst, RM36 is left. Staff time, tips and the payment provider's fee are not counted.

Why a cone, when it brings only RM77 of this? In our tests, money given to the pool saves more bills than the same money on one line. But people give to a face. So the cone comes first, and the pool's RM10 a month second.

**In the demo,** payments, messages, sponsor, clinics, animals and first writing are invented. On its first morning, RM10 also starts a second clinic. In our tests RM20 or less does so on one morning in eight. Before real money, a lawyer must say who may collect it, who may hold it, and whether a promise is a debt.

## Try it

Write on Kopi's cone, pay RM10, open the link on a second phone, then press "See day 4 now". Or post your own animal.

Built with Claude Code: the owner set the goal and approved each release; Claude wrote the code, notebook and text. The film's finger is a script and its narrator a synthetic voice.
