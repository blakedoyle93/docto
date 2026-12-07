---
title: How artist profiles turn views into bookings (demo, synthetic data)
created: 2026-12-07
repos:
  tattoo: ../tattoo
sections:
  - id: problem
    title: Problem
  - id: numbers
    title: The numbers
  - id: journey
    title: The booking path
  - id: options
    title: Ways to raise form completion
  - id: decide
    title: Decide
---

:::problem{id=d-problem section=problem audience=po,eng,vis depth=summary source=other status=approved approved_by=Blake approved_on=2026-12-07}
Artists ask why so many people look at a profile and so few book. Where do we lose them, and is there one fix worth doing first? SYNTHETIC DATA: every number on this page is invented for a demo; nothing was read from a database.
:::

:::summary{id=sum-po section=problem audience=po depth=summary lens=po status=approved approved_by=Blake approved_on=2026-12-07}
Over 12 weeks (synthetic) about 54,000 profile views became 2,238 bookings and 1,623 paid deposits. The biggest drop is the first one: only about 14 in 100 viewers start the booking form. The second most costly moment was a single bad week in November when bookings halved.
:::

:::summary{id=sum-eng section=problem audience=eng depth=summary lens=eng status=approved approved_by=Blake approved_on=2026-12-07}
Four events per artist profile (profile view, form start, booking, deposit paid) by week. Profile views map to PROFILE_VIEW in the analytics event table; the other three are assumed names for this demo. Weekly counts come from occurred_at buckets.
:::

:::summary{id=sum-vis section=problem audience=vis depth=summary lens=vis status=approved approved_by=Blake approved_on=2026-12-07}
Two charts, one flow and a clickable mock of the path from profile to deposit.
:::

:::impact{id=d-impact section=numbers audience=po,eng,vis depth=detail who="Profile views, 12 weeks" count=54450 unit=views status=approved source="Synthetic: weekly sum of PROFILE_VIEW-shaped events" confidence=2 approved_by=Blake approved_on=2026-12-07}
:::

:::claim{id=d-claim section=numbers audience=po,eng,vis depth=detail status=pending}
Views and bookings rose together for six weeks, jumped in the week of 19 Oct (a featured-artists email), and bookings halved in the week of 9 Nov while views stayed normal.
:::

:::evidence{id=evidence-numbers-cgm6 section=numbers audience=po,eng,vis depth=detail for=d-claim src="weekly.csv, 19 Oct and 9 Nov rows" status=pending}
Synthetic weekly table behind both charts
:::

:::risk{id=d-caveat section=numbers audience=po,eng,vis depth=detail status=pending}
All figures are synthetic. The registry has no form-step or deposit event today, so step-level drop-off cannot be measured without adding them.
:::

:::impact{id=i-starts section=numbers audience=po,eng,vis depth=detail who="Booking forms started" count=7705 of=54450 unit="views that became a form start" source=Synthetic confidence=2 status=approved approved_by=Blake approved_on=2026-12-07}
:::

:::impact{id=i-book section=numbers audience=po,eng,vis depth=detail who="Bookings sent" count=2238 of=7705 unit="form starts that were sent" source=Synthetic confidence=2 status=approved approved_by=Blake approved_on=2026-12-07}
:::

:::impact{id=i-dep section=numbers audience=po,eng,vis depth=detail who="Deposits paid" count=1623 of=2238 unit="bookings with a deposit" source=Synthetic confidence=2 status=approved approved_by=Blake approved_on=2026-12-07}
:::

:::chart{id=d-chart section=numbers audience=po,eng,vis depth=detail kind=line x=week y=views unit=views source=d-claim caption="Profile views by week (synthetic)" status=pending}
```csv
week,views
7 Sep,3800
14 Sep,3950
21 Sep,4100
28 Sep,4000
5 Oct,4250
12 Oct,4400
19 Oct,6100
26 Oct,5200
2 Nov,4600
9 Nov,4500
16 Nov,4700
23 Nov,4850
```
:::

:::chart{id=ch-bookings section=numbers audience=po,eng,vis depth=detail kind=bar x=week y=bookings unit=bookings source=d-claim caption="Bookings by week (synthetic). Note the dip in the week of 9 Nov" status=pending}
```csv
week,bookings
7 Sep,168
14 Sep,175
21 Sep,181
28 Sep,176
5 Oct,188
12 Oct,197
19 Oct,205
26 Oct,214
2 Nov,203
9 Nov,112
16 Nov,205
23 Nov,214
```
```annotations
19 Oct | Featured-artists email: views up 39% but bookings barely moved
9 Nov | Deposit step failed for most of 3 days: bookings and deposits fell by half
```
:::

:::chart{id=ch-funnel section=numbers audience=po,eng,vis depth=detail kind=bar x=step y=count unit=events source=d-claim caption="Where viewers drop out, 12 weeks (synthetic)" status=approved approved_by=Blake approved_on=2026-12-07}
```csv
step,count
Profile views,54450
Form started,7705
Booking sent,2238
Deposit paid,1623
```
:::

:::claim{id=c-start-gap section=numbers audience=po,eng,vis depth=detail status=approved approved_by=Blake approved_on=2026-12-07}
The first step is the leak: about 14% of profile views start the form, against 29% of starts that become a booking and 73% of bookings that pay a deposit.
:::

:::evidence{id=evidence-numbers-qhlw section=numbers audience=po,eng,vis depth=detail for=c-start-gap src=tattoo/src/app/actions/admin/getAnalyticsData.ts:17 status=approved approved_by=Blake approved_on=2026-12-07}
Event shape read here: event_type, occurred_at, artist_profile_id; counts bucketed by week
:::

:::claim{id=c-bump section=numbers audience=po,eng,vis depth=detail status=pending}
The 19 Oct bump is traffic, not intent: views rose 39% but the share that started the form fell from 14.5% to 13%.
:::

:::evidence{id=evidence-numbers-sfk1 section=numbers audience=po,eng,vis depth=detail for=c-bump src=tattoo/src/lib/analytics/registry.ts:10 status=pending}
PROFILE_VIEW is an event in the registry; referrer is not split in this demo
:::

:::claim{id=c-dip section=numbers audience=po,eng,vis depth=detail status=pending}
The 9 Nov dip was a deposit-step failure, not a demand change: form starts held at 640 while deposits fell from 150 to 61.
:::

:::evidence{id=evidence-numbers-mgum section=numbers audience=po,eng,vis depth=detail for=c-dip src="weekly.csv, 9 Nov row" status=pending}
Synthetic table: form starts 640, deposits 61 (previous week 150)
:::

:::claim{id=c-mobile section=numbers audience=po,eng,vis depth=detail status=pending}
Most form starts come from phones, so the form is where mobile viewers give up.
:::

:::evidence{id=evidence-numbers-g4f7 section=numbers audience=po,eng,vis depth=detail for=c-mobile src=tattoo/src/app/components/booking/PublicBookingFormContent.tsx status=pending}
The public form component the mobile claim is about
:::

:::conflict{id=x-where section=numbers audience=po,eng,vis depth=detail between=c-start-gap,c-mobile status=pending}
The funnel says the leak is before the form starts (14%). The mobile claim says the leak is inside the form. The data here cannot separate them: form starts have no step-level event.
:::

:::claim{id=c-draft section=numbers audience=po,eng,vis depth=detail status=pending}
Draft: artists with 5 or more portfolio pieces convert views to form starts at twice the rate of artists with fewer.
:::

:::decision{id=d-decide section=decide audience=po,eng,vis depth=detail state=proposed status=pending}
Try option A first for four weeks as an A/B on half of artists, and add form-step events so the next report can say where inside the form people stop.
:::

:::evidence{id=evidence-decide-mec9 section=decide audience=po,eng,vis depth=detail for=d-decide src=tattoo/src/hooks/useAnalytics.ts status=pending}
Events are sent through this hook, so steps can be logged the same way as PROFILE_VIEW
:::

:::decision{id=d-events section=decide audience=po,eng,vis depth=detail date=2026-12-07 decided_by=Demo state=made source=verbal status=approved approved_by=Blake approved_on=2026-12-07}
Add form-step and deposit events to the analytics registry before the next report.
:::

:::evidence{id=evidence-decide-qorf section=decide audience=po,eng,vis depth=detail for=d-events src=tattoo/src/lib/analytics/logEvent.ts status=pending}
Single place events are written
:::

:::flow{id=f-path section=journey audience=po,eng,vis depth=detail caption="How a client gets from a profile to a paid deposit. Press Play" status=approved approved_by=Blake approved_on=2026-12-07}
```flow
flowchart LR
  V[Profile view] -->|taps Book| F[Booking form]
  F -->|fills and sends| B[Booking request]
  B -->|artist accepts| D[Deposit page]
  D -->|pays| P[Deposit paid]
  F -->|gives up| L[Left]
  D -->|card fails| L
  V kind=person
  F kind=service
  D kind=external
  link V c-start-gap
  link F c-mobile
  link D c-dip
```
:::

:::mock{id=m-path section=journey audience=po,eng,vis depth=detail start=profile caption="Click through: profile, booking form, deposit (invented screens)" status=pending}
```screen profile
<h1>Mara Voss, fine-line artist</h1>
<p>Lisbon. Books open for January. 38 pieces in portfolio.</p>
<button data-go="form">Book Mara</button>
```
```screen form
<h1>Book Mara</h1>
<label>Your name <input name="n" placeholder="Sam"></label>
<label>Idea <input name="i" placeholder="A small wave, inner wrist"></label>
<label>Preferred dates <input name="d" placeholder="Mid January"></label>
<button data-go="deposit">Send request</button>
<button data-go="profile">Back</button>
```
```screen deposit
<h1>Mara accepted. Pay your deposit</h1>
<p>Deposit: <strong>50.00</strong>, taken off the final price.</p>
<button data-go="done">Pay deposit</button>
```
```screen done
<h1>Deposit paid</h1>
<p>You are booked with Mara. Synthetic screen, nothing was charged.</p>
<button data-go="profile">Start again</button>
```
:::

:::mock{id=m-path-v2 section=journey audience=po,eng,vis depth=detail start=profile caption="Click through in the product's own look: profile, shorter form, request sent, deposit, failed payment, paid (mock, not built)" status=pending}
```screen profile
<style>body{margin:0;padding:0;background:#F8F4EC}.rp{font:16px/1.5 "Space Grotesk",ui-sans-serif,system-ui,sans-serif;color:#3B3B3B;background:#F8F4EC;max-width:672px;margin:0 auto;padding:16px 16px 24px;display:grid;gap:16px}.rp h1{font:700 20px/1.25 "Space Grotesk",ui-sans-serif,system-ui,sans-serif;margin:0}.rp p{margin:0}.rp .m{font-size:14px;color:#837D74}.rp .card{background:#ECE6D9;border:1px solid #D6CEC1;border-radius:12px;padding:16px;box-shadow:0 1px 2px #0000000d}.rp .av{display:grid;place-items:center;width:64px;height:64px;border-radius:8px;background:linear-gradient(135deg,#C2847A,#7D9C91);color:#fff;font-weight:700}.rp button{display:flex;width:100%;justify-content:center;align-items:center;min-height:48px;padding:12px 16px;font:inherit;font-weight:700;color:#fff;background:#C2847A;border:1px solid #C2847A;border-radius:12px;transition:background-color .15s}.rp button:hover{background:#C2847AE6}.rp button:active{transform:scale(.98)}.rp .ol{background:transparent;color:#3B3B3B;border-color:#D6CEC1;font-weight:500;border-radius:8px}.rp .ol:hover{background:#ECE6D9;border-color:#837D74}.rp .if{background:transparent;color:#4C443E;border:1px dashed #837D74;font-weight:500;font-size:14px;border-radius:8px}.rp .if:hover{background:#DFD7C5;color:#3B3B3B}.rp :focus-visible{outline:2px solid #4C443E;outline-offset:2px}.rp .ft{text-align:center;font-size:12px;color:#837D74}@media(min-width:640px){.rp{padding:32px 16px;gap:24px}}@media(prefers-reduced-motion:reduce){.rp button{transition:none}.rp button:active{transform:none}}.rp .top{display:grid;justify-items:center;gap:4px;padding-top:8px;text-align:center}.rp .top .av{width:80px;height:80px;border-radius:16px;font-size:24px;margin-bottom:8px;box-shadow:0 10px 15px -3px #0000001a}.rp .chips{display:flex;flex-wrap:wrap;justify-content:center;gap:8px}.rp .chip{background:#ECE6D9;border:1px solid #D6CEC1;border-radius:8px;padding:8px 12px;font-size:14px;font-weight:500}.rp .work{border-radius:16px;padding:12px}.rp .work h2{font:600 14px/1.5 "Space Grotesk",ui-sans-serif,system-ui,sans-serif;margin:0 4px 8px}.rp .grid{display:grid;grid-template-columns:repeat(3,1fr);gap:4px}.rp .tile{aspect-ratio:1;background:linear-gradient(160deg,#C2847A59,#DFD7C5 55%,#7D9C9159);border-radius:8px;display:grid;align-content:end;padding:8px;font-size:12px;line-height:1.3;color:#3B3B3B}.rp .tile:nth-child(even){background:linear-gradient(20deg,#7D9C9173,#DFD7C5 60%,#C2847A40)}.rp .tile:last-child{background:#DFD7C5;place-content:center;font-weight:500}</style>
<div class="rp"><div class="top"><div class="av">M</div><h1>Mara Voss</h1><p class="m">@maravoss</p><p class="m">Fine-line artist, Lisbon</p></div>
<div class="chips"><span class="chip">Books open for January</span><span class="chip">38 pieces</span></div>
<button data-go="form" data-sends="t-start">Book Mara</button>
<div class="card work"><h2>Portfolio</h2><div class="grid"><div class="tile">Wave, inner wrist</div><div class="tile">Fern, forearm</div><div class="tile">Swallow, collarbone</div><div class="tile">Moon phases, spine</div><div class="tile">Olive branch, ankle</div><div class="tile">33 more</div></div></div>
<p class="ft">Powered by <strong>REAP</strong></p></div>
```
```screen form
<style>body{margin:0;padding:0;background:#F8F4EC}.rp{font:16px/1.5 "Space Grotesk",ui-sans-serif,system-ui,sans-serif;color:#3B3B3B;background:#F8F4EC;max-width:672px;margin:0 auto;padding:16px 16px 24px;display:grid;gap:16px}.rp h1{font:700 20px/1.25 "Space Grotesk",ui-sans-serif,system-ui,sans-serif;margin:0}.rp p{margin:0}.rp .m{font-size:14px;color:#837D74}.rp .card{background:#ECE6D9;border:1px solid #D6CEC1;border-radius:12px;padding:16px;box-shadow:0 1px 2px #0000000d}.rp .av{display:grid;place-items:center;width:64px;height:64px;border-radius:8px;background:linear-gradient(135deg,#C2847A,#7D9C91);color:#fff;font-weight:700}.rp button{display:flex;width:100%;justify-content:center;align-items:center;min-height:48px;padding:12px 16px;font:inherit;font-weight:700;color:#fff;background:#C2847A;border:1px solid #C2847A;border-radius:12px;transition:background-color .15s}.rp button:hover{background:#C2847AE6}.rp button:active{transform:scale(.98)}.rp .ol{background:transparent;color:#3B3B3B;border-color:#D6CEC1;font-weight:500;border-radius:8px}.rp .ol:hover{background:#ECE6D9;border-color:#837D74}.rp .if{background:transparent;color:#4C443E;border:1px dashed #837D74;font-weight:500;font-size:14px;border-radius:8px}.rp .if:hover{background:#DFD7C5;color:#3B3B3B}.rp :focus-visible{outline:2px solid #4C443E;outline-offset:2px}.rp .ft{text-align:center;font-size:12px;color:#837D74}@media(min-width:640px){.rp{padding:32px 16px;gap:24px}}@media(prefers-reduced-motion:reduce){.rp button{transition:none}.rp button:active{transform:none}}.rp .hd{display:flex;align-items:center;gap:12px}.rp .hd div+div{flex:1;min-width:0}.rp .hd a{font-size:14px;font-weight:500;color:#C2847A;text-decoration:none;padding:12px 0}.rp .hd a:hover{color:#C2847ACC}.rp label{display:block;margin:0;font-size:16px;font-weight:600;line-height:1.25}.rp label em{font-style:normal;color:#EF4444}.rp input,.rp textarea{margin:6px 0 0;height:56px;padding:0 16px;font:inherit;font-weight:500;color:#3B3B3B;background:#F8F4EC;border:1px solid #D6CEC1;border-radius:12px;transition:border-color .2s}.rp input:hover,.rp textarea:hover{border-color:#C2847A4D}.rp textarea{height:auto;padding:14px 16px}.rp input:focus,.rp textarea:focus{border-color:#4C443E;outline:2px solid #4C443E;outline-offset:0}.rp .note{background:#C2847A0D;border:1px solid #C2847A33;border-radius:8px;padding:8px 16px;text-align:center;font-size:14px;font-weight:500}.rp .fm{display:grid;gap:16px}</style>
<div class="rp"><div class="card hd"><div class="av">M</div><div><h1>Book Mara Voss</h1><p class="m">@maravoss</p></div><a href="#" data-go="profile">View Profile</a></div>
<p class="note">Proposed: 3 fields, down from 5 (option A)</p>
<div class="card fm"><p class="m">Fill out the form below to submit your booking request.</p>
<label>Your name <em aria-label="required">*</em><input name="n" value="Sam"></label>
<label>Your idea <em aria-label="required">*</em><textarea name="i" rows="2">A small wave, inner wrist</textarea></label>
<label>Preferred dates<input name="d" placeholder="Mid January"></label>
<button data-go="sent" data-sends="t-send">Send request</button></div>
<p class="ft">Powered by <strong>REAP</strong></p></div>
```
```screen sent
<style>body{margin:0;padding:0;background:#F8F4EC}.rp{font:16px/1.5 "Space Grotesk",ui-sans-serif,system-ui,sans-serif;color:#3B3B3B;background:#F8F4EC;max-width:672px;margin:0 auto;padding:16px 16px 24px;display:grid;gap:16px}.rp h1{font:700 20px/1.25 "Space Grotesk",ui-sans-serif,system-ui,sans-serif;margin:0}.rp p{margin:0}.rp .m{font-size:14px;color:#837D74}.rp .card{background:#ECE6D9;border:1px solid #D6CEC1;border-radius:12px;padding:16px;box-shadow:0 1px 2px #0000000d}.rp .av{display:grid;place-items:center;width:64px;height:64px;border-radius:8px;background:linear-gradient(135deg,#C2847A,#7D9C91);color:#fff;font-weight:700}.rp button{display:flex;width:100%;justify-content:center;align-items:center;min-height:48px;padding:12px 16px;font:inherit;font-weight:700;color:#fff;background:#C2847A;border:1px solid #C2847A;border-radius:12px;transition:background-color .15s}.rp button:hover{background:#C2847AE6}.rp button:active{transform:scale(.98)}.rp .ol{background:transparent;color:#3B3B3B;border-color:#D6CEC1;font-weight:500;border-radius:8px}.rp .ol:hover{background:#ECE6D9;border-color:#837D74}.rp .if{background:transparent;color:#4C443E;border:1px dashed #837D74;font-weight:500;font-size:14px;border-radius:8px}.rp .if:hover{background:#DFD7C5;color:#3B3B3B}.rp :focus-visible{outline:2px solid #4C443E;outline-offset:2px}.rp .ft{text-align:center;font-size:12px;color:#837D74}@media(min-width:640px){.rp{padding:32px 16px;gap:24px}}@media(prefers-reduced-motion:reduce){.rp button{transition:none}.rp button:active{transform:none}}.rp .hd{display:flex;align-items:center;gap:12px}.rp .hd div+div{flex:1;min-width:0}.rp .hd a{font-size:14px;font-weight:500;color:#C2847A;text-decoration:none;padding:12px 0}.rp .hd a:hover{color:#C2847ACC}.rp .rows{display:grid;gap:8px}.rp .row{display:flex;justify-content:space-between;gap:16px}.rp .row span+span{text-align:right;font-weight:500}</style>
<div class="rp"><div class="card hd"><div class="av">M</div><div><h1>Request sent to Mara</h1><p class="m">Booking request</p></div></div>
<div class="card rows"><div class="row"><span class="m">Name</span><span>Sam</span></div><div class="row"><span class="m">Idea</span><span>A small wave, inner wrist</span></div><div class="row"><span class="m">Dates</span><span>Mid January</span></div></div>
<p>Mara will reply by email. If she accepts, the email has a link to pay the deposit that holds your date.</p>
<button class="ol" data-go="profile">Back to Mara's profile</button>
<button class="if" data-go="deposit">Mock control: Mara accepts the request</button>
<p class="ft">Powered by <strong>REAP</strong></p></div>
```
```screen deposit
<style>body{margin:0;padding:0;background:#F8F4EC}.rp{font:16px/1.5 "Space Grotesk",ui-sans-serif,system-ui,sans-serif;color:#3B3B3B;background:#F8F4EC;max-width:672px;margin:0 auto;padding:16px 16px 24px;display:grid;gap:16px}.rp h1{font:700 20px/1.25 "Space Grotesk",ui-sans-serif,system-ui,sans-serif;margin:0}.rp p{margin:0}.rp .m{font-size:14px;color:#837D74}.rp .card{background:#ECE6D9;border:1px solid #D6CEC1;border-radius:12px;padding:16px;box-shadow:0 1px 2px #0000000d}.rp .av{display:grid;place-items:center;width:64px;height:64px;border-radius:8px;background:linear-gradient(135deg,#C2847A,#7D9C91);color:#fff;font-weight:700}.rp button{display:flex;width:100%;justify-content:center;align-items:center;min-height:48px;padding:12px 16px;font:inherit;font-weight:700;color:#fff;background:#C2847A;border:1px solid #C2847A;border-radius:12px;transition:background-color .15s}.rp button:hover{background:#C2847AE6}.rp button:active{transform:scale(.98)}.rp .ol{background:transparent;color:#3B3B3B;border-color:#D6CEC1;font-weight:500;border-radius:8px}.rp .ol:hover{background:#ECE6D9;border-color:#837D74}.rp .if{background:transparent;color:#4C443E;border:1px dashed #837D74;font-weight:500;font-size:14px;border-radius:8px}.rp .if:hover{background:#DFD7C5;color:#3B3B3B}.rp :focus-visible{outline:2px solid #4C443E;outline-offset:2px}.rp .ft{text-align:center;font-size:12px;color:#837D74}@media(min-width:640px){.rp{padding:32px 16px;gap:24px}}@media(prefers-reduced-motion:reduce){.rp button{transition:none}.rp button:active{transform:none}}.rp .hd{display:flex;align-items:center;gap:12px}.rp .hd div+div{flex:1;min-width:0}.rp .hd a{font-size:14px;font-weight:500;color:#C2847A;text-decoration:none;padding:12px 0}.rp .hd a:hover{color:#C2847ACC}.rp .rows{display:grid;gap:8px}.rp .row{display:flex;justify-content:space-between;gap:16px}.rp .row span+span{text-align:right;font-weight:500}.rp label{display:block;margin:0;font-size:16px;font-weight:600;line-height:1.25}.rp label em{font-style:normal;color:#EF4444}.rp input,.rp textarea{margin:6px 0 0;height:56px;padding:0 16px;font:inherit;font-weight:500;color:#3B3B3B;background:#F8F4EC;border:1px solid #D6CEC1;border-radius:12px;transition:border-color .2s}.rp input:hover,.rp textarea:hover{border-color:#C2847A4D}.rp textarea{height:auto;padding:14px 16px}.rp input:focus,.rp textarea:focus{border-color:#4C443E;outline:2px solid #4C443E;outline-offset:0}.rp .sum{display:grid;gap:16px}.rp .big{font-size:20px;font-weight:700}</style>
<div class="rp"><div class="card hd"><div class="av">M</div><div><h1>Pay your deposit</h1><p class="m">Mara accepted your request</p></div></div>
<div class="card sum"><div class="rows"><div class="row"><span class="m">Piece</span><span>A small wave, inner wrist</span></div><div class="row"><span class="m">Dates</span><span>Mid January</span></div><div class="row"><span>Deposit</span><span class="big">€50.00</span></div></div><p class="m">The deposit comes off the final price.</p>
<label>Card number<input name="c" placeholder="4242 4242 4242 4242"></label>
<button data-go="paid" data-sends="t-pay">Pay €50.00 deposit</button></div>
<button class="if" data-go="failed" data-sends="t-fail">Mock control: the card payment fails</button>
<p class="ft">Powered by <strong>REAP</strong></p></div>
```
```screen failed
<style>body{margin:0;padding:0;background:#F8F4EC}.rp{font:16px/1.5 "Space Grotesk",ui-sans-serif,system-ui,sans-serif;color:#3B3B3B;background:#F8F4EC;max-width:672px;margin:0 auto;padding:16px 16px 24px;display:grid;gap:16px}.rp h1{font:700 20px/1.25 "Space Grotesk",ui-sans-serif,system-ui,sans-serif;margin:0}.rp p{margin:0}.rp .m{font-size:14px;color:#837D74}.rp .card{background:#ECE6D9;border:1px solid #D6CEC1;border-radius:12px;padding:16px;box-shadow:0 1px 2px #0000000d}.rp .av{display:grid;place-items:center;width:64px;height:64px;border-radius:8px;background:linear-gradient(135deg,#C2847A,#7D9C91);color:#fff;font-weight:700}.rp button{display:flex;width:100%;justify-content:center;align-items:center;min-height:48px;padding:12px 16px;font:inherit;font-weight:700;color:#fff;background:#C2847A;border:1px solid #C2847A;border-radius:12px;transition:background-color .15s}.rp button:hover{background:#C2847AE6}.rp button:active{transform:scale(.98)}.rp .ol{background:transparent;color:#3B3B3B;border-color:#D6CEC1;font-weight:500;border-radius:8px}.rp .ol:hover{background:#ECE6D9;border-color:#837D74}.rp .if{background:transparent;color:#4C443E;border:1px dashed #837D74;font-weight:500;font-size:14px;border-radius:8px}.rp .if:hover{background:#DFD7C5;color:#3B3B3B}.rp :focus-visible{outline:2px solid #4C443E;outline-offset:2px}.rp .ft{text-align:center;font-size:12px;color:#837D74}@media(min-width:640px){.rp{padding:32px 16px;gap:24px}}@media(prefers-reduced-motion:reduce){.rp button{transition:none}.rp button:active{transform:none}}.rp .hd{display:flex;align-items:center;gap:12px}.rp .hd div+div{flex:1;min-width:0}.rp .hd a{font-size:14px;font-weight:500;color:#C2847A;text-decoration:none;padding:12px 0}.rp .hd a:hover{color:#C2847ACC}.rp .rows{display:grid;gap:8px}.rp .row{display:flex;justify-content:space-between;gap:16px}.rp .row span+span{text-align:right;font-weight:500}.rp .err{background:#FEF2F2;border:1px solid #FECACA;border-radius:8px;padding:12px;font-size:14px;color:#B91C1C}.rp .err strong{display:block}.rp .sum{display:grid;gap:16px}</style>
<div class="rp"><div class="card hd"><div class="av">M</div><div><h1>Payment did not go through</h1><p class="m">Mara accepted your request</p></div></div>
<div class="card sum"><p class="err" role="alert"><strong>Your card was not charged.</strong>The payment step failed on our side. Your request is still accepted and your date is still held.</p>
<div class="rows"><div class="row"><span>Deposit</span><span>€50.00</span></div></div>
<button data-go="deposit">Try the payment again</button>
<button class="ol" data-go="profile">Pay later, back to profile</button></div>
<p class="ft">Powered by <strong>REAP</strong></p></div>
```
```screen paid
<style>body{margin:0;padding:0;background:#F8F4EC}.rp{font:16px/1.5 "Space Grotesk",ui-sans-serif,system-ui,sans-serif;color:#3B3B3B;background:#F8F4EC;max-width:672px;margin:0 auto;padding:16px 16px 24px;display:grid;gap:16px}.rp h1{font:700 20px/1.25 "Space Grotesk",ui-sans-serif,system-ui,sans-serif;margin:0}.rp p{margin:0}.rp .m{font-size:14px;color:#837D74}.rp .card{background:#ECE6D9;border:1px solid #D6CEC1;border-radius:12px;padding:16px;box-shadow:0 1px 2px #0000000d}.rp .av{display:grid;place-items:center;width:64px;height:64px;border-radius:8px;background:linear-gradient(135deg,#C2847A,#7D9C91);color:#fff;font-weight:700}.rp button{display:flex;width:100%;justify-content:center;align-items:center;min-height:48px;padding:12px 16px;font:inherit;font-weight:700;color:#fff;background:#C2847A;border:1px solid #C2847A;border-radius:12px;transition:background-color .15s}.rp button:hover{background:#C2847AE6}.rp button:active{transform:scale(.98)}.rp .ol{background:transparent;color:#3B3B3B;border-color:#D6CEC1;font-weight:500;border-radius:8px}.rp .ol:hover{background:#ECE6D9;border-color:#837D74}.rp .if{background:transparent;color:#4C443E;border:1px dashed #837D74;font-weight:500;font-size:14px;border-radius:8px}.rp .if:hover{background:#DFD7C5;color:#3B3B3B}.rp :focus-visible{outline:2px solid #4C443E;outline-offset:2px}.rp .ft{text-align:center;font-size:12px;color:#837D74}@media(min-width:640px){.rp{padding:32px 16px;gap:24px}}@media(prefers-reduced-motion:reduce){.rp button{transition:none}.rp button:active{transform:none}}.rp .rows{display:grid;gap:8px}.rp .row{display:flex;justify-content:space-between;gap:16px}.rp .row span+span{text-align:right;font-weight:500}.rp .ok{display:grid;justify-items:center;gap:8px;text-align:center;padding:24px 16px}.rp .tick{display:grid;place-items:center;width:48px;height:48px;border-radius:999px;background:#6CB28E;color:#3B3B3B;font-size:24px;font-weight:700}</style>
<div class="rp"><div class="card ok"><div class="tick" aria-hidden="true">✓</div><h1>Deposit paid</h1><p>You are booked with Mara Voss.</p><p class="m">Synthetic screen: nothing was charged.</p></div>
<div class="card rows"><div class="row"><span class="m">Piece</span><span>A small wave, inner wrist</span></div><div class="row"><span class="m">Dates</span><span>Mid January</span></div><div class="row"><span class="m">Deposit paid</span><span>€50.00</span></div></div>
<button class="ol" data-go="profile">Back to Mara's profile</button>
<p class="ft">Powered by <strong>REAP</strong></p></div>
```
```flow t-start
flowchart TD
  UI[Tap Book Mara] --> EV[Log a form start]
  EV -->|new event, name not decided| REG[Analytics event table]
  link UI c-start-gap
  link EV d-events
```
```flow t-send
flowchart TD
  UI[Send request, 3 fields] --> EV[Log a booking sent]
  EV --> AR[Mara gets the request]
  link UI d-decide
  link EV d-events
```
```flow t-pay
flowchart TD
  UI[Pay the deposit] --> PAY[Card payment]
  PAY -->|paid| EV[Log a deposit paid]
  link EV d-events
```
```flow t-fail
flowchart TD
  UI[Pay the deposit] --> PAY[Card payment]
  PAY -->|payment step fails| ER[Error shown, request kept]
  ER -->|try again| UI
  link PAY c-dip
```
:::

:::claim{id=c-mock-look section=journey audience=po,eng,vis depth=detail status=pending}
The second mock is drawn with the tattoo app's own colours, type, corner radius and components, read from the repo, so it looks like the product and not like a wireframe.
:::

:::evidence{id=evidence-journey-qvqq section=journey audience=po,eng,vis depth=detail for=c-mock-look src=tattoo:tailwind.config.ts#L23-L57 status=pending}
The palette every screen uses: brand background, surface, text, accent, secondary, border, muted text, button and input colours
:::

:::evidence{id=evidence-journey-k5ih section=journey audience=po,eng,vis depth=detail for=c-mock-look src=tattoo:tailwind.config.ts#L19-L22 status=pending}
Body font is Space Grotesk, page titles Oswald. The mock names Space Grotesk and falls back to the system font: a mock cannot load a font
:::

:::evidence{id=evidence-journey-aqin section=journey audience=po,eng,vis depth=detail for=c-mock-look src=tattoo:src/app/layout.tsx#L165-L167 status=pending}
The page background and text come from the tailwind brand colours, not from the dark CSS variables in globals.css
:::

:::evidence{id=evidence-journey-e7k1 section=journey audience=po,eng,vis depth=detail for=c-mock-look src=tattoo:src/app/components/ui/Button.tsx#L13-L49 status=pending}
Primary and outline buttons: accent fill with white text, 8px radius, 2px accent focus ring, hover at 90 percent
:::

:::evidence{id=evidence-journey-umo3 section=journey audience=po,eng,vis depth=detail for=c-mock-look src=tattoo:src/app/components/ui/Card.tsx#L12-L18 status=pending}
Cards: surface fill, 1px border, rounded corners
:::

:::evidence{id=evidence-journey-ejaw section=journey audience=po,eng,vis depth=detail for=c-mock-look src=tattoo:src/app/components/ui/AuthInput.tsx#L109-L114 status=pending}
Inputs: 56px high, 16px side padding, 12px radius, background colour fill, accent border on focus
:::

:::evidence{id=evidence-journey-q9gx section=journey audience=po,eng,vis depth=detail for=c-mock-look src=tattoo:src/app/components/artist/ArtistPublicProfile.tsx#L443-L466 status=pending}
Profile avatar: 80px, 16px radius, accent to secondary gradient with the initial when there is no photo
:::

:::evidence{id=evidence-journey-qnpf section=journey audience=po,eng,vis depth=detail for=c-mock-look src=tattoo:src/app/components/artist/ArtistPublicProfile.tsx#L618-L632 status=pending}
The Book button on a profile: full width, bold, 12px radius
:::

:::evidence{id=evidence-journey-aepx section=journey audience=po,eng,vis depth=detail for=c-mock-look src=tattoo:src/app/components/booking/PublicBookingFormContent.tsx#L75-L133 status=pending}
Booking page: 672px centred column, header card with avatar, name, handle and a View Profile link
:::

:::evidence{id=evidence-journey-qno3 section=journey audience=po,eng,vis depth=detail for=c-mock-look src=tattoo:src/app/components/booking/PublicBookingFormContent.tsx#L137-L169 status=pending}
Form card with its intro line, and the Powered by REAP footer
:::

:::evidence{id=evidence-journey-mcce section=journey audience=po,eng,vis depth=detail for=c-mock-look src=tattoo:src/app/components/booking/BookingFormDisplay.tsx#L401-L406 status=pending}
The tinted accent banner the mock reuses for the option A note
:::

:::evidence{id=evidence-journey-yftd section=journey audience=po,eng,vis depth=detail for=c-mock-look src=tattoo:src/app/components/booking/BookingFormDisplay.tsx#L439-L444 status=pending}
Field labels: 16px semibold with a red star when required
:::

:::evidence{id=evidence-journey-awhe section=journey audience=po,eng,vis depth=detail for=c-mock-look src=tattoo:src/app/components/ui/FormErrorMessage.tsx#L9-L12 status=pending}
Error box: pale red fill, red border, dark red text (tailwind default reds, not in the config)
:::

:::risk{id=risk-journey-1 section=journey audience=po,eng,vis depth=detail status=pending}
The product's own colours miss the contrast lines (4.5 to 1 for text, 3 to 1 for the edge of a control and for a focus ring). Text: white on the accent button is 3.05 to 1, muted text on the page 3.72 to 1, accent links on the page 2.78 to 1, the red required star on a card 3.03 to 1. Edges: the input and card border is 1.42 to 1 on the page and 1.25 to 1 on a card, so an empty input is hard to see. Focus: the product's accent focus ring is 2.78 to 1 on the page and 2.46 to 1 on a card. The mock keeps the text and edge colours so it looks like the product, and draws the focus ring in the product's dark grey instead (8.69 to 1). All numbers are computed from tailwind.config.ts.
:::

:::claim{id=claim-journey-wghj section=journey audience=po,eng,vis depth=detail status=pending}
A search for the word deposit in the tattoo repo's src/app/components finds nothing, so the three deposit screens in the mock are composed from existing parts (card, button, input, error box), not copied from a real page. Other folders were not searched.
:::

:::options{id=o-form section=options audience=po,eng,vis depth=detail chosen=A caption="Three ways to raise form completion" status=pending}
criteria: effort | risk | undo
A | Shorter form (5 fields to 3) | 3 days | Fewer details for the artist | Easy, flag
B | Save progress and email a resume link | 2 weeks | Needs email consent | Medium, remove the link
C | Ask for the deposit inside the form | 3 weeks | Money flow change | Hard, payments rework
:::
