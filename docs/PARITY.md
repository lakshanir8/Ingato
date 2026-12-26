# Reference parity — measured, not impressioned

The studio's shell and components are matched to **Pocket ID** (github.com/pocket-id/pocket-id, tag
v3.4.0, main at 2026-12-24). Every number below was read out of that source, not off a screenshot.
The files read, all at the paths inside that repo:

| What | File |
| --- | --- |
| Shell geometry | `frontend/src/app.css` |
| Semantic tokens, radii, type, motion | `packages/ui/src/lib/theme.css` |
| Navigation model | `frontend/src/lib/components/shell/nav-items.ts` |
| Desktop sidebar | `frontend/src/lib/components/shell/variants/app-sidebar.svelte` |
| Phone bar and drawer | `frontend/src/lib/components/shell/phone-nav.svelte` |

## 1. Shell geometry

| Token | Value |
| --- | --- |
| `--sidebar-w` | 256px |
| `--rail-w` | 60px (collapsed) |
| `--col-content` | 1120px |
| `--table-id-max` | `clamp(240px, 36vw, 440px)` |
| Sidebar padding | 12px inline, 16px top, 12px bottom |
| Sidebar edge | `inset -1px 0 0 var(--border)` — a hairline, no radius, full `100dvh` |
| Brand row | 42px, logo 24px |
| Nav row | 36px, `radius-sm`, 14px medium, icon 17px, gap 12px, padding-start 16px expanded / 9.5px in the rail |
| Nav row gap | 2px |
| Group heading | 13px / 18px / 600, `--fg-muted`, padding 0 16px 8px; slot 38px for the first group, 46px after |
| Selected row | one `--fill-selected` fill, `h-9`, `radius-sm`, that slides to the active row; active icon `--primary-control`, label semibold |
| Bottom cluster | `inset 0 1px 0 var(--border)`; version 12px/20px tabular; account row; 36px collapse toggle |

## 2. Tokens (the Mono theme, both modes)

Heights: `--h-xs` 26, `--h-sm` 34, `--h-md` 42, `--h-xl` 48, `--row-dense` 36, `--row` 44.
Widths: dialogs 420 / 480 / 560, sheet 560, palette 640, toast 340.

Radii: xs 6, sm 10, md 12, lg 16, xl 20, 2xl 24, 3xl 28, 4xl 32.

Type: display-l 34/42, display-m 28/36, display-s 22/30, title 18/26 600, heading 15/22 600,
body-l 17/26, body 15/22, control 14. Fonts: DM Sans (sans), Young Serif (display), JetBrains Mono.

Motion: fast 120ms, base 200ms, slow 280ms, unfold 420ms; rise 4px; press-scale .98; pop-scale .96.

Colour, light → dark:

| Token | Light | Dark |
| --- | --- | --- |
| canvas | #ffffff | #000000 |
| surface | #ffffff | #000000 |
| surface-raised | #ffffff | #121212 |
| surface-sunken | #f5f5f5 | #0e0e0e |
| fill-muted | #f2f2f2 | #171717 |
| fill-hover | #eeeeee | #1a1a1a |
| fill-row-hover | #fafafa | #0c0c0c |
| fill-selected | #ebebeb | #1f1f1f |
| border | #e8e8e8 | #1f1f1f |
| border-strong | #8c8c8c | #6b6b6b |
| fg | #0a0a0a | #ededed |
| fg-muted | #5e5e5e | #a1a1a1 |
| fg-subtle | #a3a3a3 | #5c5c5c |
| sidebar | #fafafa | — (same as surface) |
| primary | #0a0a0a | — |
| ring | #0a0a0a | — |

## 3. Icons

Pocket ID uses the **Solar** set (`@iconify-json/solar`), and splits it by job:

- Navigation: `bold-duotone` — `user-id-bold-duotone`, `widget-bold-duotone`,
  `history-bold-duotone`, `user-bold-duotone`, `users-group-rounded-bold-duotone`,
  `blocks-bold-duotone`, `code-bold-duotone`, `server-bold-duotone`, `document-text-bold-duotone`,
  `tuning-2-bold-duotone`.
- Chrome and actions: `linear` — `magnifier-linear`, `panel-left-close-linear`,
  `panel-left-open-linear`, `round-alt-arrow-up-linear`.

Sizes: 17px in a nav row, 24px logo, 16px in the sidebar search button, 20px in the phone bar.

## 4. Navigation model

Two groups, in this order, and no others: **Account** (My account, My apps, Activity) and
**Administration** (Users, Groups, Clients, Claim mappings, APIs, Audit log, Configuration), the
second only for an admin. The active destination is the longest matching href. The sidebar, the rail
and the phone drawer all read the same list — one model, three renderings.

## 5. Phone

- 52px sticky bar, `--sidebar` ground, z-nav: 36px menu button, 24px logo, wordmark at `text-heading`.
- Drawer: fixed, `width: min(320px, calc(100% - 56px))`, `--sidebar` ground, 1px edge, safe-area
  padding top and bottom, 52px head row with logo, wordmark and a 36px close button.
- Inside the drawer: a search pill (40px, `radius-md`, `--fill-muted`, inset 12px), then the same two
  groups (heading 13px, padding 16px top 8px bottom, rows 36px with 20px icons), then the version line.

## 6. Where the studio stands against this

Measured from `studio/assets/shell.css` and `studio/index.html` at `a1df9d1`:

| Item | Reference | Studio today |
| --- | --- | --- |
| Sidebar width / rail | 256 / 60 | 256 / 60 — matches |
| Sidebar edge | hairline, no radius | hairline, no radius — matches |
| Nav row height / radius | 36 / 10 | 36 / `radius-sm` — matches |
| Nav icon | 17px, gap 12 | 20px, gap 10 — **differs** |
| Nav row padding-start | 16px expanded | 10px — **differs** |
| Group heading | 13/18/600, 0 16px 8px, slot 38/46 | 13/18/600, 16px 10px 8px — **padding differs** |
| Selected row | one sliding fill | per-row painted fill — **differs** |
| Sidebar search | 36px button beside the title | present, 36px — matches |
| Bottom cluster | version line, account row, collapse | theme switch, account chip, collapse toggle — the switch is the studio's own, kept as it is |
| Phone bar | 52px, menu, logo, wordmark | 52px, same parts — matches |
| Phone drawer width | `min(320px, 100% - 56px)` | same — matches |
| Phone search pill | 40px, `radius-md` | to be checked in the drawer build |

## 6a. First cut, applied at 2026-12-25

Three of those diffs are numeric and are now in `studio/assets/shell.css`:

- nav icon 20px → **17px** (`flex: 0 0 auto`, no opacity: the reference's duotone icons are not dimmed);
- nav row gap 10px → **12px**, row padding 10px → **16px** start, matching the reference's expanded row;
- group heading padding `16px 10px 8px` → `20px 16px 8px`, first group `12px` top, which gives the
  reference's 46px and 38px heading slots.

Also applied: the active row's label takes the reference's semibold weight and its icon takes
`--primary-control` (`app-sidebar.svelte`, `phone-nav.svelte`), in the rail and in the phone drawer.

Checked and already at parity, so left alone: the drawer's search pill (40px, `radius-md`,
`--fill-muted`, inset 12px, 10px gap) and the drawer's rows (40px, 12px gap and padding, 15px text,
`radius-sm`, semibold when active). The studio already had a 60px collapsed rail and a 36px sidebar
search button, both as the reference has them.

Still open, and next: the reference slides one selected fill where the studio paints each row — the
same pixels at rest, a different motion — and the rest of the component set (buttons, inputs, tables,
badges, dialogs) has not yet been measured against the reference's own components. Nothing else on
the shell differs, and no surface is redesigned.

## 7. What could not be judged today

The register's D1 database is over the free-tier daily row-read limit on the account that hosts the
test worker, so `/api/health` answers `ok:false, store:"absent"` and every populated screen renders
its empty state. That resets at 00:00 UTC (05:30 IST). Populated surfaces are judged after the reset,
not before — an empty table today is a quota symptom, not a styling one.

The test worker's token provider is also a mock (`provider:"mock", demo:true`): the forge cannot be
proved end to end there, and no report should claim a mint that did not happen.

## 8. Components below the shell (measured, not yet applied)

Read from `packages/ui/src/lib/components/`:

**Button** (`button/button.svelte`): `rounded-sm`, 14px medium, gap 8px, default `h-md` 42px with
16px padding, `sm` 34px with 12px padding, icon 16px, press-scale .98, disabled opacity .45, hover
drawn as an overlay (`primary-hover` for the default variant, a `primary/6` wash for secondary and
outline). Variants: default, secondary, outline, ghost, destructive, inverse, link.

Studio's `.btn` today: 42px, 16px padding, `radius-sm`, 14px medium, gap 8px, `.btn-sm` 34px/12px —
**matches**, except that its hover is a flat colour swap where the reference layers a hover fill over
the base so the base stays visible.

**Badge** (`badge/badge.svelte`): tag form is 22px tall, `rounded-xs` (6px), 1px `--border`, 8px
inline padding, `text-micro`, 12px icons. Status form is a dot plus text: dot 8px, gap 6px, 14px
text, no pill ground.

Studio's `.chip`: 22px tall, 8px padding, `text-micro` — matched height and padding, and was a 999px
pill with a 6px dot. **Now applied** (25 Dec): the radius is `--radius-xs` (6px) and the dot is 8px,
matching the reference's tag and status geometry. The soft ground the studio gives each status is
kept: the reference's status badge is ground-free, and dropping the ground would change the reading
of every status row, so that one stays as it is until he says otherwise.

**Input** (`input/input.svelte`, `filledFieldClass`): 42px, `radius-sm`, 14px inline padding, 15px
text, transparent border on `--fill-muted`, hover to `--fill-hover`, and on focus the border takes
`--ring`, the ground lifts to `--surface` and a 3px `--ring-halo` sits outside it; invalid takes the
danger border. **Applied**: the studio's fields had no hover state and focused with a darker border
only, so focus read as nothing on a light page. They now hover and lift as the reference does.

**Table** (`table/table-head.svelte`, `table-cell.svelte`): head 40px on `--surface-sunken` in 12px
caption `--fg-muted` with 16px padding and `radius-sm` on the end cells; cell `--row-2line` (52px),
16px padding, vertically centred. The studio's table already matches both exactly, so nothing
changed.

**Dialog and the rest of the component set** are not measured yet.
