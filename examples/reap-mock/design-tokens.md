# Design tokens: Reap (tattoo app), for mock `m-path-v2`

Read on 2026-12-07 from the `tattoo` repo. Extracted with `node dist/mock-tokens.js <tattoo> --out tokens.json` (50 tokens, 2 files), then checked against three real screens. Citations are `tattoo:path#Lstart-Lend`.

## Screens read

| Screen | File | What was taken |
|---|---|---|
| Public artist profile | `src/app/components/artist/ArtistPublicProfile.tsx#L443-L466`, `#L618-L640` | Avatar, name block, Book button, content card |
| Public booking form | `src/app/components/booking/PublicBookingFormContent.tsx#L75-L169` | Column width, header card, form card, footer |
| Booking form fields | `src/app/components/booking/BookingFormDisplay.tsx#L401-L406`, `#L439-L444` | Tinted banner, field labels |

Components: `ui/Button.tsx#L13-L49`, `ui/Card.tsx#L12-L18`, `ui/AuthInput.tsx#L109-L114`, `ui/FormErrorMessage.tsx#L9-L12`. No component library beyond these (plain tailwind classes).

## Tokens used in the mock

| Role | Token | Value | Source |
|---|---|---|---|
| Page | `colors.brand.background` | `#F8F4EC` | `tailwind.config.ts#L25` |
| Card, chip | `colors.brand.surface` | `#ECE6D9` | `tailwind.config.ts#L26` |
| Portfolio tile, hover on a mock control | `colors.brand.surfaceMuted` | `#DFD7C5` | `tailwind.config.ts#L27` |
| Text | `colors.brand.text` | `#3B3B3B` | `tailwind.config.ts#L28` |
| Button, link, focus ring, banner tint | `colors.brand.accent` | `#C2847A` | `tailwind.config.ts#L29` |
| Avatar gradient end | `colors.brand.secondary` | `#7D9C91` | `tailwind.config.ts#L30` |
| Borders | `colors.brand.border` | `#D6CEC1` | `tailwind.config.ts#L31` |
| Secondary text | `colors.text.muted` | `#837D74` | `tailwind.config.ts#L34` |
| Button text | `colors.button.text` | `#FFFFFF` | `tailwind.config.ts#L44` |
| Mock-control text, tile captions | `colors.gray.800`, `colors.brand.text` | `#4C443E`, `#3B3B3B` | `tailwind.config.ts#L55`, `#L28` |
| Paid tick | `colors.button.success` | `#6CB28E` | `tailwind.config.ts#L48` |
| Input fill | `colors.input.background` | `#F8F4EC` | `tailwind.config.ts#L51` |
| Font | `fontFamily.sans` | Space Grotesk | `tailwind.config.ts#L20` |
| Column | `max-w-2xl` | 672px | `PublicBookingFormContent.tsx#L75` |
| Breakpoint | `screens.sm` | 640px | `tailwind.config.ts#L11` |

Scale read from the class names (tailwind defaults, not in the config): spacing 4, 8, 12, 16, 24, 32px; radius 8px (`rounded-lg`: buttons, small avatar, chips), 12px (`rounded-xl`: cards, inputs, Book button), 16px (`rounded-2xl`: profile avatar, content card); type 12, 14, 16, 20px at weights 500, 600, 700; input height 56px; error reds `red-50 #FEF2F2`, `red-200 #FECACA`, `red-700 #B91C1C`, required star `red-500 #EF4444`.

## Found but not used, and why

- `--background #12181D`, `--foreground`, `--surface`, `--border`, `--accent`, `--secondary` in `src/app/globals.css#L1038-L1045` are a dark palette. The body takes its colours from the tailwind brand classes (`src/app/layout.tsx#L165-L167`), and none of the three screens read these variables. Left out.
- `fontFamily.oswald` (page titles in `ui/Typography.tsx`): the profile and booking screens set their headings in Space Grotesk. Left out.
- `colors.button.danger #D9777B`: the product's error box uses tailwind reds instead.

## Limits of this mock

- **Font.** A mock frame cannot load a font. The mock names `"Space Grotesk"` first and falls back to the system sans, so it is in Space Grotesk only on a machine that has it.
- **No photos.** Portfolio tiles are tinted blocks with a caption.
- **Invented.** The handle `@maravoss`, the portfolio captions, the euro sign, the wording on the sent, deposit, failed and paid screens. The repo's components folder has no deposit screen: those three are composed from the card, button, input and error box.
- **Changed on purpose.** The option A note uses the banner's fill and border with body text colour (the product sets banner text in the accent, 2.78 to 1). Inputs keep a 2px accent outline on focus (the product shows only a 1px border change). The tick on the paid screen is dark text on the success green (4.48 to 1; white would be 2.50 to 1).
- **"Mock control" buttons** (dashed) are not product UI: they stand in for things the client does not do (the artist accepts, the card fails).

## Contrast (computed from the values above)

| Pair | Ratio | Line |
|---|---|---|
| Text on page / on card | 10.21 / 9.01 | passes 4.5 |
| White on accent button | 3.05 | below 4.5 (kept: it is the product's button) |
| Muted text on page / on card | 3.72 / 3.28 | below 4.5 (kept, used for secondary lines only) |
| Accent link on card | 2.46 | below 4.5 (kept: View Profile) |
| Error text on error fill | 5.91 | passes |

Filed in the doc as pending risk `risk-journey-1`.
