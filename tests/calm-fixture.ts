// One doc that has every block the calm reader view changes: a Problem section with a pasted quote, a claim with approved
// evidence and a pending one, a claim with no evidence, a weak claim, a decision, a risk, a conflict and a chart.
export const CALM_SRC = `---
title: Ferry bookings that vanish
sections:
  - id: problem
    title: The problem
  - id: what
    title: What the booking does
  - id: risks
    title: Risks
  - id: data
    title: Numbers
---

:::problem{id=p-seats section=problem depth=summary source=other from="Ines Calder, Support Lead" date=2026-08-01 status=approved approved_by=Blake approved_on=2026-12-07}
Third Saturday running :rotating_light: a family of four at the gate, 84 pounds taken at 09:41 and no booking on the manifest.

- [ ] How many bookings are affected?
:::

:::summary{id=s-lede section=what lens=po depth=summary status=approved approved_by=Blake approved_on=2026-12-07}
When a payment is slow, the booking API gives up at 12 seconds and frees the seats. The payment provider finishes the charge anyway.
:::

:::claim{id=c-ev section=what depth=summary status=approved approved_by=Blake approved_on=2026-12-07 confidence=5}
We wait 12 seconds for the provider to answer. On peak Saturdays it often takes 30 to 45, so the seats go back on sale while the charge is still going through.
:::

:::evidence{id=e-one section=what for=c-ev depth=detail src="https://logs.example.com/archive/2026/08/01/brinepay-gateway-timeout-report-with-a-very-long-path-segment-that-must-not-break-mid-word" status=approved approved_by=Blake approved_on=2026-12-07}
The charge request has a timeout of 12,000 ms and every thrown error maps to declined.
:::

:::evidence{id=e-two section=what for=c-ev depth=detail src="brinepay-client.ts:88" status=approved approved_by=Blake approved_on=2026-12-07}
The catch block returns the declined result without checking the provider.
:::

:::evidence{id=e-pend section=what for=c-ev depth=detail src="Support thread, 3 Aug" status=pending}
Support says the same charge shows as settled the next morning.
:::

:::claim{id=c-none section=what depth=summary status=approved approved_by=Blake approved_on=2026-12-07}
Phone bookings from the harbour office may share the same path.
:::

:::claim{id=c-weak section=what depth=summary status=approved approved_by=Blake approved_on=2026-12-07}
Support hears about these cases a week after they happen.
:::

:::evidence{id=e-weak section=what for=c-weak depth=detail status=approved approved_by=Blake approved_on=2026-12-07}
One ticket, no link kept.
:::

:::decision{id=d-wait section=what depth=summary status=approved approved_by=Blake approved_on=2026-12-07}
Raise the wait to 45 seconds and confirm with the provider before releasing the hold.
:::

:::risk{id=r-avail section=risks depth=summary status=approved approved_by=Blake approved_on=2026-12-07}
Holding seats longer lowers availability on sold-out sailings.
:::

:::chart{id=ch-rate section=data depth=summary x=week y=done unit="%" caption="Checkout completion by week" status=approved approved_by=Blake approved_on=2026-12-07}
\`\`\`csv
week,done
Mon,62
Tue,48
Wed,71
\`\`\`
:::
`;
