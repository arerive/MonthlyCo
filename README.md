# Monthly Commitments — Dashboard

A personal dashboard that replaces the spreadsheet with a live view of your money:
**Brought-forward leftover + Salary (Maybank + Grab entries + Other Sources entries) − Paid commitments − Purchases = Balance left.**
Ticking a commitment's **Paid** box (per month) deducts it from the balance.
Bring-forward rules: each earlier month's (salary − paid commitments) is brought
forward, but **expenses do not bring forward** (they only affect their own
month), while **unpaid debt does bring forward** — from the month after it was
created it stays deducted until it is Paid.

Open `index.html` in a browser (or serve the folder, e.g. `python3 -m http.server 5173`),
no build step needed. Vanilla HTML/CSS/JS; data auto-saves in your
browser's `localStorage`, and the **Save button at the top** can also sync it to
GitHub (see below) so the same data appears on every device.

## Features

- **Monthly Salary** — **Maybank** stays a single repeating monthly amount, untouched.
  **Grab** and **Other Sources** are multi-add cards: key in an amount (no labels, no
  naming — just the figure) and press **Add** as many times as you like. Each card sums its own entries, and
  **Maybank + Grab total + Other Sources total = Total Salary**, which automatically
  deducts everything below. The Grab / Other Sources history lists scroll inside
  their cards (a fixed-height, scrollable list) so the page stays short no matter
  how many entries a month has.
  **History is kept per month:** every entry is stamped with the month selected at the top,
  so each month keeps its own list and total — use the month picker to review any past
  month. Entries are deleted individually, save automatically, and CSV export includes an
  **Income History** section listing every entry with its month. An older save that had one
  repeating Grab amount is expanded into one entry per tracked month, so past months keep
  exactly the salary (and brought-forward balance) they had before.
- **Monthly Commitments** — pre-loaded with all 18 rows from the original sheet
  (Sayang, Coway, Hibah, Rumah, Motor, Pengasuh, Parking, TouchNGo, Hanna Insurance,
  Xmax, Cuckoo, Unifi, Aeon PL, SPayLater, Tnb, Air, Celcom, SLoan).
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
  matching the original sheet. **TouchNGo** is the exception: the row stays listed
  (and its Paid box can still be ticked) but its amount is **not deducted** — it is
  left out of the commitment totals, out of every Paid deduction from Balance Left,
  and out of the brought-forward carry, so it never reduces your salary.
  Hover its amount to see the note.
- **My Expenses** — add a purchase when you spend (title, amount, date, category,
  paid-from Maybank/Grab/CIMB/Touch ’n Go/Cash/Atome/Shopee, note). Entries are edited with
  the **Edit** button or deleted; totals and per-source breakdowns update instantly.
- **My Claim** — a card before My Debt for claims paid by **Card** only (title,
  amount, date, category, note) with the same add/edit/delete flow as expenses.
  Claims are tracked per month like expenses: the **Total - Credit Card** box at
  the top of the card (like My Debt's Total Debt) deducts from Balance Left in the
  claim's month only —
  claims do not carry forward. A **To Debt** button on each claim transfers an
  unpaid claim into My Debt (lender “Card”), where it then carries forward
  until Paid.
- **My Debt** — a separate card for what you owe (title, amount owed, optional due
  date, manually-typed lender/bank, note) with the same add/edit/delete flow as
  expenses. It only sums up on its own card — debts never deduct from salary or
  balance. Each available debt has a **Paid** button: click it and enter the amount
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
  `Brought forward + Salary − Paid commitments − Expenses − Total - Credit Card`, turning red if you overspend.
- **Month picker** — commitments & salary repeat every month; expenses, claims
  and Paid ticks are tracked per month, so you can review any past month.
  Expenses and claims do not bring forward to the next month; unpaid debt does
  (see above) — transfer an unpaid claim with its **To Debt** button to make it
  carry forward as debt.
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
  the original spreadsheet data) in the header. Data auto-saves in the browser
  even without GitHub connected.
