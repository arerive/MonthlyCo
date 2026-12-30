# Monthly Commitments — Dashboard

A personal dashboard that replaces the spreadsheet with a live view of your money:
**Salary (Maybank + Grab) − Commitments − Purchases = Balance left.**

Open `index.html` in a browser (or serve the folder, e.g. `python3 -m http.server 5173`),
no build step or account needed. Vanilla HTML/CSS/JS; data auto-saves in your
browser's `localStorage`.

## Features

- **Monthly Salary** — editable amounts for **Maybank** and **Grab** (with logos).
  Their total is your monthly income and automatically deducts everything below.
- **Monthly Commitments** — pre-loaded with all 18 rows from the original sheet
  (Sayang, Coway, Hibah, Rumah, Motor, Pengasuh, Parking, TouchNGo, Hanna Insurance,
  Xmax, Cuckoo, Unifi, Aeon PL, SPayLater, Tnb, Air, Celcom, SLoan).
  Every **purpose, amount, Fixed/Unfixed remark and duration is editable inline**;
  add/delete rows anytime. Auto-sum shows Total, Fixed and Unfixed subtotals,
  plus a “Paid this month” tick per row. *Total Transfer — Sayang (RM 1,580)*
  is kept as an editable reference figure (not double-counted in the total).
- **My Expenses** — add a purchase when you spend (title, amount, date, category,
  paid-from Maybank/Grab/Touch ’n Go/Cash/Card, note). Edit or delete entries;
  totals and per-source breakdowns update instantly.
- **Balance Left KPI + salary allocation bar** — always shows
  `Salary − Commitments − Expenses`, turning red if you overspend the month.
- **Month picker** — commitments & salary repeat every month; expenses are tracked
  per month, so you can review any past month.
- **Export CSV** and **Reset** (back to the original spreadsheet data) in the header.
