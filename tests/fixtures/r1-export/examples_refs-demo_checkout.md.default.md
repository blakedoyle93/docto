# Checkout redesign

Example for the dated figure and doc refs.

*Status: researching. Created 2026-12-09.*

## The design

**Pay step, desktop** (image file: `assets/checkout-frame.png`)

1. Pay button
2. Hold timer

**Pay step, as it was reviewed** (image file: `assets/checkout-frame.png`)

The timer on the right is the seat hold. It must never reach zero while the bank is still approving.

Links: [GitHub acme/app#12](https://github.com/acme/app/issues/12), [Notion](https://www.notion.so/acme/Checkout-hold-rules-1a2b3c4d)

## Rules we inherit

The Pay step relies on the hold being renewed during bank approval, so it shows no "time is up" state while approval runs.

Links: holds-plan

The timer starts from the hold length the holds plan sets.

Links: holds-plan, [Linear ENG-412](https://linear.app/acme/issue/ENG-412)

Open risk carried over from the holds plan.

Links: holds-plan

Fees follow the pricing doc.

Links: pricing
