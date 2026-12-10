# Seat holds plan

*Status: decided. Created 2026-12-01.*

## Decisions

**Decision:** Renew the seat hold when bank approval starts, once, for 15 minutes.

A second renewal is not allowed: the seats go back on sale.

Decided by Dana on 2026-12-01. Source: meeting.

## Limits

The hold lasts 12 minutes from the moment seats are picked.

Links: [GitHub acme/checkout#412](https://github.com/acme/checkout/issues/412)

**Risk (not reviewed):** Two tabs can each renew the same hold, which doubles the wait for everyone else.
