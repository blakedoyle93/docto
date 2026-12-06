---
title: Paid, but no seats
status: decided
created: 2026-12-02
shared: 2026-12-03
sections:
  - id: problem
    title: The problem
  - id: options
    title: Options
  - id: rollout
    title: Rollout
  - id: decisions
    title: Decisions
---

:::summary{id=sum-problem-1 section=problem audience=po depth=summary lens=po status=approved}
Some customers pay and still lose their seats, because the seat hold runs out while the bank is approving the payment. We renew the hold when approval starts.
:::

:::summary{id=sum-problem-2 section=problem audience=eng depth=summary lens=eng status=approved}
The seat hold TTL is shorter than the worst-case SCA approval window. Renew the hold on the payment-state change, behind a flag.
:::

:::claim{id=c-orders section=problem audience=po,eng,vis depth=summary status=approved}
214 orders were paid but lost their seats in the week of 27 Oct.
:::

:::evidence{id=evidence-problem-1 section=problem audience=po,eng,vis depth=summary for=c-orders src="orders snapshot, 2 Dec" status=approved}
214 of 9,880 paid orders had no seat row.
:::

:::claim{id=c-hold section=problem audience=po,eng,vis depth=detail status=approved}
A seat hold lasts 10 minutes from the moment checkout opens.
:::

:::evidence{id=evidence-problem-2 section=problem audience=po,eng,vis depth=detail for=c-hold src="checkout config" status=approved}
HOLD_TTL_SECONDS=600
:::

:::claim{id=c-bank section=problem audience=po,eng,vis depth=detail status=approved}
Bank approval can take up to 15 minutes.
:::

:::evidence{id=evidence-problem-3 section=problem audience=po,eng,vis depth=detail for=c-bank src="Paywell SCA timing guide" status=approved}
Treat approval as taking up to 15 minutes.
:::

:::conflict{id=x-window section=problem audience=po,eng,vis depth=detail between=c-hold,c-bank status=approved}
The hold runs out before a slow bank approval can finish, so a paid order can lose its seats.
:::

:::claim{id=c-pilot section=rollout audience=po,eng,vis depth=summary status=approved}
Pilot with Fernhill and two other volunteer organisers.
:::

:::evidence{id=evidence-rollout-1 section=rollout audience=po,eng,vis depth=summary for=c-pilot src="rollout notes" status=approved}
Three organisers volunteered.
:::

:::decision{id=d-option-b section=options audience=po,eng,vis depth=summary date=2026-12-02 decided_by="Mara Okafor" source=meeting status=approved}
Renew the hold by 10 minutes when bank approval starts (option B).
:::

:::evidence{id=evidence-options-1 section=options audience=po,eng,vis depth=detail for=d-option-b src="options table" status=approved}
Option B is the smallest change that covers the approval window for most banks.
:::

:::decision{id=d-fifteen section=options audience=po,eng,vis depth=detail date=2026-12-05 decided_by="Priya Rao" state=made source=slack url=https://larkspur.slack.com/archives/C04CHECKOUT/p1764900000 supersedes=d-option-b status=approved}
Renew the hold by 15 minutes, not 10: [bank approval](#c-bank) can take that long.
:::

:::evidence{id=evidence-options-2 section=options audience=po,eng,vis depth=detail for=d-fifteen src="Paywell SCA timing guide" status=approved}
Recommends keeping inventory reserved for up to 15 minutes.
:::

:::decision{id=d-flag section=decisions audience=po,eng,vis depth=detail date=2026-12-04 decided_by="Priya Rao" state=made source=ticket url=https://larkspur.atlassian.net/browse/CHK-431 status=approved}
Build option B behind the flag hold_renew_on_sca.
:::

:::decision{id=d-capture section=decisions audience=po,eng,vis depth=detail date=2026-12-05 decided_by="Jonas Brandt" state=rejected source=email status=approved}
Capturing the payment later (option C) is out: it needs a card-scheme review we have no time for.
:::

:::decision{id=d-reason section=decisions audience=po,eng,vis depth=detail date=2026-12-05 decided_by="Tess Whitlow" state=made source=verbal status=approved}
Show the expiry reason beside the Seats: released pill, in the same release.
:::

:::decision{id=d-monday section=decisions audience=po,eng,vis depth=detail date=2026-12-06 decided_by="Jonas Brandt" state=made source=notion url=https://www.notion.so/larkspur/Checkout-roadmap-1a2b3c status=approved}
The pilot starts Monday with Fernhill first.
:::

:::decision{id=d-five section=decisions audience=po,eng,vis depth=detail date=2026-12-06 decided_by="Mara Okafor" state=made source=slack url=https://larkspur.slack.com/archives/C04CHECKOUT/p1764990000 status=approved}
Pilot with five organisers, replacing [the three-organiser pilot](#c-pilot).
:::

:::decision{id=d-quarter section=decisions audience=po,eng,vis depth=detail date=2026-12-06 decided_by="Mara Okafor" state=proposed source=meeting status=approved}
After the pilot, go to 25% of organisers, then everyone, one week apart.
:::
