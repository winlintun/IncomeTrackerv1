# IncomeTracker — Personal Ledger (`/dashboard-v2`)

A Riso Ledger redesign of the IncomeTracker dashboard, built inside the existing Flask
application. It covers the complete personal-finance loop: overview, performance, income, expenses,
budgets, jobs, targets and notes.

## Target setup

| Choice | Decision |
| --- | --- |
| Where it lives | **Option A — inside the existing Flask app:** `/dashboard-v2` is now the default (`/` redirects here); legacy console at `/classic` |
| Mode | **Full read-write CRUD** for jobs, income, expenses, budgets, targets and notes |
| Theme | **Light + Dark mode toggle** (shares the `theme` localStorage key with the classic app) |

Because the page is served by Flask on the same origin, no CORS or Bearer-token auth is needed.
Mutating requests reuse the existing session cookie and `static/js/csrf.js` wrapper. The new page
stays inside the existing Content-Security-Policy: it only loads scripts from `self`,
`cdn.jsdelivr.net` (Chart.js 4.4.7) and `unpkg.com` (Lucide 0.468.0), and fonts from Google Fonts.

The Personal Ledger is now the default product: `/` redirects to `/dashboard-v2` and `/notes`
redirects to `/dashboard-v2?view=notes`. Authentication (sign in, register, forgot password and
reset password) lives inside the Personal Ledger. The separate classic notes page and its assets
were removed. The original dashboard remains at `/classic` as a legacy admin fallback, linked from
the Personal Ledger sidebar as **Admin console** (`/classic?view=admin`) for admins.

---

## 1. Design direction

**Mood:** a **Riso Ledger** — a risograph-printed accounting worksheet. Blueprint grid paper,
cobalt ink, a marigold highlighter band, jade income and vermilion expense. Slips and panels sit
flat on the page with crisp ruled borders and hard offset shadows, not floating soft-shadow cards.

### Typography

| Role | Family | Usage |
| --- | --- | --- |
| Display | **Bricolage Grotesque** (600–800) | Greetings, page titles, KPI values, modal titles, job names, note titles |
| Interface | **IBM Plex Sans** (400–700) | Body copy, buttons, forms, tables, navigation, labels and metadata |

Headings are tracked tight and weighty; `.eyebrow` labels are sentence-case with a small square
marker rather than wide-tracked uppercase. Emphasis inside titles uses colour and weight, never a
single italic accent word. Figures use tabular numerals.

### Color palette

| Token | Light | Dark | Role |
| --- | --- | --- | --- |
| `--bg` | `#E9EFF7` | `#0A1020` | Blueprint grid paper canvas |
| `--surface` | `#FFFFFF` | `#111A30` | Ledger slips and modals |
| `--surface-2` | `#F2F6FC` | `#16223E` | Inputs, inset panels |
| `--ink` | `#101B36` | `#F2F6FF` | Primary text and border ink |
| `--muted` | `#52617F` | `#9CADD0` | Secondary text |
| `--line` | `#C7D3E5` | `#263859` | Ruled borders and dividers |
| `--accent` | `#2447E8` | `#7C97FF` | Cobalt primary actions, links, focus |
| `--gold` | `#E0A21A` | `#FFD166` | Marigold highlights, active tabs, pinned notes |
| `--chart-income` | `#0D8C6D` | `#2ED3A6` | Jade income series and positive states |
| `--chart-expense` | `#E24A32` | `#FF8066` | Vermilion expense series and overspend |
| `--amber` | `#C98A12` | `#F0B74E` | Budget watch state |
| Sidebar | `#101B36 → #0B1328` | `#070D1B → #050914` | Always-dark navy ledger spine |
| Feature panels | `#101B36` / `#2447E8` | `#101B36` / `#2447E8` | Navy onboarding and budget hero; cobalt target hero and feature KPI |
| Category · Daily | `#0D8C6D` | `#2ED3A6` | Coffee/transport icon, donut, budgets |
| Category · Bills | `#6B5CE7` | `#A99BFF` | File icon, donut, budgets |
| Category · Work | `#D99A12` | `#FFD166` | Laptop icon, donut, budgets |
| Category · One-time | `#E24A32` | `#FF8066` | Bag icon, donut, budgets |

Navy and cobalt feature panels anchor the layout in both themes. Every pair was chosen for
legibility in light and dark modes; category swatches pair bright chart fills with darker
`--cat-*-ink` inks for text and icons, and the chart palette is read from CSS variables so charts
re-render correctly when the theme changes.

### Layout

- **Desktop (≥1080px):** fixed 272px sidebar, sticky 74px translucent topbar, fluid content area
  capped at 1600px. A 12-column bento grid drives the overview.
- **KPI row:** 4-up above 1180px → 2-up → 1-up at 640px.
- **Bento spans:** cashflow 8 + target pace 4; spending mix 4 + budget health 4 + income by job 4;
  pinned notes 5 + recent activity 7. Below 1180px the grid becomes two columns (expense/budget,
  jobs/notes pairs; cashflow, pace and activity full width); below 820px everything stacks.
- **Desktop rail:** the sidebar can be collapsed to an 84px icon rail (persisted in localStorage);
  main content and topbar progress expand smoothly with it. On mobile the drawer always opens full
  width.
- **Tablet (≤1080px):** sidebar becomes an off-canvas drawer with scrim, close button, focus trap
  and `inert`/`aria-hidden` handling while closed; the menu button appears in the topbar and Escape
  restores focus to it.
- **Mobile (≤720px):** data tables reflow into two-column ledger cards (date/amount, source,
  actions) without horizontal scrolling. Toolbars wrap, chart legends move under titles, and the
  chart summary stacks. At ≤420px the topbar primary action collapses to an icon.
- **Breakpoints:** 1319, 1180, 1080, 980, 820, 720, 640, 420, 360px.

### Navigation

The sidebar is grouped into three **expandable/collapsible menu groups** (state persisted in
`localStorage`); navigating to a view auto-expands its group, and collapsed groups are `inert` so
hidden links cannot be tabbed to. Collapse the whole sidebar on desktop with the topbar rail button.

- **Workspace** — Overview, Performance, Income, Expenses
- **Planning** — Targets, Budgets, Jobs
- **Library** — Notes, plus Admin console for admins
- **Monthly pulse card** — selected month, target %, bar, earned vs target, pace label, days left;
  when no target exists it becomes a one-click “Set a target” prompt (hidden in the collapsed rail).
- **Footer** — User avatar/name/role and sign out. Admin users also see **Admin console**, which
  links to the legacy `/classic?view=admin` fallback; non-admin users do not see any legacy link.

The topbar carries the current section, a month navigator (previous, native month picker, next,
Today), theme toggle and a contextual primary action (`Log income`, `Add expense`, `Add job`,
`Edit budgets`, `New target`, `New note`, etc.). In Targets, the header offers `New target` and
`Edit target` side by side; the topbar action always starts a new target for the next open month.
View and month are reflected in the URL (`/dashboard-v2?view=income&month=2026-11`) for shareable,
bookmarkable, back-button-safe state.

### KPI cards

1. **Net savings** — income − expenses; sparkline of the selected trend window's net; MoM delta
   badge (green when up, rose when down; falls back to a currency delta when the prior month had no
   positive baseline); savings rate as % of income.
2. **Total income** — month total, sparkline, MoM %, entry count, top earning source.
3. **Total expenses** — month total, sparkline, MoM % with inverted good/bad semantics, expense
   count, share of spending in budgeted categories used.
4. **Target progress (feature panel)** — earned/target %, progress bar, pace status pill
   (Hit / Ahead / On track / Behind / Missed / Upcoming), remaining or over amount, quick adjust
   link. When no target exists it shows a clear “Set target” call to action.

### Performance (executive) view

The **Performance** view turns the same real data into a rolling executive review. IncomeTracker's
schema has no customer-acquisition or retention tables, so those metrics are intentionally **not
invented**; instead the view maps the business-dashboard questions onto the real personal-finance
fields:

| Executive question | IncomeTracker metric |
| --- | --- |
| Revenue | Income over the selected window |
| Profit | Net profit = income − expenses |
| Margin | Net margin = net profit ÷ income |
| Growth | Momentum: most recent 3 months vs the prior 3 months (income, expenses, net) |
| Goal attainment | Target hit rate over completed months with a target in the window |
| Cost control | Budget check for the selected month (categories on track / watch / over) |
| Concentration risk | Top job's share of selected-month income |

It includes four period KPIs with sparklines and momentum badges, a large income/expense/net chart,
a “Signals that matter” scorecard with good/watch/bad/neutral states and a green “All clear” state
when nothing needs attention, a net-margin-by-month area chart, and a detailed month-by-month table
(income, expenses, net, margin, target status, open-overview action). A `6M / 12M / 24M` switch
drives both views' date windows; the choice persists in localStorage and is sent to the API as
`months=`.

### Data visualizations

- **Cashflow trend (6M / 12M / 24M)** — Chart.js mixed bar + line: income bars (jade),
  expense bars (vermilion) and a marigold net line, with smooth entry animations, index-mode custom
  tooltips (month title, each series value), compact `NT$` axis ticks, responsive resizing and a
  three-part insight footer (avg. monthly net, strongest month, savings rate). Range buttons refetch
  the summary and redraw the chart; the range is reflected in labels and tick density.
- **Target pace ring** — accessible SVG donut with percentage in the centre; beside it a plain
  language pace message and projected finish. Stats row: projected finish, daily/per-workday
  amount needed, days left.
- **Expense breakdown donut** — SVG-overlaid Chart.js doughnut with centred total, smooth rotation
  animation, hover tooltips and a clickable legend (click a category to open the Expenses ledger
  pre-filtered to it) sorted by spend with amounts and percentages.
- **Budget health** — four category rows with status-coloured bars (ok / warning / over / unset),
  amounts and remaining or over-limit text.
- **Income by job** — relative-share bars in each job's own colour, amount, entries, share; each
  row is a button that opens the Income ledger filtered to that job.
- **KPI sparklines** — inline SVG area/line sparklines, no chart library overhead.
- **Budget studio** — large overall-usage ring in the navy hero plus four category cards with
  80% watch markers; tag intelligence bars for the top eight tags.
- **Target hero** — large SVG ring, progress bar, earned/remaining/projected/daily-needed stats.
- **Performance charts** — large period income/expense/net chart plus a net-margin-by-month area
  chart, both with tooltips, responsive sizing and the same chart palette/theming.
- **Loading skeletons** — layout-matched shimmer placeholders for each view: KPI cards, chart/card
  grids, stat strips, filter chips, table rows, budget cards, job cards, target rows, note cards and
  the Performance charts/signals/table. The shell stays real while only the content area loads.
- **Income ledger charts** — daily income bars for the selected month (tooltips with date, amount
  and entry count; best day, active days, avg per active day) and an income-by-job doughnut with a
  clickable legend that filters the ledger by source.
- **Expense ledger charts** — daily expense bars for the selected month (tooltips with date, amount
  and entry count; heaviest day, active days, avg per active day) and an expenses-by-category
  doughnut with a clickable legend that filters the ledger by category. Charts and tables share the
  same month data, and the active legend row stays highlighted.
- **Auth flows** — one branded auth screen switches between **Sign in**, **Create account**
  (auto-signs in after registration), **Forgot password** (generates a 30-minute code via the
  existing API) and **Reset password** (username + code + new password), with contextual notices,
  inline validation and the same theme toggle. Reset codes are retrieved by an administrator from
  the Admin Panel; the plaintext code is never logged or emailed. Registration and login use the existing server-side
  rate limiter and CSRF wrapper; a 403 token error refreshes and retries.
- **Empty states** — first-run onboarding steps (add job → auto-opens log income), empty ledgers,
  no budgets, no targets, no notes, search with no matches, no tags, no margin data, all-clear
  Performance state, and error states with retry.

### Component structure

`templates/dashboard_v2.html` is a thin shell (CSRF meta, font/chart/icon includes, theme bootstrap,
boot splash, toast and modal roots). `static/css/dashboard-v2.css` holds the design tokens and all
components. `static/js/dashboard-v2.js` is a dependency-light module organised as:

- primitives and formatters (`money`, `formatMonth`, `esc`, SVG sparkline/ring helpers)
- theme, API wrapper, toast system, session handling
- auth screen
- shell (grouped/collapsible sidebar, collapsible desktop rail, topbar, monthly pulse) and URL
  router/loader, range filter state and layout-matched skeletons
- modal framework (focus trap, Escape/backdrop close, busy states, inline errors)
- view renderers: `renderOverview`, `renderPerformanceView`, `renderIncomeView`,
  `renderExpensesView`, `renderBudgetsView`, `renderJobsView`, `renderTargetsView`,
  `renderNotesView`
- modal builders and submit handlers for every resource
- delegated click/submit/input/keyboard event wiring (no inline JS handlers in generated markup)

All user content is escaped before interpolation; charts and colors are fed from validated CSS
tokens or hex-checked job colors.

---

## 2. Backend additions

### `GET /api/dashboard/summary?month=YYYY-MM&today=YYYY-MM-DD&months=6` (new, authenticated)

One aggregated read that powers the overview, Performance view and sidebar pulse without loading raw
ledgers. `month` defaults to the current UTC month; optional `today` lets the browser's local date
drive pacing (`YYYY-MM-DD`); optional `months` (integer 1–24, default 6) sets the trailing cashflow
window and is echoed as `trend_months`. All parameters are strictly validated. Every query is
scoped to `current_user.id`.

```jsonc
{
  "month": "2026-12",
  "today": "2026-12-25",
  "previous_month": "2026-11",
  "trend_months": 6,
  "kpis": {
    "income":   { "total": 50600.0, "count": 20, "previous": 56925.0, "change_amount": -6325.0, "delta_percent": -11.1 },
    "expenses": { "total": 40180.0, "count": 24, "previous": 35200.0, "change_amount": 4980.0, "delta_percent": 14.1,
                  "budget_limit": 49500.0, "budgeted_spend": 40180.0, "budget_used_percent": 81.2 },
    "net":      { "total": 10420.0, "previous": 21725.0, "change_amount": -11305.0, "delta_percent": -52.0,
                  "savings_rate": 20.6 }
  },
  "target": {
    "set": true, "id": 5, "amount": 56000.0, "work_days_per_week": 5.0,
    "earned": 50600.0, "remaining": 5400.0, "percent": 90.4, "status": "ahead",
    "days_in_month": 31, "days_elapsed": 25, "days_remaining": 6, "expected_percent": 80.6,
    "projected": 62744.0, "daily_needed": 1080.0,
    "pacing_unit": "workday", "work_days_remaining": 5.0, "is_achieved": false
  },
  "cashflow": [
    { "month": "2026-07", "income": 31950.0, "expenses": 35200.0, "net": -3250.0 }
    // …`months` entries (default 6), ending in the selected month
  ],
  "expenses": {
    "total": 40180.0,
    "by_type": { "daily": 7750.0, "bills": 18180.0, "work": 9470.0, "one-time": 4780.0 },
    "by_tag": { "home": 20090.0, "tools": 9470.0, "food": 6660.0 },
    "budgets": { "daily": { "id": 1, "limit_amount": 12000.0, "spent": 7750.0, "remaining": 4250.0,
                            "percent": 64.58, "status": "ok" } /* …all four categories */ }
  },
  "jobs": [
    { "id": 1, "name": "Freelance Design", "color": "#0a7359", "hourly_rate": 600.0,
      "hours_per_day": 6.0, "estimated_daily": 3600.0, "month_income": 32175.0,
      "month_entries": 9, "share_percent": 63.6 }
  ],
  "recent_transactions": [
    { "kind": "expense", "id": 24, "date": "2026-12-24", "amount": 180.0, "title": "Morning coffee",
      "description": "Morning coffee", "expense_type": "daily", "tags": ["coffee", "food"] },
    { "kind": "income", "id": 83, "date": "2026-12-18", "amount": 3600.0, "title": "Freelance Design",
      "job_id": 1, "job_name": "Freelance Design", "job_color": "#0a7359" }
  ],
  "notes": {
    "total": 5,
    "pinned": [ { "id": 1, "title": "Rate review — Q1", "content": "…", "pinned": true,
                  "created_at": "…", "updated_at": "…" } ]
  }
}
```

Pacing rules:

- Past month: `days_elapsed = days_in_month`, `days_remaining = 0`; achieved if earned ≥ target,
  otherwise `behind` (UI labels this “Missed target”).
- Current month: `days_elapsed = today.day`, `expected_percent = days_elapsed / days_in_month × 100`,
  `projected = earned / (days_elapsed / days_in_month)`. Status is `achieved` when earned ≥ target;
  otherwise `ahead` / `on_track` / `behind` using a ±5 percentage-point band around
  `expected_percent`.
- Future month: `scheduled`, projected 0, no elapsed days.
- `daily_needed = remaining / days_remaining` (or remaining over the number of remaining working
  days when `work_days_per_week` is set). Working days count weekdays with fractional weights
  (e.g. 4.5 = Mon–Thu full + half of Friday), starting today for the current month.
- Zero-amount targets are treated as already achieved (100%), in current, past and future months.
  A future month that is already funded is likewise reported as `achieved`.
- Closed-month copy is based on `selected month < today's month`, not on `days_remaining`, so the
  last day of the current month is still shown as in progress with a live daily-needed figure.
- Budget usage compares **only spending in categories that have a limit** against the sum of those
  limits (`budgeted_spend / budget_limit`). Spending in unbudgeted categories is shown separately
  and never makes a configured category look over. A zero-value limit is a zero-spend ceiling: any
  spend against it is `over`, `percent` is `null`, and the UI labels it “Zero limit”.
- MoM `delta_percent` is `null` when there is no meaningful prior baseline; the UI then falls back
  to a currency change badge. Net-savings delta percent is only shown when the previous net was
  positive.
- Configurable cashflow windows (default 6 months; the UI offers 6/12/24, the API accepts 1–24)
  use `substr(date, 1, 7)` grouping, which works on both PostgreSQL and SQLite. Mixed
  income/expense recent activity is merged by date, creation time and id.

### Refactors and small API improvements

- `routes/expenses.py`: extracted `build_expense_stats(user_id, month)` and reused it in both
  `/api/expenses/stats` and `/api/dashboard/summary` so budget calculations cannot drift.
- `routes/targets.py`: sending `"work_days_per_week": null` now explicitly clears the optional
  field; omitting it keeps the existing value. Previously there was no way to remove it after it
  had been set. Invalid values still return 400.
- `static/js/dashboard-v2.js` API wrapper: a `403` CSRF failure (for example after the session
  cookie expires in another tab) refreshes the token and retries the request once; the retry then
  reaches `@login_required` and returns `401`, which opens the sign-in gate instead of leaving a
  dead-end error. CSRF errors on login itself are retried the same way.
- Target month is locked while editing (delete and recreate to move a goal), so an edit cannot
  silently overwrite another month's target. Explicit `0` in the income modal is rejected; leave
  the amount blank to use the job default, or enter an amount above zero.
- The mobile sidebar is marked `inert`/`aria-hidden` while closed, traps focus while open, makes
  the main content inert, and restores focus to the menu button on close/Escape.
- `routes/pages.py`: `/` redirects to `/dashboard-v2`, `/classic` serves the legacy console,
  `/notes` redirects to `/dashboard-v2?view=notes`, and `/dashboard-v2` serves the Personal Ledger.
- `routes/notes.py`: the old `/notes` page route was removed; the notes API is unchanged.
- `routes/__init__.py`: registered the new `dashboard_bp`.
- `static/js/app.js`: legacy console links now respect the `/classic` base, Notes links point to
  `/dashboard-v2?view=notes`, and admin navigation stays inside `/classic?view=admin`.
- Removed `templates/note.html`, `static/css/notes.css`, `static/js/notes.js` (replaced by the
  Personal Ledger notes workspace).

### Why no CORS or Bearer token?

A separate React/Next frontend would have required Flask-CORS, cross-site cookie settings
(`SameSite=None; Secure`) or a Bearer-token scheme, plus exposing the CSRF header to the browser.
Building the route inside Flask keeps the existing session + CSRF protections intact and avoids
those changes entirely.

### Suggested next aggregated endpoints (not required for v2)

If the product grows into heavier analytics or a separate frontend, these would be the clean next
steps:

- `GET /api/dashboard/summary?month=YYYY-MM&months=12&include=trend,tags` — configurable window
  and optional sections to avoid over-fetching.
- `GET /api/dashboard/category-history?months=6` — per-category monthly totals for a stacked
  category trend chart.
- `GET /api/dashboard/insights?month=YYYY-MM` — server-computed anomalies and suggestions
  (largest unusual expense, budget runway, projected target shortfall) if insight logic becomes
  more complex than presentation math.
- If a standalone frontend is ever split out: token-based auth with `Authorization: Bearer`,
  short-lived access tokens, explicit CORS origin allow-list, and CSRF exemption only for
  token-authenticated routes.

---

## 3. Step-by-step implementation plan (priority order)

### P0 — Foundation and the daily answer (shipped)

1. Add `/api/dashboard/summary` with tests for auth, validation, KPI math, target pacing,
   configurable trailing cashflow windows, budgets, job shares, recent activity, notes, zero/future
   targets and user scoping.
2. Extract `build_expense_stats` and allow clearing `work_days_per_week`; add regression tests.
3. Add `/dashboard-v2` template, design tokens, fonts, theme bootstrap and CSP-safe asset includes.
4. Build the auth gate, shell (sidebar/topbar), URL state, month navigator and shared formatting.
5. Build the Overview: onboarding banner, four KPI cards, cashflow chart, target pace ring,
   spending donut, budget health, income by job, pinned notes, recent activity.
6. Add loading skeletons, error state, toasts, empty states and responsive layouts down to 360px.

### P1 — Complete the ledger loop (shipped)

7. Income view: stat strip, job filter chips, desktop table/mobile cards, create/edit/delete
   modal with automatic job default amounts and month auto-switch when a date crosses months.
8. Expense view: stat strip, category chips, tag filter, tags, create/edit/delete modal.
9. Budgets view: dark overall hero with ring, four category cards with 80% marker, tag
   intelligence; modal to set/update/remove all four limits with combined validation.
10. Targets view: focus hero with pace copy/stats, history list with actuals per month and
    work-day notes, create/edit/delete (month locked on edit), automatic month adoption for new
    targets, and status parity with the summary API (zero-value and already-funded targets count
    as achieved).

### P2 — Planning and library (shipped)

11. Jobs view: stat strip, profile cards with contrast-aware avatars, colour swatches, CRUD,
    “View income” deep-link into the filtered income ledger, and friendly 409 handling when a job
    still has entries.
12. Notes view: searchable grid, pinned styling, pin/unpin from card, create/edit/delete modal,
    overview preview of pinned notes.
13. Admin discoverability: sidebar link to the existing classic admin console for admins.

### P3 — Polish, tests and documentation (shipped)

14. Accessibility: skip link, focus-visible rings (including the month picker), focus traps and
    Escape handling in modals and the mobile drawer, `inert`/`aria-hidden` off-canvas sidebar with
    focus restoration, labelled colour swatches, `aria-current`, `aria-pressed`, labelled icon
    buttons, live regions for toasts and pulse, reduced-motion support, semantic tables/forms.
15. Verification: backend pytest suite plus committed Playwright browser tests
    (`npm run test:e2e`) — see below. A separate, longer 29-step development-time CRUD script also
    exercises the full ledger loop, theme persistence and logout.
16. Documentation: this file, README mention and updated project notes.

### P4 — Interactive, executive and shell upgrades (shipped)

17. Add a Performance (executive) view using real data only: period KPIs, momentum vs the prior
    three months, health-check signals with an all-clear state, two charts and a month-by-month
    table.
18. Add `months=6|12|24` date-range filtering to the summary API and both views, with persisted
    range controls, adaptive chart labels/tick density and refetched insights.
19. Make legends and job-mix rows interactive (click-through to filtered ledgers), add chart entry
    animations/tooltips and responsive behaviour for longer ranges.
20. Expand the sidebar into expandable/collapsible groups plus a persisted desktop collapsed rail,
    with smooth width/margin transitions, tooltips via `title`, and mobile drawer accessibility kept
    intact. Add layout-matched skeletons for every view and an all-clear/empty-state pass.
21. Commit browser tests in `tests/e2e/dashboard_v2.e2e.mjs` (self-seeding Flask + temp SQLite +
    Playwright) covering Performance/ranges, income-zero validation and zero-amount editing, target
    month locking/new-target flow/history parity, zero-budget expenses copy, pin de-duplication,
    expired-session CSRF retry, sidebar group collapse, desktop rail persistence, mobile focus trap
    and last-day-of-month copy.

### P5 — Product consolidation (shipped)

22. Make `/dashboard-v2` the default experience: `/` → `/dashboard-v2`, `/notes` →
    `/dashboard-v2?view=notes`, with the legacy console explicitly at `/classic` and the Admin
    console link routed to `/classic?view=admin`.
23. Move all account access into the Personal Ledger auth screen: sign in, create account with
    inline validation and automatic sign-in, forgot password (reset code request), and reset
    password with code/new-password validation and notices. Remove classic auth links from the v2
    screen.
24. Fold Notes fully into the Personal Ledger notes workspace, remove the separate notes template
    and assets, and delete dead legacy notes links from the console.
25. Add daily income/expense bar charts plus clickable income-by-job and expenses-by-category
    doughnuts to the Income and Expenses pages, update their loading skeletons, and extend the
    committed browser suite (now 9 groups) to cover the new charts, legend-to-filter handoffs,
    Chart.js-unavailable fallbacks, default-route redirects, registration auto-sign-in and
    forgot/reset password flows.

### Later (not in this change)

- Recurring income/expense templates or scheduled entries (needs new schema fields/endpoints).
- CSV/PDF export.
- Configurable currency (the UI currently uses `NT$` to match the classic app; change once in the
  formatter if a currency preference is added).
- Advanced insights endpoint and multi-user sharing.

---

## 4. How to run and verify

```bash
# from IncomeTrackerv1/
./venv/bin/python app.py         # or: python app.py (with venv activated)
# open http://localhost:3000/dashboard-v2
```

Open `http://localhost:3000/` — it redirects to `/dashboard-v2`. New users can create an account
directly from the sign-in screen; admins can reach the legacy Admin console via the sidebar link to
`/classic?view=admin`.

```bash
./venv/bin/python -m pytest tests/ -q         # 285 tests: API, CSRF, pacing, budgets, routes/assets
node --check static/js/dashboard-v2.js        # JS syntax check

# Browser tests (committed, self-contained: starts Flask on a random port with temp SQLite)
npm install
npx playwright install chromium
npm run test:e2e
```

`tests/e2e/dashboard_v2.e2e.mjs` seeds `tests/e2e/seed_dashboard_v2.py`, launches Flask on a free
port, runs nine Playwright groups against Chromium and cleans up the temporary database and server.
The seed helper refuses to run outside `E2E_SEED=1` and a temporary `income-tracker-v2-e2e-*` SQLite
directory, so it can never drop a real database. Set `PYTHON_BIN` if the Python interpreter is not
`env/bin/python`, `venv/bin/python` or `python3`.

## 5. File map

| File | Change |
| --- | --- |
| `routes/dashboard.py` | New aggregated summary endpoint and pacing/cashflow helpers |
| `routes/expenses.py` | Shared `build_expense_stats` helper |
| `routes/targets.py` | Explicit `null` clears `work_days_per_week` |
| `routes/pages.py`, `routes/notes.py`, `routes/__init__.py` | Default `/` → `/dashboard-v2`, `/classic` legacy console, `/notes` redirect, notes page route removed, blueprint registration |
| `templates/dashboard_v2.html` | Shell template |
| `static/css/dashboard-v2.css` | Full design system and responsive layout |
| `static/js/dashboard-v2.js` | Application module (auth, shell, views, modals, charts) |
| `static/js/app.js`, `static/css/app.css`, `templates/index.html` | Legacy console retained at `/classic` for admin fallback; Notes links point to the Personal Ledger |
| `templates/note.html`, `static/css/notes.css`, `static/js/notes.js` | Removed (folded into the Personal Ledger notes workspace) |
| `tests/test_app.py` | `TestDashboardV2` coverage (pacing, budgets, rollover, ranges, ordering) + target work-days tests |
| `tests/e2e/dashboard_v2.e2e.mjs` | Committed Playwright browser regression groups |
| `tests/e2e/seed_dashboard_v2.py` | Seeds the temporary e2e SQLite database |
| `package.json` | Adds `test:e2e` script and Playwright dev dependency |
| `docs/dashboard-v2.md` | This document |
