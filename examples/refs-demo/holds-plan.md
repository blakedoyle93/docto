---
title: Seat holds plan
status: decided
created: 2026-12-01
sections:
  - id: decisions
    title: Decisions
  - id: limits
    title: Limits
---

:::decision{id=d-renew section=decisions date=2026-12-01 decided_by="Dana" source=meeting status=approved}
Renew the seat hold when bank approval starts, once, for 15 minutes.

A second renewal is not allowed: the seats go back on sale.
:::

:::claim{id=c-ttl section=limits status=approved refs="github:acme/checkout#412"}
The hold lasts 12 minutes from the moment seats are picked.
:::

:::risk{id=r-double section=limits status=pending}
Two tabs can each renew the same hold, which doubles the wait for everyone else.
:::
