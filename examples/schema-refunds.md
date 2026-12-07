---
title: Refunds get their own table
created: 2026-12-08
repos:
  app: ./schema-refunds
sections:
  - id: why
    title: Why change it
  - id: change
    title: The schema change
  - id: next
    title: Next
---

:::note{id=n-why section=why depth=summary status=pending}
Refunds are a column on `orders` today, so a second refund overwrites the first and finance cannot see who refunded what. This moves each refund to a row of its own. Nothing here is approved yet.
:::

:::claim{id=c-overwrite section=why depth=summary status=pending}
An order can hold one refund. The second one replaces the first, so the history is lost.
:::

:::evidence{id=e-overwrite section=why for=c-overwrite status=pending src="app:db/migrate/20261208_refunds.sql#L13-L14"}
The migration drops the single-refund flag and adds a running total, because the rows now carry the history.
:::

:::schema{id=s-refunds section=change depth=detail caption="Refunds table added, orders tightened" migration="app:db/migrate/20261208_refunds.sql#L2-L14" status=pending}
```schema
+ table refunds
  + id uuid pk
  + order_id uuid fk -> orders.id not null
  + amount_cents int not null default 0
  + reason text null
  + created_at timestamptz not null default now()
table orders
  id uuid pk
  customer_id uuid fk -> customers.id not null
  ~ total int not null was: bigint
  ~ status text not null default 'open' was: text null
  - legacy_flag bool null
  + refunded_cents int not null default 0
table customers
  id uuid pk
  email text not null
```
:::

:::schema{id=s-ledger section=change depth=detail caption="Ledger as it is, no change marked" status=pending}
```schema
table ledger_entries
  id uuid pk
  order_id uuid fk -> orders.id not null
  refund_id uuid fk -> refunds.id null
  amount_cents int not null
table orders
  id uuid pk
table refunds
  id uuid pk
```
:::

:::risk{id=r-total section=next status=pending}
Changing `total` from `bigint` to `int` fails for any order above 2,147,483,647 cents (about 21 million in the shop currency). Check the largest order before running the migration.
:::
