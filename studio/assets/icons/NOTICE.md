# Icon artwork notices

## What is in `assets/icons.svg`

32 symbols, each copied byte-for-byte from the Pocket ID icon library capture
(`icons/` in the reference archive) apart from the outer `<svg>` wrapper, which
becomes a `<symbol id="ic-…" viewBox="0 0 24 24">`. Nothing was hand-drawn, and no
Pocket ID or vendor brand mark is used: the Ingato mark in the sidebar is Ingato's own.

Each symbol carries a comment above it recording the library name, the Solar name,
the evidence class, and the product labels the capture attached to it. `source-only`
and `no label observed` are the two labels that matter for review: they mean the
glyph came from the library or from source markup, not from a control that was
seen working in the live session.

## Licences

- Solar icon set, by 480 Design, CC BY 4.0. Applies to the icon geometry
  (`icons/notices/` in the archive holds the publisher notice). Attribution:
  "Solar icon set by 480 Design, licensed CC BY 4.0."
- Pocket ID, BSD-2-Clause. Applies to the app markup and CSS the component values
  were measured from, and to any markup structure copied from the rendered HTML.
- DM Sans, Young Serif and JetBrains Mono are served from `assets/fonts/` as the
  reference archive delivers them; their own licences (SIL OFL 1.1) travel with them.

## Symbols with no observed product label

These glyphs are in the library and were used for the meaning their Solar name
states, but the capture never attached a product label to them. They are the
weakest evidence in the set and are called out in code as well:

- `ic-home` (home-2-bold-duotone)
- `ic-key` (key-minimalistic-bold-duotone)
- `ic-policy` (shield-check-bold-duotone)
- `ic-close-bold` (close-bold)
- `ic-check` (check-bold)
- `ic-warn` (danger-triangle-bold-duotone)
- `ic-info` (info-circle-bold-duotone)
- `ic-lock` (lock-bold-duotone)
- `ic-refresh` (refresh-bold-duotone)
- `ic-tag` (tag-bold-duotone)
- `ic-verified` (verified-check-bold-duotone)

## Full inventory

| symbol | library name | Solar name | evidence | label observed |
|---|---|---|---|---|
| `ic-home` | home-2-bold-duotone | home-2-bold-duotone | measured markup | none observed |
| `ic-create` | Create API key | add-circle-bold | measured markup | yes |
| `ic-key` | key-minimalistic-bold-duotone | key-minimalistic-bold-duotone | measured markup | none observed |
| `ic-key-solid` | Login code created 12:04 AM · Static API key · pocketid-demo-436521a7 Static API key P poc | key-bold-duotone | measured markup | yes |
| `ic-log` | Audit log Audit log | document-text-bold-duotone | measured markup | yes |
| `ic-policy` | shield-check-bold-duotone | shield-check-bold-duotone | measured markup | none observed |
| `ic-settings` | Configuration Configuration | tuning-2-bold-duotone | measured markup | yes |
| `ic-search` | Search or jump to… | magnifier-linear | measured markup | yes |
| `ic-more` | Actions for Kimai | menu-dots-bold | measured markup | yes |
| `ic-close` | Close | close-linear | measured markup | yes |
| `ic-close-bold` | close-bold | close-bold | measured markup | none observed |
| `ic-check` | check-bold | check-bold | measured markup | none observed |
| `ic-check-circle` | Backdrop Floats over your sign-in background | check-circle-linear | measured markup | yes |
| `ic-copy` | Copy Issuer | copy-bold | measured markup | yes |
| `ic-arrow-right` | Next | alt-arrow-right-linear | measured markup | yes |
| `ic-arrow-left` | Previous | alt-arrow-left-linear | measured markup | yes |
| `ic-chevron` | Page size | alt-arrow-down-linear | measured markup | yes |
| `ic-warn` | danger-triangle-bold-duotone | danger-triangle-bold-duotone | measured markup | none observed |
| `ic-info` | info-circle-bold-duotone | info-circle-bold-duotone | measured markup | none observed |
| `ic-lock` | lock-bold-duotone | lock-bold-duotone | measured markup | none observed |
| `ic-refresh` | refresh-bold-duotone | refresh-bold-duotone | measured markup | none observed |
| `ic-device` | Headless Chrome on Linux This device · Unknown | monitor-bold-duotone | measured markup | yes |
| `ic-sun` | Light | sun-2-linear | measured markup | yes |
| `ic-moon` | Dark | moon-linear | measured markup | yes |
| `ic-collapse` | Collapse sidebar | panel-left-close-linear | measured markup | yes |
| `ic-user` | Users Users | user-linear | measured markup | yes |
| `ic-sort` | Sort by | sort-vertical-linear | measured markup | yes |
| `ic-columns` | Columns | tuning-2-bold | measured markup | yes |
| `ic-activity` | Activity Activity | history-bold-duotone | measured markup | yes |
| `ic-tag` | tag-bold-duotone | tag-bold-duotone | measured markup | none observed |
| `ic-verified` | verified-check-bold-duotone | verified-check-bold-duotone | measured markup | none observed |
| `ic-reset` | Reset to default | restart-bold | measured markup | yes |
