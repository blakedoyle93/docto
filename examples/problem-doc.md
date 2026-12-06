---
title: Paid orders that lose their seats
created: 2026-12-04
sections:
  - id: problem
    title: The problem
  - id: impact
    title: How big is it
  - id: options
    title: Options
  - id: next
    title: Next
---

:::problem{id=p-seats section=problem audience=po,eng,vis depth=summary source=slack url=https://harbourarts.slack.com/archives/C04SUPPORT/p1764666000000100 from="Dana Whitlock, Harbour Arts" date=2026-12-02 status=approved}
Third time this month: a buyer paid for four seats, got the confirmation email, and at the door the seats belonged to someone else. We refunded them and comped the night, but I can't keep doing this. Their bank took a while to approve the payment and by then the seats had gone back on sale.

- [ ] Who is affected: every organiser, or only reserved seating?
- [ ] How many paid orders lost their seats in the last 8 weeks?
- [ ] Which banks are slow, and how slow?
:::

:::claim{id=c-window section=problem audience=po,eng,vis depth=summary status=approved refs="ticket:linear:ENG-412@https://linear.app/harbour/issue/ENG-412/paid-order-lost-its-seats github:harbour/checkout#231" ticket-status="In progress"}
A seat hold lasts 10 minutes. A bank's extra approval step can take up to 15. When approval lands after the hold ends, the payment succeeds and the seats are already back on sale.
:::

:::flow{id=f-checkout section=problem audience=po,eng,vis depth=summary caption="One checkout where the bank is slow: press Play to walk it" status=approved}
```flow
flowchart LR
  B[Buyer] -->|picks 4 seats| C[Checkout]
  C -->|holds them for 10 min| I[Seat inventory]
  C -->|asks to pay| P[Paywell]
  P -->|asks the bank to approve| K[Buyer's bank]
  P -->|approved, up to 15 min later| C
  C -->|tries to confirm| R{Hold still alive?}
  R -->|no: already resold| I
  B kind=person
  C kind=service
  I kind=database
  P kind=external
  K kind=external
  link C c-window
```
:::

:::evidence{id=e-window-guide section=problem audience=po,eng,vis depth=detail for=c-window src="Paywell SCA timing guide" status=approved}
The guide tells integrators to treat a strong customer authentication challenge as open for up to fifteen minutes: the buyer may have to find their phone, open the banking app, wait for a push notification and approve it there, and some banks retry the prompt twice before giving up. Our hold timer was set years before that step existed and was never revisited.
:::

:::evidence{id=evidence-problem-1 section=problem audience=po,eng,vis depth=summary for=c-window src="checkout config" status=approved}
HOLD_TTL_SECONDS=600. The payment provider's guide gives 15 minutes as the longest approval wait.
:::

:::figure{id=fig-checkout section=problem audience=po,eng,vis depth=detail src=assets/f9811cac526648a4.png alt="Checkout screen with the hold timer at zero while the bank approval is still pending" caption="What the buyer sees when the hold runs out mid-payment (placeholder image, 2 by 2 pixels)" status=approved}
25,25,Hold timer: already at 0:00
75,75,Pay button: still live, the bank is still approving
:::

:::impact{id=i-orders section=impact audience=po,eng,vis depth=summary who="Paid orders that lost their seats" count=214 of=9120 unit="orders in 8 weeks" source="Orders export, 7 Oct to 1 Dec" confidence=5 status=approved}
:::

:::impact{id=i-orgs section=impact audience=po,eng,vis depth=summary who="Organisers hit at least once" count=37 of=412 unit=organisers source="Same export, grouped by organiser" confidence=4 status=approved}
:::

:::impact{id=i-refunds section=impact audience=po,eng,vis depth=summary who="Refunded by hand" count=18460 unit=GBP source="Support estimate from refund tickets" confidence=2 status=approved}
Excludes comped tickets.
:::

:::chart{id=ch-weeks section=impact audience=po,eng,vis depth=summary kind=bar x=week y=orders unit="paid orders without seats" compare=tickets compare-label="Refund tickets that week" source=i-orders caption="Paid orders that lost their seats, per week" status=approved}
```csv
week,orders,tickets
7 Oct,14,2
14 Oct,16,2
21 Oct,15,2
28 Oct,19,3
4 Nov,33,4
11 Nov,38,4
18 Nov,41,5
25 Nov,38,4
```
```annotations
4 Nov | Winter season goes on sale: most of it is reserved seating
```
:::

:::claim{id=c-support section=impact audience=po,eng,vis depth=detail status=approved}
Support believed about three paid orders a week lost their seats.
:::

:::evidence{id=evidence-impact-1 section=impact audience=po,eng,vis depth=detail for=c-support src="Refund tickets, Oct and Nov" status=approved}
26 tickets in 8 weeks mention a paid order with no seats.
:::

:::conflict{id=x-count section=impact audience=po,eng,vis depth=detail between=c-support,i-orders status=approved resolved=explained note="Both are right: only about one buyer in nine writes in, the rest just get a refund at the door."}
Support counted about three a week from tickets. The orders export shows 27 a week.
:::

:::options{id=o-fix section=options audience=po,eng,vis depth=summary chosen=B caption="Three ways to stop a paid order losing its seats" status=approved}
criteria: Effort | Risk | Undo
A | Make every hold 20 minutes | 1 day | Seats sit unsold for longer | Easy: one setting | decision=d-longer
B | Renew the hold when bank approval starts | 4 days | Low: only slow payments get longer | Easy: a flag | decision=d-renew
C | Take payment only after seats are confirmed | 3 weeks | High: changes the payment flow | Hard
:::

:::decision{id=d-longer section=options audience=po,eng,vis depth=detail date=2026-12-03 decided_by="Mara Okafor" state=rejected source=meeting status=approved}
Do not stretch every hold to 20 minutes: it keeps seats off sale for buyers who walked away.
:::

:::decision{id=d-renew section=options audience=po,eng,vis depth=detail date=2026-12-03 decided_by="Mara Okafor" state=proposed source=verbal status=approved}
Renew the hold once, by 10 minutes, when the bank approval step starts.
:::

:::risk{id=r-abuse section=next audience=po,eng,vis depth=detail status=approved}
A renewed hold could be used to sit on seats: allow one renewal per order.
:::

:::goal{id=g-zero section=next audience=po,eng,vis depth=summary status=approved}
No paid order loses its seats. Measure it weekly from the same orders export.
:::
