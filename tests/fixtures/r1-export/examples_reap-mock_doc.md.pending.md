# How artist profiles turn views into bookings (demo, synthetic data)

*Created 2026-12-07.*

## Problem

> Artists ask why so many people look at a profile and so few book. Where do we lose them, and is there one fix worth doing first? SYNTHETIC DATA: every number on this page is invented for a demo; nothing was read from a database.

Over 12 weeks (synthetic) about 54,000 profile views became 2,238 bookings and 1,623 paid deposits. The biggest drop is the first one: only about 14 in 100 viewers start the booking form. The second most costly moment was a single bad week in November when bookings halved.

Four events per artist profile (profile view, form start, booking, deposit paid) by week. Profile views map to PROFILE_VIEW in the analytics event table; the other three are assumed names for this demo. Weekly counts come from occurred_at buckets.

Two charts, one flow and a clickable mock of the path from profile to deposit.

## The numbers

**54,450 views.** Profile views, 12 weeks. Source: Synthetic: weekly sum of PROFILE_VIEW-shaped events. Confidence 2 of 5.

*(not reviewed)* Views and bookings rose together for six weeks, jumped in the week of 19 Oct (a featured-artists email), and bookings halved in the week of 9 Nov while views stayed normal.

> Synthetic weekly table behind both charts
>
> Source: weekly.csv, 19 Oct and 9 Nov rows. (not reviewed)

**Risk (not reviewed):** All figures are synthetic. The registry has no form-step or deposit event today, so step-level drop-off cannot be measured without adding them.

**7,705 of 54,450 views that became a form start.** Booking forms started. Source: Synthetic. Confidence 2 of 5.

**2,238 of 7,705 form starts that were sent.** Bookings sent. Source: Synthetic. Confidence 2 of 5.

**1,623 of 2,238 bookings with a deposit.** Deposits paid. Source: Synthetic. Confidence 2 of 5.

**Profile views by week (synthetic) (not reviewed)**

| week | views (views) |
| --- | --- |
| 7 Sep | 3,800 |
| 14 Sep | 3,950 |
| 21 Sep | 4,100 |
| 28 Sep | 4,000 |
| 5 Oct | 4,250 |
| 12 Oct | 4,400 |
| 19 Oct | 6,100 |
| 26 Oct | 5,200 |
| 2 Nov | 4,600 |
| 9 Nov | 4,500 |
| 16 Nov | 4,700 |
| 23 Nov | 4,850 |

Source: Views and bookings rose together for six weeks, jumped in the week of 19 Oct (a featured-artists email), and bookings halved in the week of…

**Bookings by week (synthetic). Note the dip in the week of 9 Nov (not reviewed)**

| week | bookings (bookings) |
| --- | --- |
| 7 Sep | 168 |
| 14 Sep | 175 |
| 21 Sep | 181 |
| 28 Sep | 176 |
| 5 Oct | 188 |
| 12 Oct | 197 |
| 19 Oct | 205 |
| 26 Oct | 214 |
| 2 Nov | 203 |
| 9 Nov | 112 |
| 16 Nov | 205 |
| 23 Nov | 214 |

- 19 Oct: Featured-artists email: views up 39% but bookings barely moved
- 9 Nov: Deposit step failed for most of 3 days: bookings and deposits fell by half

Source: Views and bookings rose together for six weeks, jumped in the week of 19 Oct (a featured-artists email), and bookings halved in the week of…

**Where viewers drop out, 12 weeks (synthetic)**

| step | count (events) |
| --- | --- |
| Profile views | 54,450 |
| Form started | 7,705 |
| Booking sent | 2,238 |
| Deposit paid | 1,623 |

Source: Views and bookings rose together for six weeks, jumped in the week of 19 Oct (a featured-artists email), and bookings halved in the week of…

The first step is the leak: about 14% of profile views start the form, against 29% of starts that become a booking and 73% of bookings that pay a deposit.

> Event shape read here: event_type, occurred_at, artist_profile_id; counts bucketed by week
>
> Source: tattoo/src/app/actions/admin/getAnalyticsData.ts:17

*(not reviewed)* The 19 Oct bump is traffic, not intent: views rose 39% but the share that started the form fell from 14.5% to 13%.

> PROFILE_VIEW is an event in the registry; referrer is not split in this demo
>
> Source: tattoo/src/lib/analytics/registry.ts:10. (not reviewed)

*(not reviewed)* The 9 Nov dip was a deposit-step failure, not a demand change: form starts held at 640 while deposits fell from 150 to 61.

> Synthetic table: form starts 640, deposits 61 (previous week 150)
>
> Source: weekly.csv, 9 Nov row. (not reviewed)

*(not reviewed)* Most form starts come from phones, so the form is where mobile viewers give up.

> The public form component the mobile claim is about
>
> Source: tattoo/src/app/components/booking/PublicBookingFormContent.tsx. (not reviewed)

**Conflict (open, not reviewed):** The funnel says the leak is before the form starts (14%). The mobile claim says the leak is inside the form. The data here cannot separate them: form starts have no step-level event.

Between: "The first step is the leak: about 14% of profile views start the form, against 29% of starts that become a booking and 73% of bookings that…" and "Most form starts come from phones, so the form is where mobile viewers give up.".

*(not reviewed)* Draft: artists with 5 or more portfolio pieces convert views to form starts at twice the rate of artists with fewer.

## The booking path

**How a client gets from a profile to a paid deposit. Press Play**

1. Profile view → Booking form: taps Book
2. Booking form → Booking request: fills and sends
3. Booking request → Deposit page: artist accepts
4. Deposit page → Deposit paid: pays
5. Booking form → Left: gives up
6. Deposit page → Left: card fails

**Click through: profile, booking form, deposit (invented screens) (not reviewed)**

1. Mara Voss, fine-line artist (opens here)
2. Book Mara
3. Mara accepted. Pay your deposit
4. Deposit paid

**Click through in the product's own look: profile, shorter form, request sent, deposit, failed payment, paid (mock, not built) (not reviewed)**

1. Mara Voss (opens here)
2. Book Mara Voss
3. Request sent to Mara
4. Pay your deposit
5. Payment did not go through
6. Deposit paid

Path t-start:

1. Tap Book Mara → Log a form start
2. Log a form start → Analytics event table: new event, name not decided

Path t-send:

1. Send request, 3 fields → Log a booking sent
2. Log a booking sent → Mara gets the request

Path t-pay:

1. Pay the deposit → Card payment
2. Card payment → Log a deposit paid: paid

Path t-fail:

1. Pay the deposit → Card payment
2. Card payment → Error shown, request kept: payment step fails
3. Error shown, request kept → Pay the deposit: try again

*(not reviewed)* The second mock is drawn with the tattoo app's own colours, type, corner radius and components, read from the repo, so it looks like the product and not like a wireframe.

> The palette every screen uses: brand background, surface, text, accent, secondary, border, muted text, button and input colours
>
> Source: tattoo, tailwind.config.ts, lines 23 to 57. (not reviewed)

> Body font is Space Grotesk, page titles Oswald. The mock names Space Grotesk and falls back to the system font: a mock cannot load a font
>
> Source: tattoo, tailwind.config.ts, lines 19 to 22. (not reviewed)

> The page background and text come from the tailwind brand colours, not from the dark CSS variables in globals.css
>
> Source: tattoo, src/app/layout.tsx, lines 165 to 167. (not reviewed)

> Primary and outline buttons: accent fill with white text, 8px radius, 2px accent focus ring, hover at 90 percent
>
> Source: tattoo, src/app/components/ui/Button.tsx, lines 13 to 49. (not reviewed)

> Cards: surface fill, 1px border, rounded corners
>
> Source: tattoo, src/app/components/ui/Card.tsx, lines 12 to 18. (not reviewed)

> Inputs: 56px high, 16px side padding, 12px radius, background colour fill, accent border on focus
>
> Source: tattoo, src/app/components/ui/AuthInput.tsx, lines 109 to 114. (not reviewed)

> Profile avatar: 80px, 16px radius, accent to secondary gradient with the initial when there is no photo
>
> Source: tattoo, src/app/components/artist/ArtistPublicProfile.tsx, lines 443 to 466. (not reviewed)

> The Book button on a profile: full width, bold, 12px radius
>
> Source: tattoo, src/app/components/artist/ArtistPublicProfile.tsx, lines 618 to 632. (not reviewed)

> Booking page: 672px centred column, header card with avatar, name, handle and a View Profile link
>
> Source: tattoo, src/app/components/booking/PublicBookingFormContent.tsx, lines 75 to 133. (not reviewed)

> Form card with its intro line, and the Powered by REAP footer
>
> Source: tattoo, src/app/components/booking/PublicBookingFormContent.tsx, lines 137 to 169. (not reviewed)

> The tinted accent banner the mock reuses for the option A note
>
> Source: tattoo, src/app/components/booking/BookingFormDisplay.tsx, lines 401 to 406. (not reviewed)

> Field labels: 16px semibold with a red star when required
>
> Source: tattoo, src/app/components/booking/BookingFormDisplay.tsx, lines 439 to 444. (not reviewed)

> Error box: pale red fill, red border, dark red text (tailwind default reds, not in the config)
>
> Source: tattoo, src/app/components/ui/FormErrorMessage.tsx, lines 9 to 12. (not reviewed)

**Risk (not reviewed):** The product's own colours miss the contrast lines (4.5 to 1 for text, 3 to 1 for the edge of a control and for a focus ring). Text: white on the accent button is 3.05 to 1, muted text on the page 3.72 to 1, accent links on the page 2.78 to 1, the red required star on a card 3.03 to 1. Edges: the input and card border is 1.42 to 1 on the page and 1.25 to 1 on a card, so an empty input is hard to see. Focus: the product's accent focus ring is 2.78 to 1 on the page and 2.46 to 1 on a card. The mock keeps the text and edge colours so it looks like the product, and draws the focus ring in the product's dark grey instead (8.69 to 1). All numbers are computed from tailwind.config.ts.

*(not reviewed)* A search for the word deposit in the tattoo repo's src/app/components finds nothing, so the three deposit screens in the mock are composed from existing parts (card, button, input, error box), not copied from a real page. Other folders were not searched.

## Ways to raise form completion

**Three ways to raise form completion (not reviewed)**

| Option | effort | risk | undo |
| --- | --- | --- | --- |
| **A: Shorter form (5 fields to 3) (chosen)** | 3 days | Fewer details for the artist | Easy, flag |
| B: Save progress and email a resume link | 2 weeks | Needs email consent | Medium, remove the link |
| C: Ask for the deposit inside the form | 3 weeks | Money flow change | Hard, payments rework |

## Decide

**Decision (proposed, not reviewed):** Try option A first for four weeks as an A/B on half of artists, and add form-step events so the next report can say where inside the form people stop.

> Events are sent through this hook, so steps can be logged the same way as PROFILE_VIEW
>
> Source: tattoo/src/hooks/useAnalytics.ts. (not reviewed)

**Decision:** Add form-step and deposit events to the analytics registry before the next report.

Decided by Demo on 2026-12-07. Source: verbal.

> Single place events are written
>
> Source: tattoo/src/lib/analytics/logEvent.ts. (not reviewed)
