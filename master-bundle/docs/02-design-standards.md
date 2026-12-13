# 02 · Design standards (UI / UX)

Every EPIL portal must look and behave the same. Use the components in
`client/src/components/ui.jsx` and the classes in `client/src/index.css`. Do not invent new colours or one-off styles.

## Colours

The theme lives in `client/src/index.css` (`@theme`). Tailwind's `indigo-*` scale is **re-mapped to EPIL green**,
so `bg-indigo-600` gives EPIL green everywhere. To re-brand a portal, change only these tokens.

| Token | Hex | Used for |
|---|---|---|
| `indigo-600` (primary) | `#1f6b55` | primary buttons, links, active tab underline |
| `indigo-50 / 100` | `#edf6f2` / `#d3ebe1` | soft highlights, current week row, KPI icon background |
| `side` | `#1c3a2f` | sidebar background, login gradient |
| `side-hover` / `side-active` / `side-line` | `#24473a` / `#2b5345` / `#2a4a3e` | sidebar hover, selected item, divider |
| emerald | Tailwind | done / success / on time |
| amber | Tailwind | in progress / hold / warning |
| rose | Tailwind | late / rejected / error / delete |
| sky, slate | Tailwind | info / neutral |

**FMS sheet colours** (kept from the Google Sheet so users recognise them):

| Class | Colour | Meaning |
|---|---|---|
| `fms-planned-head` / `fms-planned` | `#f1c232` / `#fff2cc` | Planned header / cells, Unique-key column |
| `fms-actual-head` / `fms-actual` | `#6aa84f` / `#d9ead3` | Step header band / Actual cells |
| `fms-late-head` / `fms-late` | `#e6907a` / `#f4cccc` | Planned-Actual-Status-Delay sub-header / behind target |

Status chips in the sheet: Done = green, In progress = amber (clickable), Late = light red (clickable),
Stopped (rejected/dropped) = solid red, Pending = grey text.
Result colours come from `results[].color` in the config (`green | amber | red | blue | slate`).

## Typography and spacing

* Font: Inter / system sans. Page title `text-xl font-semibold`, card title `text-sm font-semibold`, body `text-sm`, help text `text-xs text-slate-500`.
* Page padding `px-4 sm:px-6 py-6`, content `max-w-7xl`. Card padding `p-4`. Gaps: `gap-3` inside a form, `gap-4` between cards.
* Numbers use `tabular-nums`. Money is shown as ₹ in Indian format (`inr()`). Dates are shown as `13 Dec 26, 07:00 pm` (`fmtDate()`).

## Layout and grids

| Screen | Grid |
|---|---|
| Page | sidebar `w-64` (hidden below `lg`, opened by the ☰ button) + scrolling main area |
| KPI row | `grid-cols-2 lg:grid-cols-4` of `<Stat>` |
| Dashboard body | `xl:grid-cols-5`: Plan vs Actual takes 3 columns, MIS + late take 2 |
| Detail page | `lg:grid-cols-3`: steps + linked records take 2 columns, details + activity take 1 |
| Forms | `sm:grid-cols-2`; textareas span both columns |
| Wide tables | inside `.card overflow-x-auto`; the FMS sheet has a sticky header and a sticky first column |

## Navigation

Sidebar order, always the same: **Dashboard → Looker – My Tasks (badge = due count) → Processes (FMS)
(one item per process, in config order, with its icon) → Help: Process Guide → Settings (admin only)**.
The user's name, role and Logout sit at the bottom. Every list → detail page has a back link at the top.

## Components (use these, never raw HTML for these jobs)

| Component | Use |
|---|---|
| `Button` (`primary`, `secondary`, `ghost`, `danger`, `success`; `size="sm"`; `icon`; `loading`) | every action |
| `Card` (title, actions) | every panel |
| `Modal` (title, footer, `wide`) | add/edit forms, step update; Esc closes |
| `Field` + `.input` / `Select` | form inputs with labels; mark required with ` *` |
| `Badge`, `StatusBadge` | statuses and results |
| `Stat` | KPI numbers |
| `Tabs` | filters (Open / Closed / All, Due / Overdue / Upcoming) |
| `PageHeader` | title + subtitle + actions at the top of every page |
| `Spinner`, `Empty`, `ErrorBox`, `toast()` | loading, nothing found, errors, success messages |
| `FmsSheet`, `StepModal`, `RecordForm`, `FieldInput`, `FieldValue` | generic FMS screens driven by config |

## UX rules

1. One primary button per screen area (top right). Destructive actions ask for confirmation and are admin-only.
2. Every waiting step can be updated from three places with the same window: Looker, the sheet, the record page.
3. Show **why** something is late: the planned time, the delay in days, the doer.
4. Filters live on top of lists: status tabs, then drop-downs, then search.
5. Empty states say what to do. Errors appear in plain language next to the form.
6. Every screen must work at 390 px phone width (sidebar collapses, tables scroll sideways).
7. Use plain words that office staff use ("Click here", "Planned", "Actual"). No technical terms in the UI.

Screenshots of every standard screen are in `docs/screenshots/`.
