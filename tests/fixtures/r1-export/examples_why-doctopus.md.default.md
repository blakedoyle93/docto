# Why Doctopus

*Status: researching. Created 2026-12-09.*

## The problem

Doctopus is "a Claude artifact and Notion had a baby, on steroids" (Blake). It keeps one feature's research on a calm, structured page, draws it with flows that play, mocks that click and charts, and adds what technical readers need: every statement is a typed record with a source, and nothing counts as settled until a person approves it.

A doc is only the start. Decisions keep being made after it, in Slack threads, tickets, Notion or out loud, and the doc is read back later to learn why.

> "After it, tickets are made and work starts, and further decisions get made as questions come up. They live in Slack threads, tickets, Notion, or were verbal."
>
> Source: docs/research/12-product-engineer-workflow.md

Team docs go stale, and a stale doc stops being trusted. The only fix people praise is an owner and an expiry date.

> "Docs become stale and untrusted." and "Each page has an owner, a contact, and an expiry date." Hacker News thread, 187 points.
>
> Source: [news.ycombinator.com/item](https://news.ycombinator.com/item?id=30371723)

> "The biggest problem about knowledge management is that it gets stale pretty fast." Hacker News thread, 165 points.
>
> Source: [news.ycombinator.com/item](https://news.ycombinator.com/item?id=28670838)

Most readers open a long doc for one answer and leave once they have it. Nobody has measured this for our docs yet.

## What each parent gets right

Notion sets the bar for a calm page. A comment thread sits in the right margin beside the phrase it is about, and resolve shows only on hover.

> Notion margin thread, viewed for the comments benchmark (docs/research/2026-12-09-ux-benchmark/comments-review.md).
>
> Source: [mobbin.com/screens/8b8ab65e-65fe-404a-8a35-53cef6673d17](https://mobbin.com/screens/8b8ab65e-65fe-404a-8a35-53cef6673d17)

Notion also has an answer to stale pages: a wiki page can be verified, and its owner is mailed when the verification runs out. Outside wikis that is on the Business and Enterprise plans only.

> Notion help, wikis and verified pages, read 2026-12-09 for docs/research/2026-12-09-ux-benchmark/loved-features-and-integrations.md.
>
> Source: [notion.com/help/wikis-and-verified-pages](https://www.notion.com/help/wikis-and-verified-pages)

The artifact half is the target, not a finding. What Doctopus wants from that parent is visuals a reader can poke: a flow that plays, a mock that clicks, a chart that fits a phone. The research so far measures Notion and other doc tools. It has not measured artifacts, so this doc makes no claim about where they fall short.

## What Doctopus adds

Every statement is a typed record: a claim, its evidence, a decision, a risk. A new or changed record is pending until a person approves it.

> "Your writes are pending. A new or changed record is pending. Editing an approved record's content sends it back to pending."
>
> Source: skills/doctopus/SKILL.md

There is one view. It shows the shortest, most visual version of each section, and detail folds out next to what it explains. The sources under these claims are folded that way.

> "One simple view shows the shortest, most visual version of each section, with detail folding out next to what it explains."
>
> Source: docs/PLAN.md, Outcome

A reader highlights text to comment on it, or to ask for simpler wording or more detail. The ask is anchored to that spot.

> An ask with no text of its own is shown as "Asked for simpler wording" or "Asked for more detail" on its card.
>
> Source: src/ask-client.ts

**Try it: highlight a sentence and ask for simpler wording**

1. Reading (opens here)
2. You highlighted
3. Asked

The doc is a plain Markdown file in git, and the built page is one HTML file that opens from disk. Owning your files is the loudest praise in the threads read.

> "If you can't get your data out you can't leave." Hacker News thread, 1,952 points.
>
> Source: [news.ycombinator.com/item](https://news.ycombinator.com/item?id=43378239)

> Row 12, offline: "A built page works from disk with fonts embedded."
>
> Source: docs/research/2026-12-07-notion-pain-points.md

## How a review works

**A review, start to finish. Press Play**

1. Reader highlights text → Comment on the record: comments or asks
2. Author records a walkthrough → Plan: what I noticed, what I'd change: agent only reads
3. Comment on the record → Agent edits the doc: agent edits
4. Plan: what I noticed, what I'd change → Agent edits the doc: Go ahead
5. Agent edits the doc → Pending records: every edit lands pending
6. Pending records → Approved, with name and date: a person approves

A recording gets a plan back before anything changes. The agent's turn on a recording is read-only, and it edits only after the author presses Go ahead.

> A recording's turn is given only the docto tools that read. The write tools are denied in code.
>
> Source: src/runner.ts

> The reply is a plan shown whole, with one Go ahead under it.
>
> Source: docs/briefs/u5-recording-reply.md

Approving stays a person's act. An agent cannot approve unless the person started the server with that permission, and resolving a comment never approves anything.

> "Approving is the person's word. The server refuses approve unless it was started with --allow-approve." Also: "Resolving never approves."
>
> Source: skills/doctopus/SKILL.md

## Proof

Notion keeps page history for 7 days on Free, 30 on Plus and 90 on Business. A Doctopus doc is a file in git, so its history has no limit.

> Notion help, read 2026-12-07 for docs/research/2026-12-07-notion-pain-points.md, row 8. Enterprise keeps any length.
>
> Source: [notion.com/help/duplicate-delete-and-restore-content](https://www.notion.com/help/duplicate-delete-and-restore-content)

**Days of page history Notion keeps, by plan**

| plan | days (days) |
| --- | --- |
| Free | 7 |
| Plus | 30 |
| Business | 90 |

- Business: Enterprise keeps any length. A file in git keeps every version on any plan

Source: Notion keeps page history for 7 days on Free, 30 on Plus and 90 on Business. A Doctopus doc is a file in git, so its history has no limit.

Where the two were compared, a file plus a built page wins on history, review and drawings.

| | Notion | Doctopus |
|---|---|---|
| History | 7 to 90 days by plan | Every version, in git |
| Suggested edits | Text, to-do, heading and list blocks only | Any record: an edit lands pending |
| Charts | Five types, one chart on the free plan | Bar, line, dot, stacked and area, and a bar can state its sample size |
| Offline | Page by page, device by device | The built page opens from disk |

> Rows 3, 8 and 12. The offline row is second-hand: a review quoting Notion's limits, because Notion's own offline help page did not load.
>
> Source: docs/research/2026-12-07-notion-pain-points.md

> Suggestions are limited to text, to-do, heading and list blocks, read for docs/research/2026-12-09-ux-benchmark/comments-review.md.
>
> Source: [notion.com/help/suggested-edits](https://www.notion.com/help/suggested-edits)

> Five chart types (vertical bar, horizontal bar, line, donut, number). The free plan "can create one chart".
>
> Source: [notion.com/help/charts](https://www.notion.com/help/charts)

## Decision

**Where one feature's research should live**

| Option | History | Review of a change | Drawings |
| --- | --- | --- | --- |
| A: Do nothing: Slack, tickets and memory | None | None | None |
| B: A Notion page | 7 to 90 days by plan | Suggestions on four block types | Five chart types |
| **C: A Doctopus doc (chosen)** | Every version, in git | Pending until a person approves | Flows, mocks and charts |

**Decision:** Build Doctopus to feel like "a Claude artifact and Notion had a baby, on steroids": Notion's calm structured page, an artifact's live visuals, and more power than either for technical readers. A component that only matches Notion is not done.

Decided by Blake on 2026-12-08. Source: verbal.

**Risk:** Writing still feels better in Notion. The 7 Dec research found Doctopus worse on small editor comforts such as a slash menu, drag and paste (docs/research/2026-12-07-notion-pain-points.md, row 14).

**Risk:** The artifact side of the thesis rests on Blake's judgement. No research file compares Doctopus with artifacts yet.
