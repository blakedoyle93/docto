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

:::problem{id=p-seats section=problem audience=po,eng,vis depth=summary source=slack url=https://harbourarts.slack.com/archives/C04SUPPORT/p1764666000000100 from="Dana Whitlock, Harbour Arts" date=2026-12-02 status=pending}
Third time this month: a buyer paid for four seats, got the confirmation email, and at the door the seats belonged to someone else. We refunded them and comped the night, but I can't keep doing this. Their bank took a while to approve the payment and by then the seats had gone back on sale.

- [ ] Who is affected: every organiser, or only reserved seating?
- [ ] How many paid orders lost their seats in the last 8 weeks?
- [ ] Which banks are slow, and how slow?
:::

:::claim{id=c-window section=problem audience=po,eng,vis depth=summary status=pending}
A seat hold lasts 10 minutes. A bank's extra approval step can take up to 15. When approval lands after the hold ends, the payment succeeds and the seats are already back on sale.
:::

:::flow{id=f-checkout section=problem audience=po,eng,vis depth=summary caption="One checkout where the bank is slow: press Play to walk it" status=pending}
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

:::evidence{id=evidence-problem-1 section=problem audience=po,eng,vis depth=summary for=c-window src="checkout config" status=pending}
HOLD_TTL_SECONDS=600. The payment provider's guide gives 15 minutes as the longest approval wait.
:::

:::impact{id=i-orders section=impact audience=po,eng,vis depth=summary who="Paid orders that lost their seats" count=214 of=9120 unit="orders in 8 weeks" source="Orders export, 7 Oct to 1 Dec" confidence=5 status=pending}
:::

:::impact{id=i-orgs section=impact audience=po,eng,vis depth=summary who="Organisers hit at least once" count=37 of=412 unit=organisers source="Same export, grouped by organiser" confidence=4 status=pending}
:::

:::impact{id=i-refunds section=impact audience=po,eng,vis depth=summary who="Refunded by hand" count=18460 unit=GBP source="Support estimate from refund tickets" confidence=2 status=pending}
Excludes comped tickets.
:::

:::chart{id=ch-weeks section=impact audience=po,eng,vis depth=summary kind=bar x=week y=orders unit="paid orders without seats" compare=tickets compare-label="Refund tickets that week" source=i-orders caption="Paid orders that lost their seats, per week" status=pending}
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

:::options{id=o-fix section=options audience=po,eng,vis depth=summary chosen=B caption="Three ways to stop a paid order losing its seats" status=pending}
criteria: Effort | Risk | Undo
A | Make every hold 20 minutes | 1 day | Seats sit unsold for longer | Easy: one setting
B | Renew the hold when bank approval starts | 4 days | Low: only slow payments get longer | Easy: a flag | decision=d-renew
C | Take payment only after seats are confirmed | 3 weeks | High: changes the payment flow | Hard
:::

:::decision{id=d-renew section=options audience=po,eng,vis depth=detail date=2026-12-03 decided_by="Mara Okafor" state=proposed source=verbal status=pending}
Renew the hold once, by 10 minutes, when the bank approval step starts.
:::

:::goal{id=g-zero section=next audience=po,eng,vis depth=summary status=pending}
No paid order loses its seats. Measure it weekly from the same orders export.
:::
