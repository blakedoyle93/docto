---
title: Checkout redesign
status: researching
created: 2026-12-09
refs-stale-days: 14
ask: Example for the dated figure and doc refs.
sections:
  - id: design
    title: The design
  - id: rules
    title: Rules we inherit
---

:::figure{id=fig-pay section=design src=assets/checkout-frame.png alt="Checkout frame: order form on the left with a Pay button, order summary and hold timer on the right" caption="Pay step, desktop" captured=2026-12-09 url="https://www.figma.com/design/EXAMPLE/Checkout?node-id=12-340" status=approved}
31,75,Pay button
79,50,Hold timer
:::

:::figure{id=fig-old section=design src=assets/checkout-frame.png alt="The same frame as captured in November" caption="Pay step, as it was reviewed" captured=2026-11-01 url="https://www.figma.com/design/EXAMPLE/Checkout?node-id=12-200" status=approved}
:::

:::claim{id=c-timer section=design status=approved refs="github:acme/app#12 notion:https://www.notion.so/acme/Checkout-hold-rules-1a2b3c4d"}
The timer on the right is the seat hold. It must never reach zero while the bank is still approving.
:::

:::claim{id=c-renew section=rules status=approved refs="doc:holds-plan.md#d-renew" doc-hash=9ab27e43-4cd78e9a397fa71c-dd55cdc2 doc-on=2026-12-10}
The Pay step relies on the hold being renewed during bank approval, so it shows no "time is up" state while approval runs.
:::

:::claim{id=c-ttl section=rules status=approved refs="doc:holds-plan.md#c-ttl ticket:linear:ENG-412@https://linear.app/acme/issue/ENG-412" doc-hash=6be5e509-90d7c66fd272fbd0-da217a6b doc-on=2026-12-10}
The timer starts from the hold length the holds plan sets.
:::

:::note{id=n-risk section=rules status=approved refs="doc:holds-plan.md#r-double" doc-hash=87dd2c31-275a1e512379b1a8-dde75c60 doc-on=2026-12-10}
Open risk carried over from the holds plan.
:::

:::note{id=n-gone section=rules status=approved refs="doc:pricing.md#d-fees"}
Fees follow the pricing doc.
:::
