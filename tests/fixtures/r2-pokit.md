---
title: Seat holds during payment
ask: Should a held seat stay held while the bank answers?
sections:
  - id: a
    title: Problem
  - id: b
    title: Plan
---

:::claim{id=c1 section=a status=approved}
Buyers lose their seat when the bank takes longer than ten minutes to answer.
:::

:::assumption{id=s1 section=a status=pending}
Buyers pay within ten minutes in nearly every case.
:::

:::requirement{id=q1 section=b priority=must status=pending}
A held seat stays held while the bank answers.
:::

:::requirement{id=q2 section=b priority=should state=met status=approved}
The buyer sees how long the hold has left.
:::

:::action{id=x1 section=b owner="Sam, support" due=2026-12-14 state=blocked status=pending}
Ask support how often the bank timeout shows up in tickets.
:::

:::action{id=x2 section=b status=pending}
Pull last month's payment latency from the dashboard.
:::

:::answer{id=an1 section=b cites=c1 status=approved}
Yes: keep the seat held until the bank answers or 20 minutes pass.
:::
