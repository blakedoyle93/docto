# Reader Record log v2 contract (shared by lanes rr-p1 and rr-p3)
Additive to the v1 events in src/walkthrough.ts cleanEvent (kind, t ms from start). v1 logs must keep working.
- start: adds `v: 2`, `role: "reader"|"author"`, `hashes: {recordId: recordHash}` (same hash the review anchor uses, at most 2000 entries).
- view: `{t, kind:"view", ids:[recordId,...]}` records at least half on screen; on scroll settle and every 5 s while unchanged ids are skipped; at most 40 ids.
- move, select: add optional `el` (the element's data-el key, same rule as review anchors' element).
- open / close: `{t, kind:"open"|"close", recordId}` a record's fold or details opened/closed.
- click: `{t, kind:"click", recordId?, el?}`.
Comment JSON the agent returns (rr-p3), one object per line: `{t, recordId, quote?, element?, text, ask?: boolean}`.
