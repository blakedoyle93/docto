---
title: Seat holds expire early
created: 2026-11-01
sections:
  - id: problem
    title: Problem
  - id: decide
    title: Decide
---

:::note{id=n-context section=problem status=approved approved_by="Dana" approved_on=2026-12-02}
Buyers at checkout lose their seat while the bank answers. Support sees it every Friday.
:::

:::claim{id=c-window section=problem status=pending}
Buyers lose their seat when the bank takes longer than ten minutes.
:::

:::evidence{id=e-logs section=problem for=c-window src="https://example.com/logs" status=pending}
212 of 5,400 orders a week time out at the bank.
:::

:::risk{id=r-fraud section=decide status=pending}
A longer hold lets scalpers park seats.
:::

:::decision{id=d-fifteen section=decide by="Dana" date=2026-12-01 source=meeting status=pending}
Extend the hold to 15 minutes.
:::
