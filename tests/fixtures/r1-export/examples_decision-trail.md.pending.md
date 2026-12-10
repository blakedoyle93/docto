# Paid, but no seats

*Status: decided. Created 2026-12-02. Shared 2026-12-03.*

## The problem

Some customers pay and still lose their seats, because the seat hold runs out while the bank is approving the payment. We renew the hold when approval starts.

The seat hold TTL is shorter than the worst-case SCA approval window. Renew the hold on the payment-state change, behind a flag.

214 orders were paid but lost their seats in the week of 27 Oct.

> 214 of 9,880 paid orders had no seat row.
>
> Source: orders snapshot, 2 Dec

A seat hold lasts 10 minutes from the moment checkout opens.

> HOLD_TTL_SECONDS=600
>
> Source: checkout config

Bank approval can take up to 15 minutes.

> Treat approval as taking up to 15 minutes.
>
> Source: Paywell SCA timing guide

**Conflict (open):** The hold runs out before a slow bank approval can finish, so a paid order can lose its seats.

Between: "A seat hold lasts 10 minutes from the moment checkout opens." and "Bank approval can take up to 15 minutes.".

## Options

**Decision (superseded):** Renew the hold by 10 minutes when bank approval starts (option B).

Decided by Mara Okafor on 2026-12-02. Source: meeting. Replaced by: Renew the hold by 15 minutes, not 10: bank approval can take that long..

> Option B is the smallest change that covers the approval window for most banks.
>
> Source: options table

**Decision:** Renew the hold by 15 minutes, not 10: [bank approval](#c-bank) can take that long.

Decided by Priya Rao on 2026-12-05. Source: [slack](https://larkspur.slack.com/archives/C04CHECKOUT/p1764900000). Replaces: Renew the hold by 10 minutes when bank approval starts (option B)..

> Recommends keeping inventory reserved for up to 15 minutes.
>
> Source: Paywell SCA timing guide

## Rollout

Pilot with Fernhill and two other volunteer organisers.

> Three organisers volunteered.
>
> Source: rollout notes

## Decisions

**Decision:** Build option B behind the flag hold_renew_on_sca.

Decided by Priya Rao on 2026-12-04. Source: [ticket](https://larkspur.atlassian.net/browse/CHK-431).

**Decision (rejected):** Capturing the payment later (option C) is out: it needs a card-scheme review we have no time for.

Rejected by Jonas Brandt on 2026-12-05. Source: email.

**Decision:** Show the expiry reason beside the Seats: released pill, in the same release.

Decided by Tess Whitlow on 2026-12-05. Source: verbal.

**Decision:** The pilot starts Monday with Fernhill first.

Decided by Jonas Brandt on 2026-12-06. Source: [notion](https://www.notion.so/larkspur/Checkout-roadmap-1a2b3c).

**Decision:** Pilot with five organisers, replacing [the three-organiser pilot](#c-pilot).

Decided by Mara Okafor on 2026-12-06. Source: [slack](https://larkspur.slack.com/archives/C04CHECKOUT/p1764990000).

**Decision (proposed):** After the pilot, go to 25% of organisers, then everyone, one week apart.

Proposed by Mara Okafor on 2026-12-06. Source: meeting.
