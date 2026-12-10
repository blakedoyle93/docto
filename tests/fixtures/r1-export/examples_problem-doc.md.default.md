# Paid orders that lose their seats

*Created 2026-12-04.*

## The problem

> Third time this month: a buyer paid for four seats, got the confirmation email, and at the door the seats belonged to someone else. We refunded them and comped the night, but I can't keep doing this. Their bank took a while to approve the payment and by then the seats had gone back on sale.
>
> Dana Whitlock, Harbour Arts, 2026-12-02, [slack](https://harbourarts.slack.com/archives/C04SUPPORT/p1764666000000100)

- [ ] Who is affected: every organiser, or only reserved seating?
- [ ] How many paid orders lost their seats in the last 8 weeks?
- [ ] Which banks are slow, and how slow?

A seat hold lasts 10 minutes. A bank's extra approval step can take up to 15. When approval lands after the hold ends, the payment succeeds and the seats are already back on sale.

Links: [Linear ENG-412 (In progress)](https://linear.app/harbour/issue/ENG-412/paid-order-lost-its-seats), [GitHub harbour/checkout#231](https://github.com/harbour/checkout/issues/231)

**One checkout where the bank is slow: press Play to walk it**

1. Buyer → Checkout: picks 4 seats
2. Checkout → Seat inventory: holds them for 10 min
3. Checkout → Paywell: asks to pay
4. Paywell → Buyer's bank: asks the bank to approve
5. Paywell → Checkout: approved, up to 15 min later
6. Checkout → Hold still alive?: tries to confirm
7. Hold still alive? → Seat inventory: no: already resold

> The guide tells integrators to treat a strong customer authentication challenge as open for up to fifteen minutes: the buyer may have to find their phone, open the banking app, wait for a push notification and approve it there, and some banks retry the prompt twice before giving up. Our hold timer was set years before that step existed and was never revisited.
>
> Source: Paywell SCA timing guide

> HOLD_TTL_SECONDS=600. The payment provider's guide gives 15 minutes as the longest approval wait.
>
> Source: checkout config

**What the buyer sees when the hold runs out mid-payment (placeholder image, 2 by 2 pixels)** (image file: `assets/f9811cac526648a4.png`)

1. Hold timer: already at 0:00
2. Pay button: still live, the bank is still approving

## How big is it

**214 of 9,120 orders in 8 weeks.** Paid orders that lost their seats. Source: Orders export, 7 Oct to 1 Dec. Confidence 5 of 5.

**37 of 412 organisers.** Organisers hit at least once. Source: Same export, grouped by organiser. Confidence 4 of 5.

**18,460 GBP.** Refunded by hand. Source: Support estimate from refund tickets. Confidence 2 of 5.

Excludes comped tickets.

**Paid orders that lost their seats, per week**

| week | orders (paid orders without seats) | Refund tickets that week |
| --- | --- | --- |
| 7 Oct | 14 | 2 |
| 14 Oct | 16 | 2 |
| 21 Oct | 15 | 2 |
| 28 Oct | 19 | 3 |
| 4 Nov | 33 | 4 |
| 11 Nov | 38 | 4 |
| 18 Nov | 41 | 5 |
| 25 Nov | 38 | 4 |

- 4 Nov: Winter season goes on sale: most of it is reserved seating

Source: Paid orders that lost their seats: 214 of 9,120 orders in 8 weeks

Support believed about three paid orders a week lost their seats.

> 26 tickets in 8 weeks mention a paid order with no seats.
>
> Source: Refund tickets, Oct and Nov

**Conflict (explained):** Support counted about three a week from tickets. The orders export shows 27 a week.

Between: "Support believed about three paid orders a week lost their seats." and "Paid orders that lost their seats: 214 of 9,120 orders in 8 weeks".

How it stands: Both are right: only about one buyer in nine writes in, the rest just get a refund at the door.

## Options

**Three ways to stop a paid order losing its seats**

| Option | Effort | Risk | Undo |
| --- | --- | --- | --- |
| A: Make every hold 20 minutes | 1 day | Seats sit unsold for longer | Easy: one setting |
| **B: Renew the hold when bank approval starts (chosen)** | 4 days | Low: only slow payments get longer | Easy: a flag |
| C: Take payment only after seats are confirmed | 3 weeks | High: changes the payment flow | Hard |

**Decision (rejected):** Do not stretch every hold to 20 minutes: it keeps seats off sale for buyers who walked away.

Rejected by Mara Okafor on 2026-12-03. Source: meeting.

**Decision (proposed):** Renew the hold once, by 10 minutes, when the bank approval step starts.

Proposed by Mara Okafor on 2026-12-03. Source: verbal.

## Next

**Risk:** A renewed hold could be used to sit on seats: allow one renewal per order.

**Goal:** No paid order loses its seats. Measure it weekly from the same orders export.
