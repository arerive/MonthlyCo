# Monthly Commitments — Dashboard

A personal dashboard that replaces the spreadsheet with a live view of your money:
**Brought-forward leftover + Salary (Maybank + Grab entries + Other Sources entries) − Paid commitments − Purchases = Balance left.**
Ticking a commitment's **Paid** box (per month) deducts it from the balance.
Bring-forward rules: each earlier month's (salary − paid commitments) is brought
forward, but **expenses do not bring forward** (they only affect their own
month), while **unpaid debt does bring forward** — from the month after it was
created it stays deducted until it is Paid.

The **website** opens with a password lock screen (the same password on every
browser/device; it is stored only as a SHA-256 hash in the code, and the unlocked
state lasts for the browser tab session). The Android app does not ask for a
password. Note this is a lock screen for a static site — private GitHub sync is
still the way to keep the underlying data safe.

Open `index.html` in a browser (or serve the folder, e.g. `python3 -m http.server 5173`),
no build step needed. Vanilla HTML/CSS/JS; data auto-saves in your
browser's `localStorage`, and the **Save button at the top** can also sync it to
GitHub (see below) so the same data appears on every device.

## Features

- **Monthly Salary** — all three sources are entered **fresh every month** and do not
  repeat, and all three work the same way: **Maybank**, **Grab** and **Other
  Sources** are multi-add cards (key in an amount — no labels, just the figure —
  and press **Add** or Enter; the amount joins that month's entry list and the box
  clears, so no figure sits in the box to mistouch). Each card sums its own
  entries for that month, entries are deleted individually, and the lists scroll. On desktop the Maybank card spans the full-width top row, with Grab and Other Sources side by side below it; on phones all three stack in one column. **Maybank + Grab total + Other Sources total = Total
  Salary** for the selected month. **History is kept per month:** every
  Maybank/Grab/Other amount is stamped with its month, so use the month picker to
  review any past month's salary — switching months also shows that month's
  Maybank amounts in its list. Leftover **balance** still brings forward
  to later months (see the Balance Left note). An older save's single repeating
  Maybank amount becomes one entry in its start month.
- **Database starts January 2027** — data from before January 2027 is removed on
  load/import/sync (earlier salary entries and Paid ticks; claims, expenses and savings dated before January 2027 are the exception — a newly added backdated claim/expense/saving is kept and shown on its page (expenses and savings counted only in their own month; unpaid pre-2027 claims count toward the selected month’s Total - Credit Card (tapping Paid deducts them from the box and from Balance Left), with no separate heading);
  debts created before then start at January 2027 with their amount still owed),
  and the month picker starts at January 2027.
- **Monthly Commitments** — pre-loaded with all 18 rows from the original sheet
  (Sayang, Coway, Hibah, Rumah, Motor, Pengasuh, Parking, TouchNGo, Hanna Insurance,
  Xmax, Cuckoo, Unifi, Aeon PL, SPayLater, Tnb, Air, Celcom, SLoan). On phones
  (700px and under) each row stacks into its own card — name and amount on top,
  remark and duration below, Paid/Sayang/actions along the bottom — with page
  margins reduced to 10px, so the list fills the screen instead of
  sideways-scrolling an 840px-wide table.
  Rows are read-only until you click the pencil icon (then Save/Cancel); the
  filled trash icon deletes a row. All table text is
  centered. Auto-sum shows Total, Fixed and Unfixed subtotals. **Paid** is ticked
  per month and deducts from Balance Left as soon as it is ticked. The Sayang
  column shows **Yes/No**; rows ticked **Sayang** (in Edit mode) auto-sum into
  *Total Transfer — Sayang* — that total itself is calculated, not editable (not
  double-counted above). Adding an **end date** under Duration (in Edit mode)
  makes that column auto-count down — e.g. “2 Years and 3 Months left”,
  “Ends today”, “Overdue by 5 Days” — instead of the typed duration. By default
  Sayang + Rumah + Motor + Pengasuh + Hanna Insurance = RM 1,580,
  matching the original sheet. **TouchNGo** stays listed so its Paid box can
  still be ticked/un ticked for tracking, but its amount is **not summed** into
  the commitment totals (KPI, table footer, Fixed/Unfixed chips) and ticking it
  Paid never deducts from Balance Left or the brought-forward carry.
- **My Expenses** — add a purchase when you spend (title, amount, date, category,
  paid-from Maybank/Grab/CIMB/Touch ’n Go/Cash/Atome/Shopee, note). Entries are edited with
  the **Edit** button or deleted; totals and per-source breakdowns update instantly.
  Expenses are capped to their own month only — they deduct from Balance Left in
  that month and never bring forward to the next month (unpaid debt is the one
  that carries). Adding/editing an expense dated in another month jumps the month
  picker to that month; a backdated expense before January 2027 appears under
  “Earlier expenses” and is not counted in the selected month’s total.
- **My Claim** — a card before My Debt for claims paid by **Card** only (title,
  amount, date, category, note) with the same add/edit/delete flow as expenses,
  plus a **Paid** button on every claim. The **Total - Credit Card** box at the top
  of the card (like My Debt's Total Debt) shows the total of the month's **unpaid**
  claims, and a claim deducts **nothing** from Balance Left until its Paid button
  is tapped: tapping Paid deducts the claim from the box **and** from Balance Left
  (in the claim's month only — claims do not carry forward) and moves it under a
  “Paid claims” section below the unpaid ones (tap **Unpaid** on a paid claim to
  undo, which puts it back in the box total and stops the deduction). Adding a
  claim dated in another month jumps the month picker to that month so it is
  visible; a claim dated before January 2027 counts toward the selected month’s
  Total - Credit Card alongside that month’s claims, with no separate earlier
  heading. The Total box auto-sums live as you type the amount, and whenever
  claims are added, marked paid/unpaid, edited, deleted or the month changes.
- **Savings** — its own page (side menu) with a card on the Dashboard after
  Balance Left showing this month's savings. Add savings
  entries (what for, amount, date, note): the month's total deducts from
  Balance Left in that month only, like expenses (no carry-forward).
  Adding/editing savings dated in another month jumps the month picker to
  that month so it is visible.
- **My Debt** — a separate card for what you owe (title, amount owed, optional due
  date, manually-typed lender/bank, note) with the same add/edit/delete flow as
  expenses. It only sums up on its own card — debts never deduct from salary or
  balance. An unsettled debt is **brought forward** and deducted from Balance Left in every month after its creation month (marked “Bringing forward” on the debt) until it is Paid — paying part leaves the remainder bringing forward, paying in full settles it and stops the bring-forward. Editing a debt does not reset its creation month. Each available debt has a **Paid** button: click it and enter the amount
  you actually paid. Paying the **full amount** settles the debt — it is deleted and
  the amount is deducted from Balance Left in the paid month (recorded as a
  settlement expense whose description is just the lender/bank). Paying **part**
  records that part the same way (deducted this month) and leaves the remainder on
  the card as the amount still owed. The amount paid is deducted from Balance Left
  in the month you pay it — even when the debt was created in an earlier month and
  was already being brought forward — and, like other expenses, it affects only
  that month; in later months only the remaining unpaid amount is brought forward.
  The Balance Left card shows any brought-forward amount (hover it for the
  breakdown: previous months' salary − paid commitments, and debts brought
  forward), so a month with no payments, expenses or brought-forward debt shows
  Balance Left exactly equal to Total Salary. Until then, an unpaid debt is brought forward: it deducts from each
  later month's brought-forward balance. Debts are edited with the **Edit** button.
- **Balance Left KPI + salary allocation bar** — always shows
  `Brought forward + Salary − Paid commitments − Expenses − Paid claims − Savings`, turning red if you overspend.
- **Month picker** — commitments & salary repeat every month; expenses, claims
  and Paid ticks are tracked per month, so you can review any past month.
  Expenses and savings do not bring forward to the next month; savings deduct
  in their own month when entered; claims deduct only in their own month and
  only once marked Paid (see My Claim); unpaid debt does bring forward
  (see above).
- **Pages + side menu** — **Dashboard** (the default home page) shows the summary
  KPIs, allocation bar and Monthly Salary. Monthly Commitments, My Expenses,
  My Claim, Savings, My Debt and Settings (Export Data, Import Data, Reset data) each live on their own page, opened from the slide-in
  side menu (the stripes button at the top-left — on phones/APK the header title moves into the drawer, leaving only that button at the top; pages are grouped under
  “Manage”). The menu collapses automatically when you choose a page, tap the
  dark area outside it, press its × button, or press Escape. The current page
  is kept in the URL hash (`#/dashboard`, `#/commitments`, …), so refresh and
  the browser back button stay on that page.
- **Save + GitHub Sync across devices** — press **GitHub Sync** in the header,
  paste a GitHub **classic personal access token with only the `gist` scope**
  (the dialog links to GitHub's token page), and press **Connect**. Your data is
  stored as `montlyco-data.json` inside a private (secret) Gist on your own GitHub
  account. From then on the **Save button at the top** (or `Ctrl+S`) saves
  on this device *and* uploads to GitHub; a status line next to the buttons shows
  "Unsaved changes" after you edit and "Synced ✓" after a save. On another
  device/browser, paste the same token, Connect, then **Load from GitHub** — the
  sync Gist is auto-detected, so there is no Gist ID to copy (one can be pasted
  manually if needed). The token is kept only in that browser's `localStorage`
  (separate from your data, never exported or synced), and **Disconnect** removes
  it. Later edits do not auto-upload — press Save when you want them synced.
- **Export/Import Data** (a JSON file of everything — import it on
  another device/browser to access the same data there), and **Reset** (back to
  the original spreadsheet data) on the Settings page (side menu → General → Settings). Data auto-saves in the browser
  even without GitHub connected.

## Android app (APK)

MonthlyCo also installs on Android as a regular app: the same web files wrapped
with Capacitor, built by GitHub Actions (`.github/workflows/build-android-apk.yml`)
whenever the web app changes on `main`. Download the APK from the latest
**Build Android APK** run's **Artifacts** (`MonthlyCo-APK`), unzip, and install
it on the phone — see [APK_BUILD.md](APK_BUILD.md) for full instructions,
including bringing your existing GitHub-Synced data into the app and building
it yourself with Android Studio.
