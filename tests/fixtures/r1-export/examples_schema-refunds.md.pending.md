# Refunds get their own table

*Created 2026-12-08.*

## Why change it

*(not reviewed)* Refunds are a column on `orders` today, so a second refund overwrites the first and finance cannot see who refunded what. This moves each refund to a row of its own. Nothing here is approved yet.

*(not reviewed)* An order can hold one refund. The second one replaces the first, so the history is lost.

> The migration drops the single-refund flag and adds a running total, because the rows now carry the history.
>
> Source: app, db/migrate/20261208_refunds.sql, lines 13 to 14. (not reviewed)

## The schema change

**Refunds table added, orders tightened (not reviewed)**

refunds (added)

| Column | Type | Notes | Change |
| --- | --- | --- | --- |
| id | uuid | pk | added |
| order_id | uuid | fk to orders.id, not null | added |
| amount_cents | int | not null, default 0 | added |
| reason | text | null | added |
| created_at | timestamptz | not null, default now() | added |

orders

| Column | Type | Notes | Change |
| --- | --- | --- | --- |
| id | uuid | pk |   |
| customer_id | uuid | fk to customers.id, not null |   |
| total | int | not null | changed, was bigint not null |
| status | text | not null, default 'open' | changed, was text null |
| legacy_flag | bool | null | removed |
| refunded_cents | int | not null, default 0 | added |

customers

| Column | Type | Notes | Change |
| --- | --- | --- | --- |
| id | uuid | pk |   |
| email | text | not null |   |

**Ledger as it is, no change marked (not reviewed)**

ledger_entries

| Column | Type | Notes | Change |
| --- | --- | --- | --- |
| id | uuid | pk |   |
| order_id | uuid | fk to orders.id, not null |   |
| refund_id | uuid | fk to refunds.id, null |   |
| amount_cents | int | not null |   |

orders

| Column | Type | Notes | Change |
| --- | --- | --- | --- |
| id | uuid | pk |   |

refunds

| Column | Type | Notes | Change |
| --- | --- | --- | --- |
| id | uuid | pk |   |

## Next

**Risk (not reviewed):** Changing `total` from `bigint` to `int` fails for any order above 2,147,483,647 cents (about 21 million in the shop currency). Check the largest order before running the migration.
