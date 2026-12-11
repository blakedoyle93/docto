---
title: A waitlist for sold-out events
status: researching
created: 2026-12-01
shared: 2026-12-10
ask: Read the decision and the open fee conflict before Monday's pilot call.
verified_by: Mara Okafor
verified_on: 2026-12-10
review_by: 2027-03-10
repos:
  app: ./everything
sections:
  - id: problem
    title: The problem
  - id: impact
    title: How big is it
  - id: options
    title: Options and decision
  - id: how
    title: How it works
  - id: build
    title: What we build
  - id: rollout
    title: Rollout and open questions
---

:::summary{id=sum-waitlist section=problem depth=summary approved_by="Mara Okafor" approved_on=2026-12-10 status=approved}
When a sold-out event gets a ticket back, the seat goes quietly on public sale and usually stays empty. We add a waitlist: buyers join after sell-out, and each returned seat is held for one person at a time, for 15 minutes, before the next person is asked.
:::

:::problem{id=p-empty section=problem depth=summary source=email from="Dana Whitlock, Harbour Arts" date=2026-11-27 approved_by="Mara Okafor" approved_on=2026-12-10 status=approved}
We sold out the Saturday late show in two days and then refunded 31 tickets over the next three weeks. On the night 19 of those seats were empty, while my inbox had forty people asking if anything had come back. I have no way to tell them, short of emailing each one by hand.

- [x] Does this happen outside Harbour Arts?
- [x] How many returned seats sell again today?
- [ ] Do organisers want to choose who gets the seat, or is first-come fine?
:::

:::figure{id=fig-soldout section=problem depth=summary src=assets/everything-sold-out.png alt="A sold-out event page with a disabled Tickets unavailable button, beside the organiser's count of refunded and empty seats" caption="What a buyer and an organiser see today, after sell-out" captured=2026-12-02 approved_by="Mara Okafor" approved_on=2026-12-10 status=approved}
10,29,Sold out: the only state a buyer sees
50,70,No way to ask for a ticket: the button is dead
85,72,19 of 31 returned seats were empty on the night
:::

:::claim{id=c-silent section=problem depth=summary approved_by="Mara Okafor" approved_on=2026-12-10 status=approved}
A refunded seat goes straight back on public sale and nobody is told. The only people who find it are the ones who happen to reload the event page.
:::

:::evidence{id=e-silent-code section=problem depth=detail for=c-silent src="app:holds/release.ts#L8-L11" approved_by="Mara Okafor" approved_on=2026-12-10 status=approved cite_state=ok cite_hash=d7fa56ea-a0f5b242c5be5940-a841cae4 cite_on=2026-12-11}
`releaseSeats` marks the seats available and returns. There is no list of people to tell, and no call to the mailer.
:::

:::evidence{id=e-silent-guide section=problem depth=detail for=c-silent src="https://paywell.example/docs/refunds/returned-inventory" approved_by="Mara Okafor" approved_on=2026-12-10 status=approved}
The payment provider's refund guide says a refund "does not notify any third party": telling a waiting buyer is left to the ticketing platform.
:::

:::term[Offer]{id=t-offer section=problem depth=detail approved_by="Mara Okafor" approved_on=2026-12-10 status=approved}
One returned seat (or set of seats) held for one person on the waitlist, with a link to pay. An offer ends when it is paid, declined, or its 15 minutes run out. It reuses the same [seat hold](#t-hold) as checkout.
:::

:::term[Seat hold]{id=t-hold section=problem depth=detail approved_by="Mara Okafor" approved_on=2026-12-10 status=approved}
A row in seat inventory that keeps seats off public sale for a fixed time. Checkout holds last 10 minutes today.
:::

:::impact{id=i-returned section=impact depth=summary who="Seats returned after sell-out" count=4310 of=186400 unit="seats, Sep to Nov" source="Refunds export, sold-out events only" confidence=5 approved_by="Mara Okafor" approved_on=2026-12-10 status=approved}
:::

:::impact{id=i-empty section=impact depth=summary who="Returned seats never sold again" count=2716 of=4310 unit=seats source="Same export joined to door scans" confidence=4 approved_by="Mara Okafor" approved_on=2026-12-10 status=approved}
:::

:::impact{id=i-lost section=impact depth=summary who="Ticket revenue left on the table" count=97800 unit=GBP source="2,716 seats at the average sold-out ticket price of 36 pounds" confidence=3 approved_by="Mara Okafor" approved_on=2026-12-10 status=approved}
Organisers keep the refund fee, so their own loss is a little lower.
:::

:::chart{id=ch-returns section=impact depth=summary kind=bar x=week y=returned unit="seats" compare=resold compare-label="Sold again before the event" source=i-returned caption="Seats returned after sell-out, and how many sold again" approved_by="Mara Okafor" approved_on=2026-12-10 status=approved}
```csv
week,returned,resold
6 Oct,290,118
13 Oct,305,121
20 Oct,318,109
27 Oct,332,127
3 Nov,451,160
10 Nov,470,171
17 Nov,498,176
24 Nov,512,182
```
```annotations
3 Nov | Winter season sells out: more returns, same share resold
```
:::

:::claim{id=c-demand section=impact depth=summary confidence=3 approved_by="Mara Okafor" approved_on=2026-12-10 status=approved}
The demand is there. Organisers of sold-out events get a median of 22 "any tickets back?" messages per event, more than the 7 seats a typical sold-out event gets back.
:::

:::evidence{id=e-demand section=impact depth=detail for=c-demand src="Support inbox sample, 40 sold-out events, Nov 2026" approved_by="Mara Okafor" approved_on=2026-12-10 status=approved}
Counted by hand from organiser-forwarded mail. Range 3 to 140 messages an event; the median is 22.
:::

:::assumption{id=as-pay section=impact depth=detail state=holds approved_by="Mara Okafor" approved_on=2026-12-10 status=approved}
Someone who joins a waitlist will still pay full price days later. The plan only works if most offers are taken.
:::

:::evidence{id=e-pay section=impact depth=detail for=as-pay src="Harbour Arts hand-run trial, 3 events" approved_by="Mara Okafor" approved_on=2026-12-10 status=approved}
Dana emailed returned seats to her own list by hand for three events: 41 of 52 offers were paid, 79 percent.
:::

:::assumption{id=as-phone section=impact depth=detail state=unchecked status=pending}
A text message gets a faster answer than an email. Nobody has measured it for our buyers, so the first release sends email only.
:::

:::options{id=o-waitlist section=options depth=summary chosen=C caption="Three ways to get a returned seat to someone who wants it" approved_by="Mara Okafor" approved_on=2026-12-10 status=approved}
criteria: Effort | Fair to buyers | Risk
A | Do nothing | None | No: whoever reloads wins | 6 in 10 returned seats stay empty
B | Email everyone on the list at once | 1 week | No: fastest inbox wins, the rest see sold out again | Angry buyers, support load | decision=d-blast
C | Offer one person at a time, seat held | 3 weeks | Yes: in the order they joined | A slow chain when people ignore the offer | decision=d-offer
:::

:::decision{id=d-offer section=options depth=summary date=2026-12-03 decided_by="Mara Okafor" state=made source=meeting approved_by="Mara Okafor" approved_on=2026-12-10 status=approved}
Build option C: each returned seat is held and offered to one person at a time, in the order they joined. This follows from [the hand-run trial](#as-pay) and fixes [the silent release](#c-silent).
:::

:::decision{id=d-blast section=options depth=detail date=2026-12-03 decided_by="Mara Okafor" state=rejected source=meeting approved_by="Mara Okafor" approved_on=2026-12-10 status=approved}
Do not email the whole list at once (option B). One seat and forty emails means thirty-nine people click through to "sold out" a second time.
:::

:::decision{id=d-window-30 section=options depth=detail date=2026-12-04 decided_by="Jonas Brandt" state=made source=slack url=https://larkspur.slack.com/archives/C04CHECKOUT/p1764840000 approved_by="Mara Okafor" approved_on=2026-12-10 status=approved}
An offer lasts 30 minutes before it moves to the next person.
:::

:::decision{id=d-window-15 section=options depth=summary date=2026-12-09 decided_by="Priya Rao" state=made source=ticket url=https://larkspur.atlassian.net/browse/CHK-447 supersedes=d-window-30 approved_by="Mara Okafor" approved_on=2026-12-10 status=approved}
An offer lasts 15 minutes, not 30. Most people who take an offer do it in the first ten minutes, and a shorter window gets a seat past three no-shows in under an hour.
:::

:::chart{id=ch-claim section=options depth=detail kind=line x=minute y=claimed unit="%" source=e-window caption="Share of paid offers already paid, by minutes since the email" approved_by="Mara Okafor" approved_on=2026-12-10 status=approved}
```csv
minute,claimed
2,21
5,52
10,81
15,90
20,94
30,100
```
```annotations
15 | 9 in 10 paid offers are in by here
```
:::

:::evidence{id=e-window section=options depth=detail for=d-window-15 src="Harbour Arts hand-run trial, 41 paid offers" approved_by="Mara Okafor" approved_on=2026-12-10 status=approved}
37 of the 41 paid offers were paid within 15 minutes of the email. The last four took between 16 and 30.
:::

:::goal{id=g-fill section=how depth=summary approved_by="Mara Okafor" approved_on=2026-12-10 status=approved}
Three in four returned seats sell again, up from four in ten, without an organiser sending a single email.
:::

:::flow{id=f-offer section=how depth=summary caption="One returned seat, from refund to a new buyer: press Play" approved_by="Mara Okafor" approved_on=2026-12-10 status=approved}
```flow
flowchart LR
  O[Organiser] -->|refunds an order| R[Refunds]
  R -->|seat is free| W[Waitlist]
  W -->|holds the seat, 15 min| I[Seat inventory]
  I -->|offer emailed| B[Next person on the list]
  B -->|pays| P[Paywell]
  P -->|paid| C[Seat confirmed]
  B -.->|no answer| N[Offer moves down the list]
  N -->|list is empty| S[Public sale]
  O kind=person
  B kind=person
  R kind=service
  W kind=service
  I kind=database
  P kind=external
  link W d-offer
  link I t-hold
  link N d-window-15
  link S r-chain
```
:::

:::sequence{id=sq-offer section=how depth=detail caption="An offer that times out once, then is paid by the next person" approved_by="Mara Okafor" approved_on=2026-12-10 status=approved}
```sequence
participants Refunds, Waitlist, Inventory, Buyer1, Buyer2, Paywell
Refunds->>Waitlist: seat returned for the late show
Waitlist->>Inventory: hold seat, 15 minutes
Waitlist->>Buyer1: offer email with pay link
Note over Waitlist,Buyer1: 15 minutes pass, no answer
Waitlist->>Inventory: renew hold, 15 minutes
Waitlist->>Buyer2: offer email with pay link
Buyer2->>Paywell: pays
Paywell-->>Waitlist: payment succeeded
Waitlist->>Inventory: confirm seat for Buyer2
Waitlist-->>Buyer1: your offer has ended, you keep your place
link Waitlist d-window-15
link Inventory t-hold
```
:::

:::diagram{id=dg-states section=how depth=detail caption="The states one offer can be in" approved_by="Mara Okafor" approved_on=2026-12-10 status=approved}
```mermaid
flowchart LR
  S([Sent]) -->|pays| P([Paid])
  S -->|says no| D([Declined])
  S -->|times out| X([Expired])
  P --> C[Seat confirmed]
  D --> N[Next person is offered the seat]
  X --> N
```
:::

:::mock{id=m-waitlist section=how depth=summary start=soldout caption="Joining the waitlist and taking an offer (mock, not built)" status=pending}
```screen soldout
<style>.wl{font-family:Inter,Helvetica,Arial,sans-serif;color:#1d1b18;background:#fff;padding:20px}.wl h1{font-size:20px;margin:8px 0 4px}.wl p{margin:6px 0;color:#4d4840}.wl .pill{display:inline-block;background:#fbe3e0;color:#9a2318;border-radius:99px;padding:2px 10px;font-size:13px;font-weight:600}.wl .ok{background:#dff1e3;color:#1c5a2c}.wl button{display:block;width:100%;margin-top:12px;padding:12px;border-radius:8px;border:1px solid #1d1b18;background:#1d1b18;color:#fff;font-weight:600}.wl button:hover{opacity:.9}.wl .ghost{background:#fff;color:#1d1b18}.wl .mockc{background:#fff;color:#4d4840;border:1px dashed #8a8479}.wl input{width:100%;padding:10px;border:1px solid #8a8479;border-radius:8px;box-sizing:border-box}.wl small{color:#6b655c}</style>
<div class="wl"><span class="pill">Sold out</span>
<h1>Winter Lanterns: Saturday late show</h1>
<p>Sat 19 Dec, 21:00 at Quay Hall</p>
<p>Tickets do come back. Join the waitlist and we will hold a seat for you when one does.</p>
<label for="e">Email</label>
<input type="email" name="e" value="sam@example.com">
<button data-go="joined" data-sends="t-join">Join the waitlist</button></div>
```
```screen joined
<style>.wl{font-family:Inter,Helvetica,Arial,sans-serif;color:#1d1b18;background:#fff;padding:20px}.wl h1{font-size:20px;margin:8px 0 4px}.wl p{margin:6px 0;color:#4d4840}.wl .pill{display:inline-block;background:#fbe3e0;color:#9a2318;border-radius:99px;padding:2px 10px;font-size:13px;font-weight:600}.wl .ok{background:#dff1e3;color:#1c5a2c}.wl button{display:block;width:100%;margin-top:12px;padding:12px;border-radius:8px;border:1px solid #1d1b18;background:#1d1b18;color:#fff;font-weight:600}.wl button:hover{opacity:.9}.wl .ghost{background:#fff;color:#1d1b18}.wl .mockc{background:#fff;color:#4d4840;border:1px dashed #8a8479}.wl input{width:100%;padding:10px;border:1px solid #8a8479;border-radius:8px;box-sizing:border-box}.wl small{color:#6b655c}</style>
<div class="wl"><span class="pill ok">On the waitlist</span>
<h1>You are number 4 in line</h1>
<p>When a seat comes back we email you a link. It is yours for 15 minutes, then it goes to the next person.</p>
<button class="ghost" data-go="soldout">Leave the waitlist</button>
<button class="mockc" data-go="offer">Mock control: a seat comes back and it is your turn</button></div>
```
```screen offer
<style>.wl{font-family:Inter,Helvetica,Arial,sans-serif;color:#1d1b18;background:#fff;padding:20px}.wl h1{font-size:20px;margin:8px 0 4px}.wl p{margin:6px 0;color:#4d4840}.wl .pill{display:inline-block;background:#fbe3e0;color:#9a2318;border-radius:99px;padding:2px 10px;font-size:13px;font-weight:600}.wl .ok{background:#dff1e3;color:#1c5a2c}.wl button{display:block;width:100%;margin-top:12px;padding:12px;border-radius:8px;border:1px solid #1d1b18;background:#1d1b18;color:#fff;font-weight:600}.wl button:hover{opacity:.9}.wl .ghost{background:#fff;color:#1d1b18}.wl .mockc{background:#fff;color:#4d4840;border:1px dashed #8a8479}.wl input{width:100%;padding:10px;border:1px solid #8a8479;border-radius:8px;box-sizing:border-box}.wl small{color:#6b655c}</style>
<div class="wl"><span class="pill ok">A seat is held for you</span>
<h1>1 ticket, Stalls row F</h1>
<p>Winter Lanterns, Sat 19 Dec, 21:00. £36.00 plus £2.40 booking fee.</p>
<p><small>Held for 15:00. After that it goes to the next person and you keep your place.</small></p>
<button data-go="paid" data-sends="t-pay">Pay £38.40</button>
<button class="ghost" data-go="joined">No thanks, keep me on the list</button>
<button class="mockc" data-go="expired">Mock control: 15 minutes pass</button></div>
```
```screen paid
<style>.wl{font-family:Inter,Helvetica,Arial,sans-serif;color:#1d1b18;background:#fff;padding:20px}.wl h1{font-size:20px;margin:8px 0 4px}.wl p{margin:6px 0;color:#4d4840}.wl .pill{display:inline-block;background:#fbe3e0;color:#9a2318;border-radius:99px;padding:2px 10px;font-size:13px;font-weight:600}.wl .ok{background:#dff1e3;color:#1c5a2c}.wl button{display:block;width:100%;margin-top:12px;padding:12px;border-radius:8px;border:1px solid #1d1b18;background:#1d1b18;color:#fff;font-weight:600}.wl button:hover{opacity:.9}.wl .ghost{background:#fff;color:#1d1b18}.wl .mockc{background:#fff;color:#4d4840;border:1px dashed #8a8479}.wl input{width:100%;padding:10px;border:1px solid #8a8479;border-radius:8px;box-sizing:border-box}.wl small{color:#6b655c}</style>
<div class="wl"><span class="pill ok">Booked</span>
<h1>You are going</h1>
<p>Stalls row F, seat 12. Your ticket is in your email.</p>
<button class="ghost" data-go="soldout">Back to the event</button></div>
```
```screen expired
<style>.wl{font-family:Inter,Helvetica,Arial,sans-serif;color:#1d1b18;background:#fff;padding:20px}.wl h1{font-size:20px;margin:8px 0 4px}.wl p{margin:6px 0;color:#4d4840}.wl .pill{display:inline-block;background:#fbe3e0;color:#9a2318;border-radius:99px;padding:2px 10px;font-size:13px;font-weight:600}.wl .ok{background:#dff1e3;color:#1c5a2c}.wl button{display:block;width:100%;margin-top:12px;padding:12px;border-radius:8px;border:1px solid #1d1b18;background:#1d1b18;color:#fff;font-weight:600}.wl button:hover{opacity:.9}.wl .ghost{background:#fff;color:#1d1b18}.wl .mockc{background:#fff;color:#4d4840;border:1px dashed #8a8479}.wl input{width:100%;padding:10px;border:1px solid #8a8479;border-radius:8px;box-sizing:border-box}.wl small{color:#6b655c}</style>
<div class="wl"><span class="pill">Offer ended</span>
<h1>This seat went to the next person</h1>
<p>You are still on the waitlist, at number 1. We will email you when another seat comes back.</p>
<button class="ghost" data-go="joined">See my place</button></div>
```
```flow t-join
flowchart TD
  UI[Join the waitlist] --> E[Entry saved in join order]
  E --> M[Confirmation email]
  link E rq-order
```
```flow t-pay
flowchart TD
  UI[Pay 38.40] --> P[Paywell takes the payment]
  P -->|paid| C[Seat confirmed, offer closed]
  P -->|fails| K[Offer stays open until its 15 minutes end]
  link C d-offer
  link K d-window-15
```
:::

:::note{id=n-mock section=how depth=detail tone=info status=pending}
The mock uses plain placeholder styling, not the product's design tokens, and the buyer in it is made up. It is there to judge the steps, not the look.
:::

:::requirement{id=rq-order refs="ticket:jira:CHK-448@https://larkspur.atlassian.net/browse/CHK-448" ticket-status="To do" refs-checked=2026-12-10 section=build depth=summary priority=must state=open approved_by="Mara Okafor" approved_on=2026-12-10 status=approved}
Offers go out in the order people joined. Nobody can pay to jump the queue, and an organiser cannot reorder it in the first release.
:::

:::requirement{id=rq-one section=build depth=summary priority=must state=met approved_by="Mara Okafor" approved_on=2026-12-10 status=approved}
A returned seat is never on public sale and on offer at the same time. The offer uses the same seat hold as checkout, so inventory already refuses the second sale.
:::

:::requirement{id=rq-group refs="ticket:jira:CHK-449@https://larkspur.atlassian.net/browse/CHK-449" ticket-status="To do" refs-checked=2026-12-10 section=build depth=detail priority=should state=open approved_by="Mara Okafor" approved_on=2026-12-10 status=approved}
Someone who asked for two seats is only offered two seats together. Singles go to the next person who asked for one.
:::

:::requirement{id=rq-sms section=build depth=detail priority=could state=dropped approved_by="Mara Okafor" approved_on=2026-12-10 status=approved}
Send the offer by text message as well as email. Dropped from the first release: see [the unchecked assumption](#as-phone).
:::

:::schema{id=sc-waitlist section=build depth=detail caption="Two new tables, and one new column on seat holds" status=pending}
```schema
+ table waitlist_entries
  + id uuid pk
  + event_id uuid fk -> events.id not null
  + email text not null
  + seats_wanted int not null default 1
  + joined_at timestamptz not null default now()
  + left_at timestamptz null
+ table waitlist_offers
  + id uuid pk
  + entry_id uuid fk -> waitlist_entries.id not null
  + hold_id uuid fk -> seat_holds.id not null
  + state text not null default 'sent'
  + expires_at timestamptz not null
table seat_holds
  id uuid pk
  event_id uuid fk -> events.id not null
  expires_at timestamptz not null
  + reason text not null default 'checkout'
table events
  id uuid pk
```
:::

:::risk{id=r-chain section=build depth=summary approved_by="Mara Okafor" approved_on=2026-12-10 status=approved}
A slow chain. If five people in a row ignore their offer, a seat returned 75 minutes before doors never reaches a buyer. Inside the last two hours, release the seat to public sale instead.
:::

:::risk{id=r-bots section=build depth=detail status=pending}
Resellers could fill a waitlist with throwaway emails to collect offers. Limit entries per payment card at pay time, not per email at join time.
:::

:::claim{id=c-fee-keep section=rollout depth=detail status=pending}
On a returned ticket the organiser keeps the booking fee, so a seat sold twice earns the fee twice.
:::

:::evidence{id=e-fee-keep section=rollout depth=detail for=c-fee-keep src="Organiser terms, section 6.2" status=pending}
"Booking fees are non-refundable unless the event is cancelled."
:::

:::claim{id=c-fee-full section=rollout depth=detail status=pending}
A refund started from the organiser dashboard returns the full amount, booking fee included.
:::

:::evidence{id=e-fee-full section=rollout depth=detail for=c-fee-full src="https://paywell.example/docs/refunds/full-and-partial" status=pending}
A refund with no amount given "returns the full charge". The dashboard's Refund button sends no amount.
:::

:::conflict{id=x-fee section=rollout depth=summary between=c-fee-keep,c-fee-full status=pending}
The terms say the booking fee is kept. The dashboard refunds it. Until one of them changes, we cannot tell organisers what a resold seat earns them.
:::

:::timeline{id=tl-rollout section=rollout depth=summary caption="From the first complaint to everyone" approved_by="Mara Okafor" approved_on=2026-12-10 status=approved}
```timeline
2026-11-27 | Harbour Arts writes in | 19 empty seats at a sold-out show, forty people asking.
2026-12-03 | Option C chosen | One person at a time, seat held.
2026-12-09 | Offer window cut to 15 minutes | Replaces the 30-minute window from 4 Dec.
2026-12-14 | Pilot call | Harbour Arts, Fernhill and Quay Hall.
2027-01-12 | Pilot starts | Three organisers, email offers only.
2027-02 | Everyone | If three in four returned seats sell again in the pilot.
```
:::

:::action{id=a-terms refs="ticket:jira:CHK-452@https://larkspur.atlassian.net/browse/CHK-452" ticket-status="To do" refs-checked=2026-12-10 section=rollout depth=summary owner="Jonas Brandt" due=2026-12-18 state=open approved_by="Mara Okafor" approved_on=2026-12-10 status=approved}
Settle [the booking fee conflict](#x-fee) with finance before the pilot call notes go out.
:::

:::action{id=a-email section=rollout depth=detail owner="Tess Whitlow" due=2026-12-19 state=open refs="ticket:jira:CHK-451@https://larkspur.atlassian.net/browse/CHK-451" ticket-status="In progress" refs-checked=2026-12-10 approved_by="Mara Okafor" approved_on=2026-12-10 status=approved}
Write the offer email and the "your offer has ended" email.
:::

:::action{id=a-trial section=rollout depth=detail owner="Dana Whitlock" due=2026-12-05 state=done approved_by="Mara Okafor" approved_on=2026-12-10 status=approved}
Share the numbers from the three hand-run events.
:::

:::action{id=a-cap refs="ticket:jira:CHK-453@https://larkspur.atlassian.net/browse/CHK-453" ticket-status="To do" refs-checked=2026-12-10 section=rollout depth=detail owner="Priya Rao" due=2027-01-08 state=blocked status=pending}
Decide the per-card limit for [waitlist abuse](#r-bots). Blocked until Paywell confirms it can report a card fingerprint before payment.
:::

:::answer{id=an-pick section=rollout depth=detail cites=d-offer,rq-group,t-offer approved_by="Mara Okafor" approved_on=2026-12-10 status=approved}
**Can someone on the waitlist choose their seat?** No. An offer is for the exact seats that came back. A person who asked for two is only offered two together, and can decline and keep their place if the seats do not suit.
:::

:::note{id=n-refund section=rollout depth=summary tone=warn approved_by="Mara Okafor" approved_on=2026-12-10 status=approved}
A waitlist ticket is refundable like any other. A seat can go round the loop more than once, and each lap costs the organiser a payment fee.
:::
