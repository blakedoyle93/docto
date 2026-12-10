---
title: Why Doctopus
status: researching
created: 2026-12-09
verified_by: Sam
verified_on: 2026-12-09
review_by: 2027-03-09
sections:
  - id: problem
    title: The problem
  - id: parents
    title: What each parent gets right
  - id: adds
    title: What Doctopus adds
  - id: review
    title: How a review works
  - id: proof
    title: Proof
  - id: decision
    title: Decision
---

:::summary{id=sum-why section=problem depth=summary status=pending}
Doctopus is "a Claude artifact and Notion had a baby, on steroids" (Blake). It keeps one feature's research on a calm, structured page, draws it with flows that play, mocks that click and charts, and adds what technical readers need: every statement is a typed record with a source, and nothing counts as settled until a person approves it.
:::

:::claim{id=c-scattered section=problem depth=summary status=pending}
A doc is only the start. Decisions keep being made after it, in Slack threads, tickets, Notion or out loud, and the doc is read back later to learn why.
:::

:::evidence{id=e-scattered section=problem depth=detail for=c-scattered src=docs/research/12-product-engineer-workflow.md status=pending}
"After it, tickets are made and work starts, and further decisions get made as questions come up. They live in Slack threads, tickets, Notion, or were verbal."
:::

:::claim{id=c-stale section=problem depth=summary status=pending}
Team docs go stale, and a stale doc stops being trusted. The only fix people praise is an owner and an expiry date.
:::

:::evidence{id=e-stale-1 section=problem depth=detail for=c-stale src="https://news.ycombinator.com/item?id=30371723" status=pending}
"Docs become stale and untrusted." and "Each page has an owner, a contact, and an expiry date." Hacker News thread, 187 points.
:::

:::evidence{id=e-stale-2 section=problem depth=detail for=c-stale src="https://news.ycombinator.com/item?id=28670838" status=pending}
"The biggest problem about knowledge management is that it gets stale pretty fast." Hacker News thread, 165 points.
:::

:::claim{id=c-skim section=problem depth=detail status=pending}
Most readers open a long doc for one answer and leave once they have it. Nobody has measured this for our docs yet.
:::

:::claim{id=c-notion-margin section=parents depth=summary status=pending}
Notion sets the bar for a calm page. A comment thread sits in the right margin beside the phrase it is about, and resolve shows only on hover.
:::

:::evidence{id=e-notion-margin section=parents depth=detail for=c-notion-margin src="https://mobbin.com/screens/8b8ab65e-65fe-404a-8a35-53cef6673d17" status=pending}
Notion margin thread, viewed for the comments benchmark (docs/research/2026-12-09-ux-benchmark/comments-review.md).
:::

:::claim{id=c-notion-verify section=parents depth=detail status=pending}
Notion also has an answer to stale pages: a wiki page can be verified, and its owner is mailed when the verification runs out. Outside wikis that is on the Business and Enterprise plans only.
:::

:::evidence{id=e-notion-verify section=parents depth=detail for=c-notion-verify src="https://www.notion.com/help/wikis-and-verified-pages" status=pending}
Notion help, wikis and verified pages, read 2026-12-09 for docs/research/2026-12-09-ux-benchmark/loved-features-and-integrations.md.
:::

:::note{id=n-artifact section=parents depth=summary tone=info status=pending}
The artifact half is the target, not a finding. What Doctopus wants from that parent is visuals a reader can poke: a flow that plays, a mock that clicks, a chart that fits a phone. The research so far measures Notion and other doc tools. It has not measured artifacts, so this doc makes no claim about where they fall short.
:::

:::claim{id=c-typed section=adds depth=summary status=pending}
Every statement is a typed record: a claim, its evidence, a decision, a risk. A new or changed record is pending until a person approves it.
:::

:::evidence{id=e-typed section=adds depth=detail for=c-typed src=skills/doctopus/SKILL.md status=pending}
"Your writes are pending. A new or changed record is pending. Editing an approved record's content sends it back to pending."
:::

:::claim{id=c-fold section=adds depth=summary status=pending}
There is one view. It shows the shortest, most visual version of each section, and detail folds out next to what it explains. The sources under these claims are folded that way.
:::

:::evidence{id=e-fold section=adds depth=detail for=c-fold src="docs/PLAN.md, Outcome" status=pending}
"One simple view shows the shortest, most visual version of each section, with detail folding out next to what it explains."
:::

:::claim{id=c-ask section=adds depth=summary status=pending}
A reader highlights text to comment on it, or to ask for simpler wording or more detail. The ask is anchored to that spot.
:::

:::evidence{id=e-ask section=adds depth=detail for=c-ask src=src/ask-client.ts status=pending}
An ask with no text of its own is shown as "Asked for simpler wording" or "Asked for more detail" on its card.
:::

:::mock{id=m-ask section=adds depth=summary start=reading caption="Try it: highlight a sentence and ask for simpler wording" status=pending}
```screen reading
<h1>Reading</h1>
<p>The hold TTL is shorter than <strong>the worst-case SCA approval window</strong>, so a paid order can lose its seats.</p>
<button data-go="picked">Highlight the bold words</button>
```
```screen picked
<h1>You highlighted</h1>
<p><strong>the worst-case SCA approval window</strong></p>
<button data-go="asked">Simpler</button>
<button data-go="asked">More detail</button>
<button data-go="reading">Cancel</button>
```
```screen asked
<h1>Asked</h1>
<p>Asked for simpler wording. The answer will arrive here as a pending record, for the author to approve.</p>
<button data-go="reading">Back to reading</button>
```
:::

:::claim{id=c-files section=adds depth=detail status=pending}
The doc is a plain Markdown file in git, and the built page is one HTML file that opens from disk. Owning your files is the loudest praise in the threads read.
:::

:::evidence{id=e-files-1 section=adds depth=detail for=c-files src="https://news.ycombinator.com/item?id=43378239" status=pending}
"If you can't get your data out you can't leave." Hacker News thread, 1,952 points.
:::

:::evidence{id=e-files-2 section=adds depth=detail for=c-files src=docs/research/2026-12-07-notion-pain-points.md status=pending}
Row 12, offline: "A built page works from disk with fonts embedded."
:::

:::flow{id=f-review section=review depth=summary caption="A review, start to finish. Press Play" status=pending}
```flow
flowchart TD
  R[Reader highlights text] -->|comments or asks| C[Comment on the record]
  W[Author records a walkthrough] -->|agent only reads| P[Plan: what I noticed, what I'd change]
  C -->|agent edits| E[Agent edits the doc]
  P -->|Go ahead| E
  E -->|every edit lands pending| Q[Pending records]
  Q -->|a person approves| A[Approved, with name and date]
  R kind=person
  W kind=person
  link P c-plan
  link Q c-typed
  link A c-approve
```
:::

:::claim{id=c-plan section=review depth=summary status=pending}
A recording gets a plan back before anything changes. The agent's turn on a recording is read-only, and it edits only after the author presses Go ahead.
:::

:::evidence{id=e-plan-1 section=review depth=detail for=c-plan src=src/runner.ts status=pending}
A recording's turn is given only the docto tools that read. The write tools are denied in code.
:::

:::evidence{id=e-plan-2 section=review depth=detail for=c-plan src=docs/briefs/u5-recording-reply.md status=pending}
The reply is a plan shown whole, with one Go ahead under it.
:::

:::claim{id=c-approve section=review depth=summary status=pending}
Approving stays a person's act. An agent cannot approve unless the person started the server with that permission, and resolving a comment never approves anything.
:::

:::evidence{id=e-approve section=review depth=detail for=c-approve src=skills/doctopus/SKILL.md status=pending}
"Approving is the person's word. The server refuses approve unless it was started with --allow-approve." Also: "Resolving never approves."
:::

:::claim{id=c-history section=proof depth=summary status=pending}
Notion keeps page history for 7 days on Free, 30 on Plus and 90 on Business. A Doctopus doc is a file in git, so its history has no limit.
:::

:::evidence{id=e-history section=proof depth=detail for=c-history src="https://www.notion.com/help/duplicate-delete-and-restore-content" status=pending}
Notion help, read 2026-12-07 for docs/research/2026-12-07-notion-pain-points.md, row 8. Enterprise keeps any length.
:::

:::chart{id=ch-history section=proof depth=summary kind=bar x=plan y=days unit=days source=c-history caption="Days of page history Notion keeps, by plan" status=pending}
```csv
plan,days
Free,7
Plus,30
Business,90
```
```annotations
Business | Enterprise keeps any length. A file in git keeps every version on any plan
```
:::

:::claim{id=c-compare section=proof depth=summary status=pending}
Where the two were compared, a file plus a built page wins on history, review and drawings.

| | Notion | Doctopus |
|---|---|---|
| History | 7 to 90 days by plan | Every version, in git |
| Suggested edits | Text, to-do, heading and list blocks only | Any record: an edit lands pending |
| Charts | Five types, one chart on the free plan | Bar, line, dot, stacked and area, and a bar can state its sample size |
| Offline | Page by page, device by device | The built page opens from disk |
:::

:::evidence{id=e-compare-1 section=proof depth=detail for=c-compare src=docs/research/2026-12-07-notion-pain-points.md status=pending}
Rows 3, 8 and 12. The offline row is second-hand: a review quoting Notion's limits, because Notion's own offline help page did not load.
:::

:::evidence{id=e-compare-2 section=proof depth=detail for=c-compare src="https://www.notion.com/help/suggested-edits" status=pending}
Suggestions are limited to text, to-do, heading and list blocks, read for docs/research/2026-12-09-ux-benchmark/comments-review.md.
:::

:::evidence{id=e-compare-3 section=proof depth=detail for=c-compare src="https://www.notion.com/help/charts" status=pending}
Five chart types (vertical bar, horizontal bar, line, donut, number). The free plan "can create one chart".
:::

:::options{id=o-home section=decision depth=summary chosen=C caption="Where one feature's research should live" status=pending}
criteria: History | Review of a change | Drawings
A | Do nothing: Slack, tickets and memory | None | None | None
B | A Notion page | 7 to 90 days by plan | Suggestions on four block types | Five chart types
C | A Doctopus doc | Every version, in git | Pending until a person approves | Flows, mocks and charts | decision=dec-target
:::

:::decision{id=dec-target section=decision depth=summary date=2026-12-08 decided_by=Blake state=made source=verbal status=pending}
Build Doctopus to feel like "a Claude artifact and Notion had a baby, on steroids": Notion's calm structured page, an artifact's live visuals, and more power than either for technical readers. A component that only matches Notion is not done.
:::

:::risk{id=r-editing section=decision depth=detail status=pending}
Writing still feels better in Notion. The 7 Dec research found Doctopus worse on small editor comforts such as a slash menu, drag and paste (docs/research/2026-12-07-notion-pain-points.md, row 14).
:::

:::risk{id=r-artifact section=decision depth=detail status=pending}
The artifact side of the thesis rests on Blake's judgement. No research file compares Doctopus with artifacts yet.
:::
