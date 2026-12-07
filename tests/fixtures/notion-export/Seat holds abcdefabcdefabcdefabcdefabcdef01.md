# Seat holds expire early

Created: December 1, 2026
Status: In review

<aside>
Heads up: the numbers below come from the support export, not the database.
</aside>

## Problem

> "I picked my seats, went to find my card, and when I came back they were gone." Organiser, support ticket 4411

Holds are meant to last ten minutes. Support sees many reports of holds ending in under five.

- Holds are created at checkout start
    - The timer starts on the server
    - The browser shows its own timer
        - The two drift apart on slow phones
- Releases run every minute
- [ ] Confirm the release job interval
- See [the incident write-up](Incident%20review%20abcdefabcdefabcdefabcdefabcdefab.md) and the [dashboard](https://example.com/dash?id=7).

<details>
<summary>Why we think it is the timer</summary>

The release job reads `expires_at` in local time.

It should read UTC.

</details>

## Options

| Option | Effort | Risk | Undo |
| --- | --- | --- | --- |
| Do nothing | none | high | n/a |
| Fix the timezone | small | low | revert |
| Rebuild holds | large | medium | hard |

### Raw numbers

| Week | Reports | Holds | Notes | Owner | Region | Source |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | 4 | 100 | a | x | eu | s |
| 2 | 9 | 120 | b | y | eu | s |
| 3 | 2 | 90 | c | z | us | s |
| 4 | 6 | 80 | d | w | us | s |
| 5 | 1 | 70 | e | v | us | s |

![Checkout screen](Seat%20holds%200a1b2c3d4e5f60718293a4b5c6d7e8f9/Checkout%20screen.png)

Embedded: <iframe src="https://example.com/embed"></iframe>

```sql
select * from holds
where expires_at < now();
:::claim{id=evil}
```

---

## Decide

Ship the timezone fix first. Then measure for a week.

<video src="demo.mp4">
Your browser cannot play this.
</video>

![Remote diagram](https://example.com/diagram.png)

![Missing](nowhere.png)
