/* Monthly Commitments dashboard
   Salary (Maybank + Grab entries + Other Sources entries) − Commitments (auto-sum) − Expenses = Balance
   Data persists in localStorage. Commitments and the Maybank salary repeat every month;
   Grab / Other Sources entries are recorded per month, so each month keeps its own
   income history (the month picker shows any past month's entries and totals). */

const STORAGE_KEY = "montlyco_dashboard_v1";
const RM = new Intl.NumberFormat("en-MY", { style: "currency", currency: "MYR", minimumFractionDigits: 2 });
const fmt = (n) => RM.format(isFinite(n) ? n : 0).replace("MYR", "RM");
const num = (v) => { const n = parseFloat(String(v).replace(/[^0-9.\-]/g, "")); return isFinite(n) ? n : 0; };
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

/* Rows ticked "Sayang" are auto-summed into Total Transfer — Sayang.
   Default set matches the spreadsheet total exactly: 300 + 525 + 280 + 375 + 100 = RM 1,580. */
const SAYANG_SEED = new Set(["Sayang", "Rumah", "Motor", "Pengasuh", "Hanna Insurance"]);

/* Seeded from the user's spreadsheet screenshot. */
function seedState() {
  const rows = [
    ["Sayang", 300.00, "Fixed", "Lifetime"],
    ["Coway", 112.00, "Fixed", "4 Years Left"],
    ["Hibah", 45.00, "Fixed", "Lifetime"],
    ["Rumah", 525.00, "Fixed", "Lifetime"],
    ["Motor", 280.00, "Fixed", "3 Years Left"],
    ["Pengasuh", 375.00, "Fixed", "Lifetime"],
    ["Parking", 100.00, "Fixed", "Work"],
    ["TouchNGo", 100.00, "Fixed", "Work"],
    ["Hanna Insurance", 100.00, "Fixed", "Lifetime"],
    ["Xmax", 472.00, "Fixed", "7 Years Left"],
    ["Cuckoo", 33.50, "Fixed", "5 Years Left"],
    ["Unifi", 48.00, "Fixed", "Lifetime"],
    ["Aeon PL", 673.00, "Fixed", "7 Years Left"],
    ["SPayLater", "", "Unfixed", "Unpredict"],
    ["Tnb", 127.10, "Unfixed", "Lifetime"],
    ["Air", 47.85, "Unfixed", "Lifetime"],
    ["Celcom", 47.70, "Unfixed", "Lifetime"],
    ["SLoan", 266.55, "Fixed", "2 Years"],
  ];
  return {
    startMonth: currentMonthKey(),
    salary: { maybank: "", grabItems: [], otherItems: [] },
    commitments: rows.map(([name, amount, remark, duration]) => ({ id: uid() + name, name, amount, remark, duration, endDate: "", paidMonths: {}, toSayang: SAYANG_SEED.has(name) })),
    expenses: [],
    claims: [],
    debts: [],
  };
}

function currentMonthKey() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}
function addMonth(ym, delta = 1) {
  const [y, m] = String(ym).split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 1 + delta, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}
const MONTH_KEY_RE = /^\d{4}-\d{2}$/;

/* Salary = Maybank (one repeating amount) + Grab entries + Other Sources entries.
   Grab / Other entries are month-stamped so every month keeps its own history of
   the amounts you added — the month picker shows any past month's list and total.
   Older saves stored a single repeating "grab" amount: it is expanded into one
   entry per tracked month (earliest tracked month → current) so every past month
   keeps exactly the salary it had before — nothing typed is lost on upgrade. */
function normalizeSalary(raw, anchorYm) {
  const src = (raw && typeof raw === "object") ? raw : {};
  const anchor = MONTH_KEY_RE.test(String(anchorYm || "")) ? String(anchorYm) : currentMonthKey();
  const toItems = (list) => (Array.isArray(list) ? list : [])
    .filter((x) => x && typeof x === "object")
    .map((x) => ({
      id: String(x.id || uid()),
      label: String(x.label ?? ""),
      amount: (x.amount === "" || x.amount == null) ? "" : num(x.amount),
      month: MONTH_KEY_RE.test(String(x.month || "")) ? String(x.month) : currentMonthKey(),
    }));
  const grabItems = toItems(src.grabItems);
  if (!grabItems.length && src.grab !== "" && src.grab != null && num(src.grab) !== 0) {
    const amount = num(src.grab);
    let ym = anchor < currentMonthKey() ? anchor : currentMonthKey();
    for (let i = 0; ym <= currentMonthKey() && i < 240; i++) {
      grabItems.push({ id: uid(), label: "Grab income", amount, month: ym });
      ym = addMonth(ym, 1);
    }
  }
  return {
    maybank: src.maybank === "" || src.maybank == null ? "" : String(src.maybank),
    grabItems,
    otherItems: toItems(src.otherItems),
  };
}

/* Validate/normalize any saved or imported data into the current shape.
   Older saves are migrated in place (Sayang ticks defaulted, old single
   "paid" flag becomes a paid tick for the current month). Returns null if unusable. */
function sanitizeState(parsed) {
  if (!parsed || typeof parsed !== "object" || !Array.isArray(parsed.commitments)) return null;
  const cleanPaidMonths = (c) => {
    const pm = {};
    if (c.paidMonths && typeof c.paidMonths === "object") {
      Object.entries(c.paidMonths).forEach(([k, v]) => { if (MONTH_KEY_RE.test(k) && v) pm[k] = true; });
    }
    if (c.paid === true && !Object.keys(pm).length) pm[currentMonthKey()] = true;
    return pm;
  };
  // Tracking start month anchors carry-forward so it stays stable even if
  // the earliest debt/expense is later deleted or paid off.
  const startCandidates = [currentMonthKey()];
  if (MONTH_KEY_RE.test(String(parsed.startMonth || ""))) startCandidates.push(String(parsed.startMonth));
  (Array.isArray(parsed.expenses) ? parsed.expenses : []).forEach((e) => {
    const k = String((e && e.date) || "").slice(0, 7);
    if (MONTH_KEY_RE.test(k)) startCandidates.push(k);
  });
  parsed.commitments.forEach((c) => {
    if (c && c.paidMonths && typeof c.paidMonths === "object") Object.keys(c.paidMonths).forEach((k) => { if (MONTH_KEY_RE.test(k)) startCandidates.push(k); });
  });
  (Array.isArray(parsed.debts) ? parsed.debts : []).forEach((x) => {
    if (x && MONTH_KEY_RE.test(String(x.createdMonth || ""))) startCandidates.push(String(x.createdMonth));
  });
  const startMonth = startCandidates.sort()[0];
  const clean = {
    startMonth,
    salary: normalizeSalary(parsed.salary, startMonth),
    commitments: parsed.commitments.filter((c) => c && typeof c === "object").map((c) => ({
      id: String(c.id || uid()),
      name: String(c.name ?? ""),
      amount: (c.amount === "" || c.amount == null) ? "" : num(c.amount),
      remark: c.remark === "Unfixed" ? "Unfixed" : "Fixed",
      duration: String(c.duration ?? ""),
      endDate: /^\d{4}-\d{2}-\d{2}$/.test(String(c.endDate || "")) ? String(c.endDate) : "",
      paidMonths: cleanPaidMonths(c),
      toSayang: typeof c.toSayang === "boolean" ? c.toSayang : SAYANG_SEED.has(String(c.name ?? "")),
    })),
    expenses: (Array.isArray(parsed.expenses) ? parsed.expenses : [])
      .filter((e) => e && typeof e === "object")
      .map((e) => ({
        id: String(e.id || uid()), title: String(e.title ?? ""), amount: num(e.amount),
        date: String(e.date ?? ""), category: String(e.category || "Other"),
        source: String(e.source || "Maybank"), note: String(e.note ?? ""),
      })),
    claims: (Array.isArray(parsed.claims) ? parsed.claims : [])
      .filter((e) => e && typeof e === "object")
      .map((e) => ({
        id: String(e.id || uid()), title: String(e.title ?? ""), amount: num(e.amount),
        date: String(e.date ?? ""), category: String(e.category || "Other"),
        source: "Card", note: String(e.note ?? ""),
      })),
    debts: (Array.isArray(parsed.debts) ? parsed.debts : [])
      .filter((x) => x && typeof x === "object")
      .map((x) => ({
        id: String(x.id || uid()), title: String(x.title ?? ""), amount: num(x.amount),
        due: String(x.due ?? ""), lender: String(x.lender || "Other"), note: String(x.note ?? ""),
        createdMonth: MONTH_KEY_RE.test(String(x.createdMonth || "")) ? String(x.createdMonth) : currentMonthKey(),
      })),
  };
  // A salary entry can be the only thing ever recorded in a month, so it has to
  // pull the carry-forward range back to that month as well.
  [clean.salary.grabItems, clean.salary.otherItems].forEach((list) => {
    list.forEach((x) => { if (x.month < clean.startMonth) clean.startMonth = x.month; });
  });
  // Older debt-settlement expenses carried "Settled from Debt card · <lender> · <note>":
  // reduce their description to just the lender/bank.
  clean.expenses.forEach((e) => {
    if (String(e.title || "").startsWith("Debt settled:")) {
      let note = String(e.note || "").replace(/^Settled from Debt card\s*·?\s*/, "");
      e.note = note.split(" · ")[0].trim();
    }
  });
  // Recovery for older saves that lost their Sayang ticks: if nothing is ticked,
  // re-tick the original sheet rows that make up Total Transfer — Sayang.
  if (!clean.commitments.some((c) => c.toSayang)) {
    clean.commitments.forEach((c) => { if (SAYANG_SEED.has(c.name)) c.toSayang = true; });
  }
  return clean;
}

function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return seedState();
    return sanitizeState(JSON.parse(raw)) || seedState();
  } catch { return seedState(); }
}

let state = loadState();
let editingExpenseId = null;
let editingCommitmentId = null;
let editingDebtId = null;
let editingClaimId = null;

const $ = (id) => document.getElementById(id);
const els = {
  month: $("monthPicker"), salaryMaybank: $("salaryMaybank"),
  grabList: $("grabList"), otherList: $("otherList"),
  commitBody: $("commitBody"), expenseList: $("expenseList"), expenseEmpty: $("expenseEmpty"),
  form: $("expenseForm"), expDate: $("expDate"),
  debtForm: $("debtForm"), debtList: $("debtList"), debtEmpty: $("debtEmpty"),
  claimForm: $("claimForm"), claimList: $("claimList"), claimEmpty: $("claimEmpty"), clDate: $("clDate"),
};

function save() {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); } catch {}
  const s = $("saveStatus");
  if (s) { s.textContent = "✓ Saved automatically."; clearTimeout(save._t); save._t = setTimeout(() => (s.textContent = ""), 1800); }
}

/* ---------- derived totals ---------- */
function paidForMonth(c, ym) {
  return !!(ym && c.paidMonths && c.paidMonths[ym]);
}

function parseLocalDate(iso) {
  const [y, m, dd] = String(iso || "").split("-").map(Number);
  if (!y || !m || !dd) return null;
  const d = new Date(y, m - 1, dd);
  return isNaN(d) ? null : d;
}
function addMonthsToDate(date, months) {
  const y = date.getFullYear(), m = date.getMonth() + months;
  const day = Math.min(date.getDate(), new Date(y, m + 1, 0).getDate());
  return new Date(y, m, day);
}
/* Auto-countdown for a commitment end date, e.g. "2 Years and 3 Months left", "Ends today", "Overdue by 5 Days". */
function countdownText(iso) {
  const end = parseLocalDate(iso);
  if (!end) return "";
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  if (end.getTime() === today.getTime()) return "Ends today";
  const overdue = end < today;
  const from = overdue ? end : today;
  const to = overdue ? today : end;
  let months = 0;
  while (months < 1200 && addMonthsToDate(from, months + 1) <= to) months++;
  const days = Math.round((to - addMonthsToDate(from, months)) / 86400000);
  const y = Math.floor(months / 12), mo = months % 12;
  const unit = (n, name) => `${n} ${name}${n === 1 ? "" : "s"}`;
  const parts = [];
  if (y) parts.push(unit(y, "Year"));
  if (mo) parts.push(unit(mo, "Month"));
  if (days || !parts.length) parts.push(unit(days, "Day"));
  const joined = parts.length > 1
    ? parts.slice(0, -1).join(", ") + " and " + parts[parts.length - 1]
    : parts[0];
  return overdue ? `Overdue by ${joined}` : `${joined} left`;
}
function displayDuration(c) {
  return c.endDate ? countdownText(c.endDate) : (c.duration || "—");
}
function setPaidForMonth(c, ym, checked) {
  if (!c.paidMonths || typeof c.paidMonths !== "object") c.paidMonths = {};
  if (checked && MONTH_KEY_RE.test(ym || "")) c.paidMonths[ym] = true;
  else delete c.paidMonths[ym];
}

/* Salary entry lists: Grab and Other Sources each hold any number of month-stamped
   amounts. Each card sums its own entries for the viewed month, and Maybank + Grab
   + Other Sources is that month's salary. Maybank stays a single repeating amount. */
function sumSalaryItems(list) {
  return (Array.isArray(list) ? list : []).reduce((a, x) => a + num(x.amount), 0);
}
function salaryItemsForMonth(list, ym) {
  return (Array.isArray(list) ? list : []).filter((x) => String(x.month) === ym);
}
function salaryForMonth(ym) {
  return num(state.salary.maybank)
    + sumSalaryItems(salaryItemsForMonth(state.salary.grabItems, ym))
    + sumSalaryItems(salaryItemsForMonth(state.salary.otherItems, ym));
}

/* Balance brought forward from months before targetYm.
   Expenses do NOT bring forward (they only affect their own month's balance).
   What brings forward is each earlier month's (salary − paid commitments),
   minus any debt that was created in an earlier month and is still unpaid —
   unpaid debt keeps being brought forward every month until it is Paid. */
function computeCarryForward(targetYm) {
  if (!MONTH_KEY_RE.test(targetYm || "")) return 0;
  let start = targetYm;
  const consider = (k) => { if (MONTH_KEY_RE.test(k || "") && k < start) start = k; };
  consider(state.startMonth);
  state.expenses.forEach((e) => consider(String(e.date || "").slice(0, 7)));
  state.commitments.forEach((c) => Object.keys(c.paidMonths || {}).forEach(consider));
  state.debts.forEach((x) => consider(x.createdMonth));
  state.salary.grabItems.forEach((x) => consider(x.month));
  state.salary.otherItems.forEach((x) => consider(x.month));
  let carry = 0;
  let ym = start;
  for (let i = 0; ym < targetYm && i < 240; i++) {
    const paid = state.commitments.reduce((a, c) => a + (paidForMonth(c, ym) ? num(c.amount) : 0), 0);
    // That month's own salary: Maybank repeats, Grab / Other entries are the ones
    // recorded for that month (so past months keep the income history you added).
    carry += salaryForMonth(ym) - paid;
    ym = addMonth(ym, 1);
  }
  const unpaidBroughtForward = state.debts
    .filter((x) => !x.createdMonth || x.createdMonth < targetYm)
    .reduce((a, x) => a + num(x.amount), 0);
  return carry - unpaidBroughtForward;
}

function totals() {
  const ym = els.month.value || currentMonthKey();
  const commitmentTotal = state.commitments.reduce((a, c) => a + num(c.amount), 0);
  const fixedTotal = state.commitments.filter((c) => c.remark === "Fixed").reduce((a, c) => a + num(c.amount), 0);
  const unfixedTotal = commitmentTotal - fixedTotal;
  const paidItems = state.commitments.filter((c) => paidForMonth(c, ym));
  const paidTotal = paidItems.reduce((a, c) => a + num(c.amount), 0);
  const paidCount = paidItems.length;
  const unpaidTotal = commitmentTotal - paidTotal;
  const sayangItems = state.commitments.filter((c) => c.toSayang);
  const sayangTotal = sayangItems.reduce((a, c) => a + num(c.amount), 0);
  const salaryTotal = salaryForMonth(ym);
  const monthExpenses = expensesForMonth(ym);
  const expenseTotal = monthExpenses.reduce((a, e) => a + num(e.amount), 0);
  const monthClaims = claimsForMonth(ym);
  const claimTotal = monthClaims.reduce((a, e) => a + num(e.amount), 0);
  const carryForward = computeCarryForward(ym);
  // Balance Left deducts only PAID commitments (tick Paid to deduct) + this month's expenses
  // + this month's Total - Credit Card (claims count only in their own month — no carry-forward),
  // plus whatever was left over from previous months brought forward.
  const balance = carryForward + salaryTotal - paidTotal - expenseTotal - claimTotal;
  return {
    ym, commitmentTotal, fixedTotal, unfixedTotal, paidTotal, paidCount, unpaidTotal,
    sayangItems, sayangTotal, salaryTotal, expenseTotal, monthExpenses, claimTotal, monthClaims, carryForward,
    balance,
    afterCommitments: salaryTotal - paidTotal,
  };
}

function expensesForMonth(month) {
  if (!month) return state.expenses;
  return state.expenses.filter((e) => String(e.date || "").startsWith(month));
}

function claimsForMonth(month) {
  if (!month) return state.claims;
  return state.claims.filter((e) => String(e.date || "").startsWith(month));
}

/* Solid-filled SVG icons for the commitment row actions (pencil slanted like a forward slash). */
const ICON_EDIT = `<svg class="pencil-icon" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M3 17.25V21h3.75L17.92 9.83l-3.75-3.75L3 17.25zM20.71 7.04c.39-.39.39-1.02 0-1.41l-2.34-2.34a.9959.9959 0 0 0-1.41 0l-1.83 1.83 3.75 3.75 1.83-1.83z"></path></svg>`;
const ICON_DELETE = `<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M6 19c0 1.1.9 2 2 2h8c1.1 0 2-.9 2-2V7H6v12zM19 4h-3.5l-1-1h-5l-1 1H5v2h14V4z"></path></svg>`;

/* ---------- render: commitments table ----------
   Rows are read-only text by default (no direct inline editing).
   Clicking the pencil icon turns that one row into inputs with Save / Cancel. */
function renderCommitments() {
  if (!state.commitments.length) {
    els.commitBody.innerHTML = `<tr><td colspan="8" style="text-align:center;color:var(--muted);padding:22px">No commitments yet — click “+ Add Commitment”.</td></tr>`;
    return;
  }
  const ym = els.month.value || currentMonthKey();
  els.commitBody.innerHTML = state.commitments.map((c, i) => {
    const isPaid = paidForMonth(c, ym);
    const paidCell = `<input type="checkbox" class="paid-check" data-field="paid" ${isPaid ? "checked" : ""} aria-label="Paid this month">`;
    if (c.id === editingCommitmentId) {
      return `
    <tr data-id="${c.id}" class="is-editing ${isPaid ? "is-paid" : ""}">
      <td class="cell-no">${i + 1}</td>
      <td class="cell-name"><input type="text" data-field="name" value="${esc(c.name)}" aria-label="Purpose" placeholder="Purpose…"></td>
      <td class="cell-amount"><input type="number" data-field="amount" value="${c.amount === "" || c.amount == null ? "" : c.amount}" min="0" step="0.01" inputmode="decimal" placeholder="—" aria-label="Amount in ringgit"></td>
      <td class="cell-remark">
        <select data-field="remark" class="${c.remark === "Fixed" ? "tag-fixed" : "tag-unfixed"}" aria-label="Fixed or unfixed">
          <option ${c.remark === "Fixed" ? "selected" : ""}>Fixed</option>
          <option ${c.remark === "Unfixed" ? "selected" : ""}>Unfixed</option>
        </select>
      </td>
      <td class="cell-duration"><input type="text" data-field="duration" value="${esc(c.duration)}" aria-label="Duration" placeholder="Lifetime, 2 Years…"><input type="date" class="duration-date" data-field="endDate" value="${esc(c.endDate || "")}" aria-label="End date for auto countdown" title="End date — Duration will auto-count down to this date"></td>
      <td class="cell-paid">${paidCell}</td>
      <td class="cell-sayang"><label class="sayang-toggle" title="Tick to include this row in Total Transfer — Sayang"><input type="checkbox" class="sayang-check" data-field="toSayang" ${c.toSayang ? "checked" : ""} aria-label="Include in Total Transfer — Sayang"> Sayang</label></td>
      <td><div class="row-actions">
        <button type="button" class="small-btn save-btn" data-action="save">Save</button>
        <button type="button" class="small-btn" data-action="cancel">Cancel</button>
      </div></td>
    </tr>`;
    }
    return `
    <tr data-id="${c.id}" class="${isPaid ? "is-paid" : ""}">
      <td class="cell-no">${i + 1}</td>
      <td class="cell-name">${esc(c.name) || "—"}</td>
      <td class="cell-amount">${c.amount === "" || c.amount == null ? "—" : fmt(num(c.amount))}</td>
      <td class="cell-remark"><span class="remark-pill ${c.remark === "Fixed" ? "fixed" : "unfixed"}">${esc(c.remark)}</span></td>
      <td class="cell-duration" ${c.endDate ? `title="Ends ${esc(c.endDate)}"` : ""}>${esc(displayDuration(c))}</td>
      <td class="cell-paid">${paidCell}</td>
      <td class="cell-sayang" title="${c.toSayang ? "Counted in Total Transfer — Sayang" : "Not counted in Total Transfer — Sayang"}">${c.toSayang ? '<span class="sayang-yes">Yes</span>' : '<span class="sayang-no">No</span>'}</td>
      <td><div class="row-actions">
        <button type="button" class="icon-btn edit" data-action="edit" title="Edit" aria-label="Edit ${esc(c.name)}">${ICON_EDIT}</button>
        <button type="button" class="icon-btn del" data-action="delete" title="Delete" aria-label="Delete ${esc(c.name)}">${ICON_DELETE}</button>
      </div></td>
    </tr>`;
  }).join("");
}

function focusCommitmentField(id, field) {
  const tr = els.commitBody.querySelector(`tr[data-id="${CSS.escape(id)}"]`);
  const el = tr && tr.querySelector(`input[data-field="${field}"]`);
  if (el) { el.focus(); if (el.select) el.select(); }
}

/* ---------- render: expenses list ---------- */
function renderExpenses(list) {
  const sorted = [...list].sort((a, b) => String(b.date).localeCompare(String(a.date)));
  els.expenseList.innerHTML = sorted.map((e) => `
    <div class="expense-item" data-id="${e.id}">
      <div class="expense-item-main">
        <div class="expense-item-title">${esc(e.title)} <span class="expense-cat">${esc(e.category || "Other")}</span></div>
        <div class="expense-meta">${String(e.title || "").startsWith("Debt settled:") ? `${esc(e.date)}${e.note ? " · " + esc(e.note) : ""}` : `${esc(e.date)} · Paid from ${esc(e.source || "Maybank")}${e.note ? " · " + esc(e.note) : ""}`}</div>
      </div>
      <div class="expense-amount">
        <strong>− ${fmt(num(e.amount))}</strong>
        <div class="expense-actions">
          <button type="button" class="small-btn" data-action="edit" title="Edit" aria-label="Edit ${esc(e.title)}">Edit</button>
          <button type="button" class="small-btn del" data-action="delete">Delete</button>
        </div>
      </div>
    </div>`).join("");
  els.expenseEmpty.style.display = sorted.length ? "none" : "";
}

/* ---------- render: claims (per month like expenses — the Total - Credit Card row below
   the list deducts from Balance Left in the claim's month only, no carry-forward;
   the To Debt button moves an unpaid claim into My Debt) ---------- */
function renderClaims() {
  const ym = els.month.value || currentMonthKey();
  const monthClaims = claimsForMonth(ym).sort((a, b) => String(b.date).localeCompare(String(a.date)));
  const total = monthClaims.reduce((a, c) => a + num(c.amount), 0);
  $("claimTotalRow").textContent = fmt(total);
  $("claimListTitle").textContent = `Claims in ${monthName(ym)}`;
  els.claimList.innerHTML = monthClaims.map((e) => `
    <div class="expense-item" data-id="${e.id}">
      <div class="expense-item-main">
        <div class="expense-item-title">${esc(e.title)} <span class="expense-cat">${esc(e.category || "Other")}</span></div>
        <div class="expense-meta">${esc(e.date)} · Paid from ${esc(e.source || "Card")}${e.note ? " · " + esc(e.note) : ""}</div>
      </div>
      <div class="expense-amount claim-amount">
        <strong>− ${fmt(num(e.amount))}</strong>
        <div class="expense-actions">
          <button type="button" class="small-btn" data-action="edit">Edit</button>
          <button type="button" class="small-btn" data-action="to-debt" title="Transfer to My Debt" aria-label="Transfer ${esc(e.title)} to My Debt">To Debt</button>
          <button type="button" class="small-btn del" data-action="delete">Delete</button>
        </div>
      </div>
    </div>`).join("");
  els.claimEmpty.style.display = monthClaims.length ? "none" : "";
}

/* ---------- render: debts (sums up on its own card only — never touches salary/balance) ---------- */
function renderDebts() {
  const sorted = [...state.debts].sort((a, b) => String(a.due || "9999-12-31").localeCompare(String(b.due || "9999-12-31")));
  const total = state.debts.reduce((a, d) => a + num(d.amount), 0);
  $("debtTotalSide").textContent = fmt(total);
  els.debtList.innerHTML = sorted.map((d) => `
    <div class="expense-item" data-id="${d.id}">
      <div class="expense-item-main">
        <div class="expense-item-title">${esc(d.title)} <span class="expense-cat">${esc(d.lender || "Other")}</span></div>
        <div class="expense-meta">${d.due ? "Due " + esc(d.due) : "No due date"}${d.note ? " · " + esc(d.note) : ""}</div>
      </div>
      <div class="expense-amount debt-amount">
        <strong>${fmt(num(d.amount))}</strong>
        <div class="expense-actions">
          <button type="button" class="small-btn settle-btn" data-action="settle" title="Paid in full? Click to delete this debt and deduct its amount from Balance Left">Paid</button>
          <button type="button" class="small-btn" data-action="edit" title="Edit" aria-label="Edit ${esc(d.title)}">Edit</button>
          <button type="button" class="small-btn del" data-action="delete">Delete</button>
        </div>
      </div>
    </div>`).join("");
  els.debtEmpty.style.display = sorted.length ? "none" : "";
}

/* ---------- render: salary entry lists (Grab + Other Sources multi-add, per month) ---------- */
function renderSalaryItems() {
  const ym = els.month.value || currentMonthKey();
  const label = monthName(ym);
  const render = (kind, title, allItems, emptyText) => {
    const items = salaryItemsForMonth(allItems, ym);
    const wrap = $(kind + "List");
    $(kind + "Month").textContent = label;
    if (!items.length) {
      wrap.innerHTML = `<p class="empty-state salary-empty">${emptyText}</p>`;
    } else {
      wrap.innerHTML = items.map((x) => `
        <div class="salary-item" data-id="${x.id}">
          <div class="salary-item-title">${esc(x.label || "—")}<strong>${fmt(num(x.amount))}</strong></div>
          <button type="button" class="small-btn del" data-action="delete" title="Delete" aria-label="Delete ${esc(x.label || "entry")}">Delete</button>
        </div>`).join("");
    }
    const history = allItems.filter((x) => x.month <= ym).length;
    $(kind + "Total").textContent = `Total ${title} — ${label}: ${fmt(sumSalaryItems(items))}`
      + (history > items.length ? ` (${history} entries in history)` : "");
  };
  render("grab", "Grab", state.salary.grabItems, "No Grab income added for this month yet — add each fare / incentive above, it sums into this month's salary.");
  render("other", "Other Sources", state.salary.otherItems, "No other income for this month yet — add freelance, a bonus or any side income above.");
}

/* ---------- render: all derived numbers ---------- */
function renderSummary() {
  const t = totals();
  const monthLabel = monthName(els.month.value);

  $("kpiSalary").textContent = fmt(t.salaryTotal);
  $("kpiSalaryNote").textContent = `Maybank ${fmt(num(state.salary.maybank))} + Grab ${fmt(sumSalaryItems(salaryItemsForMonth(state.salary.grabItems, t.ym)))} + Other ${fmt(sumSalaryItems(salaryItemsForMonth(state.salary.otherItems, t.ym)))}`;
  $("kpiCommitments").textContent = fmt(t.commitmentTotal);
  $("kpiCommitmentsNote").textContent = `${state.commitments.length} items · ${t.paidCount} paid (${fmt(t.paidTotal)}) · still to pay ${fmt(t.unpaidTotal)}`;
  $("kpiExpenses").textContent = fmt(t.expenseTotal);
  $("kpiExpensesNote").textContent = t.monthExpenses.length
    ? `${t.monthExpenses.length} purchase(s) in ${monthLabel}`
    : `No purchases added in ${monthLabel} yet`;
  $("kpiBalance").textContent = fmt(t.balance);
  $("kpiBalanceNote").textContent = t.carryForward !== 0
    ? `Includes ${fmt(t.carryForward)} brought forward from previous month(s)`
    : (t.salaryTotal > 0
      ? (t.balance >= 0 ? "Positive — you still have this much left 💪" : "Negative — paid commitments + expenses exceed salary ⚠️")
      : "Enter salary below — ticking Paid deducts from here");
  $("balanceCard").classList.toggle("positive", t.balance >= 0 && (t.salaryTotal > 0 || t.carryForward > 0));
  $("balanceCard").classList.toggle("negative", t.balance < 0);

  // Allocation bar (this month's salary: paid commitments + expenses + left in hand)
  const pct = (v) => (t.salaryTotal > 0 ? Math.min(100, Math.max(0, (v / t.salaryTotal) * 100)) : 0);
  const cPct = pct(t.paidTotal), ePct = pct(t.expenseTotal), clPct = pct(t.claimTotal);
  const lPct = Math.max(0, 100 - cPct - ePct - clPct);
  $("allocCommit").style.width = cPct + "%";
  $("allocExpense").style.width = ePct + "%";
  $("allocLeft").style.width = lPct + "%";
  $("allocCommitPct").textContent = Math.round((t.salaryTotal ? t.paidTotal / t.salaryTotal * 100 : 0)) + "%";
  $("allocExpensePct").textContent = Math.round((t.salaryTotal ? t.expenseTotal / t.salaryTotal * 100 : 0)) + "%";
  const allocDenom = t.salaryTotal + t.carryForward;
  $("allocLeftPct").textContent = Math.round((allocDenom > 0 ? Math.min(100, Math.max(0, t.balance / allocDenom * 100)) : 100)) + "%";
  $("allocText").textContent = (t.salaryTotal > 0 || t.carryForward !== 0)
    ? `${t.carryForward !== 0 ? `Brought forward ${fmt(t.carryForward)} + ` : ""}Salary ${fmt(t.salaryTotal)} − Paid commitments ${fmt(t.paidTotal)} − Expenses (${monthLabel}) ${fmt(t.expenseTotal)}${t.claimTotal > 0 ? ` − Total - Credit Card ${fmt(t.claimTotal)}` : ""} = ${fmt(t.balance)} left`
    : "Enter your salary below to see the breakdown";

  $("salaryTotal").textContent = fmt(t.salaryTotal);
  $("salaryTotalLabel").textContent = `Total Salary — ${monthLabel}`;
  $("afterCommitmentsHint").innerHTML = `Paid in ${monthLabel}: <b>${fmt(t.paidTotal)}</b> · Still to pay: <b>${fmt(t.unpaidTotal)}</b>${t.carryForward !== 0 ? ` · Brought forward: <b>${fmt(t.carryForward)}</b>` : ""} · Balance left: <b>${fmt(t.balance)}</b>. Ticking <b>Paid</b> on a row deducts it immediately.`;

  $("tfootTotal").textContent = fmt(t.commitmentTotal);
  // Total Transfer — Sayang is auto-summed from Sayang-ticked rows (not editable itself)
  $("transferSayangTotal").textContent = fmt(t.sayangTotal);

  $("commitChips").innerHTML = `
    <span class="chip gold">Fixed <b>${fmt(t.fixedTotal)}</b> (${state.commitments.filter((c) => c.remark === "Fixed").length})</span>
    <span class="chip orange">Unfixed <b>${fmt(t.unfixedTotal)}</b> (${state.commitments.filter((c) => c.remark === "Unfixed").length})</span>
    <span class="chip green">Paid this month <b>${fmt(t.paidTotal)}</b> (${t.paidCount}/${state.commitments.length})</span>
    <span class="chip pink">Transfer — Sayang <b>${fmt(t.sayangTotal)}</b> (${t.sayangItems.length} item${t.sayangItems.length === 1 ? "" : "s"})</span>`;

  // Expense breakdown chips by source
  const bySource = {};
  t.monthExpenses.forEach((e) => { bySource[e.source || "Maybank"] = (bySource[e.source || "Maybank"] || 0) + num(e.amount); });
  $("expenseChips").innerHTML = Object.entries(bySource)
    .map(([src, v]) => `<span class="chip">via <b>${esc(src)}</b> ${fmt(v)}</span>`).join("");
  $("expenseTotalSide").textContent = fmt(t.expenseTotal);
  $("expenseMonthLabel").textContent = `Expenses — ${monthLabel}`;
  $("expenseListTitle").textContent = `Purchases in ${monthLabel}`;

  // Live preview inside the add-expense form
  const previewAmt = num($("expAmount").value);
  $("balancePreview").innerHTML = t.salaryTotal > 0
    ? (previewAmt > 0
        ? `If you add <b>${fmt(previewAmt)}</b>, balance left will become <b>${fmt(t.balance - previewAmt)}</b>.`
        : `Current balance left: <b>${fmt(t.balance)}</b>`)
    : "Tip: fill in your salary above first, then every purchase updates your balance automatically.";

  renderExpenses(t.monthExpenses);
}

function monthName(ym) {
  if (!ym) return "this month";
  const d = new Date(ym + "-02T00:00:00");
  return isNaN(d) ? ym : d.toLocaleDateString("en-MY", { month: "long", year: "numeric" });
}

/* ---------- salary inputs ---------- */
$("salaryMaybank").addEventListener("input", (e) => { state.salary.maybank = e.target.value; save(); renderSummary(); });

/* Grab and Other Sources: add as many amounts as you like — each card sums its
   own entries and both totals feed into Total Salary. */
function addSalaryEntry(kind, labelId, amountId, fallbackLabel) {
  const label = $(labelId).value.trim();
  const amount = num($(amountId).value);
  if (amount <= 0) { alert("Please enter an amount above RM 0."); $(amountId).focus(); return; }
  const list = kind === "grab" ? state.salary.grabItems : state.salary.otherItems;
  list.push({ id: uid(), label: label || fallbackLabel, amount, month: els.month.value || currentMonthKey() });
  $(labelId).value = "";
  $(amountId).value = "";
  save(); renderSalaryItems(); renderSummary();
  $(amountId).focus();
}
$("addGrabBtn").addEventListener("click", () => addSalaryEntry("grab", "grabLabel", "grabAmount", "Grab income"));
$("addOtherBtn").addEventListener("click", () => addSalaryEntry("other", "otherLabel", "otherAmount", "Other income"));

// Enter in either field adds the entry
[["grabLabel", "addGrabBtn"], ["grabAmount", "addGrabBtn"], ["otherLabel", "addOtherBtn"], ["otherAmount", "addOtherBtn"]].forEach(([inputId, btnId]) => {
  $(inputId).addEventListener("keydown", (e) => {
    if (e.key !== "Enter") return;
    e.preventDefault();
    $(btnId).click();
  });
});

[["grabList", "grabItems"], ["otherList", "otherItems"]].forEach(([listId, key]) => {
  $(listId).addEventListener("click", (e) => {
    const btn = e.target.closest("[data-action=\"delete\"]"); if (!btn) return;
    const item = btn.closest(".salary-item"); if (!item) return;
    state.salary[key] = state.salary[key].filter((x) => x.id !== item.dataset.id);
    save(); renderSalaryItems(); renderSummary();
  });
});

/* ---------- commitments: paid tick works directly; everything else needs Edit + Save ---------- */
els.commitBody.addEventListener("change", (e) => {
  if (!e.target.matches(".paid-check")) return;
  const tr = e.target.closest("tr[data-id]"); if (!tr) return;
  const item = state.commitments.find((c) => c.id === tr.dataset.id); if (!item) return;
  const ym = els.month.value || currentMonthKey();
  setPaidForMonth(item, ym, e.target.checked);
  tr.classList.toggle("is-paid", e.target.checked);
  save(); renderSummary();
});

els.commitBody.addEventListener("click", (e) => {
  const btn = e.target.closest("[data-action]"); if (!btn) return;
  const tr = btn.closest("tr[data-id]"); if (!tr) return;
  const id = tr.dataset.id;
  const item = state.commitments.find((c) => c.id === id); if (!item) return;
  const action = btn.dataset.action;

  if (action === "edit") {
    editingCommitmentId = id;
    renderCommitments();
    focusCommitmentField(id, "name");
  } else if (action === "cancel") {
    editingCommitmentId = null;
    // A brand-new row cancelled before typing anything is removed again
    if (!String(item.name || "").trim()) state.commitments = state.commitments.filter((c) => c.id !== id);
    save(); renderCommitments(); renderSummary();
  } else if (action === "save") {
    const name = tr.querySelector('[data-field="name"]').value.trim();
    if (!name) { alert("Please enter a purpose for this commitment."); focusCommitmentField(id, "name"); return; }
    item.name = name;
    item.amount = tr.querySelector('[data-field="amount"]').value;
    item.remark = tr.querySelector('[data-field="remark"]').value;
    item.duration = tr.querySelector('[data-field="duration"]').value.trim();
    item.endDate = tr.querySelector('[data-field="endDate"]').value || "";
    setPaidForMonth(item, els.month.value || currentMonthKey(), tr.querySelector('[data-field="paid"]').checked);
    item.toSayang = tr.querySelector('[data-field="toSayang"]').checked;
    editingCommitmentId = null;
    save(); renderCommitments(); renderSummary();
  } else if (action === "delete") {
    if (!confirm(`Delete commitment “${item.name}” (${fmt(num(item.amount))})?`)) return;
    state.commitments = state.commitments.filter((c) => c.id !== id);
    if (editingCommitmentId === id) editingCommitmentId = null;
    save(); renderCommitments(); renderSummary();
  }
});

// Pressing Enter while editing a row saves it
els.commitBody.addEventListener("keydown", (e) => {
  if (e.key !== "Enter") return;
  const tr = e.target.closest("tr.is-editing"); if (!tr) return;
  e.preventDefault();
  const saveBtn = tr.querySelector('[data-action="save"]');
  if (saveBtn) saveBtn.click();
});

$("addCommitmentBtn").addEventListener("click", () => {
  const item = { id: uid(), name: "", amount: "", remark: "Fixed", duration: "Lifetime", endDate: "", paidMonths: {}, toSayang: false };
  state.commitments.push(item);
  editingCommitmentId = item.id;
  save(); renderCommitments(); renderSummary();
  focusCommitmentField(item.id, "name");
  const tr = els.commitBody.querySelector(`tr[data-id="${CSS.escape(item.id)}"]`);
  if (tr && tr.scrollIntoView) tr.scrollIntoView({ behavior: "smooth", block: "center" });
});

/* ---------- expenses: add / edit / delete ---------- */
function resetExpenseForm() {
  editingExpenseId = null;
  els.form.reset();
  els.expDate.value = todayISO();
  $("expenseFormTitle").textContent = "+ Add a purchase";
  $("expSubmitBtn").textContent = "Add expense";
  $("expCancelEdit").hidden = true;
  renderSummary();
}

els.form.addEventListener("submit", (e) => {
  e.preventDefault();
  const title = $("expTitle").value.trim();
  const amount = num($("expAmount").value);
  if (!title || amount <= 0) { alert("Please enter what you bought and an amount above RM 0."); return; }
  const data = {
    title, amount,
    date: els.expDate.value || todayISO(),
    category: $("expCategory").value,
    source: $("expSource").value,
    note: $("expNote").value.trim(),
  };
  if (editingExpenseId) {
    const ex = state.expenses.find((x) => x.id === editingExpenseId);
    if (ex) Object.assign(ex, data);
  } else {
    state.expenses.push({ id: uid(), ...data });
    // Jump the month picker to that purchase's month so it is visible
    els.month.value = data.date.slice(0, 7);
  }
  save(); resetExpenseForm();
});

$("expCancelEdit").addEventListener("click", resetExpenseForm);
$("expAmount").addEventListener("input", renderSummary);

els.expenseList.addEventListener("click", (e) => {
  const btn = e.target.closest("[data-action]"); if (!btn) return;
  const wrap = btn.closest(".expense-item");
  const ex = state.expenses.find((x) => x.id === wrap.dataset.id); if (!ex) return;
  if (btn.dataset.action === "delete") {
    if (!confirm(`Delete expense “${ex.title}” (${fmt(num(ex.amount))})? It will be added back to your balance.`)) return;
    state.expenses = state.expenses.filter((x) => x.id !== ex.id);
    if (editingExpenseId === ex.id) resetExpenseForm();
    save(); renderSummary();
  } else if (btn.dataset.action === "edit") {
    editingExpenseId = ex.id;
    $("expTitle").value = ex.title; $("expAmount").value = ex.amount;
    els.expDate.value = ex.date || todayISO();
    $("expCategory").value = ex.category || "Other";
    $("expSource").value = ex.source || "Maybank";
    $("expNote").value = ex.note || "";
    $("expenseFormTitle").textContent = "✏️ Edit purchase";
    $("expSubmitBtn").textContent = "Save changes";
    $("expCancelEdit").hidden = false;
    if (els.form.scrollIntoView) els.form.scrollIntoView({ behavior: "smooth", block: "center" });
    $("expTitle").focus();
  }
});

/* ---------- debts: add / edit / delete (like expenses, but never deducted from salary) ---------- */
function resetDebtForm() {
  editingDebtId = null;
  els.debtForm.reset();
  $("debtFormTitle").textContent = "+ Add a debt";
  $("dbSubmitBtn").textContent = "Add debt";
  $("dbCancelEdit").hidden = true;
}

els.debtForm.addEventListener("submit", (e) => {
  e.preventDefault();
  const title = $("dbTitle").value.trim();
  const amount = num($("dbAmount").value);
  if (!title || amount <= 0) { alert("Please enter what the debt is for and an amount above RM 0."); return; }
  const data = {
    title, amount,
    due: $("dbDue").value || "",
    lender: $("dbLender").value.trim() || "Other",
    note: $("dbNote").value.trim(),
    createdMonth: els.month.value || currentMonthKey(),
  };
  if (editingDebtId) {
    const db = state.debts.find((x) => x.id === editingDebtId);
    if (db) Object.assign(db, data);
  } else {
    state.debts.push({ id: uid(), ...data });
  }
  save(); resetDebtForm(); renderDebts();
});

$("dbCancelEdit").addEventListener("click", () => { resetDebtForm(); });

els.debtList.addEventListener("click", (e) => {
  const btn = e.target.closest("[data-action]"); if (!btn) return;
  const wrap = btn.closest(".expense-item");
  const db = state.debts.find((x) => x.id === wrap.dataset.id); if (!db) return;
  if (btn.dataset.action === "settle") {
    const amt = num(db.amount);
    const ym = els.month.value || currentMonthKey();
    const [yy, mm] = ym.split("-").map(Number);
    const day = Math.min(new Date().getDate(), new Date(Date.UTC(yy, mm, 0)).getUTCDate());
    const date = `${ym}-${String(day).padStart(2, "0")}`;
    state.expenses.push({
      id: uid(), title: `Debt settled: ${db.title}`, amount: amt, date,
      category: "Other", source: "Maybank",
      note: String(db.lender || "").trim(),
    });
    state.debts = state.debts.filter((x) => x.id !== db.id);
    if (editingDebtId === db.id) resetDebtForm();
    save(); renderDebts(); renderSummary();
  } else if (btn.dataset.action === "delete") {
    if (!confirm(`Delete debt “${db.title}” (${fmt(num(db.amount))})?`)) return;
    state.debts = state.debts.filter((x) => x.id !== db.id);
    if (editingDebtId === db.id) resetDebtForm();
    save(); renderDebts();
  } else if (btn.dataset.action === "edit") {
    editingDebtId = db.id;
    $("dbTitle").value = db.title; $("dbAmount").value = db.amount;
    $("dbDue").value = db.due || "";
    $("dbLender").value = db.lender || "Other";
    $("dbNote").value = db.note || "";
    $("debtFormTitle").textContent = "✏️ Edit debt";
    $("dbSubmitBtn").textContent = "Save changes";
    $("dbCancelEdit").hidden = false;
    if (els.debtForm.scrollIntoView) els.debtForm.scrollIntoView({ behavior: "smooth", block: "center" });
    $("dbTitle").focus();
  }
});

/* ---------- claims: add / edit / delete (like expenses; sums only in its own total row) ---------- */
function resetClaimForm() {
  editingClaimId = null;
  els.claimForm.reset();
  els.clDate.value = todayISO();
  $("claimFormTitle").textContent = "+ Add a claim";
  $("clSubmitBtn").textContent = "Add claim";
  $("clCancelEdit").hidden = true;
}

els.claimForm.addEventListener("submit", (e) => {
  e.preventDefault();
  const title = $("clTitle").value.trim();
  const amount = num($("clAmount").value);
  if (!title || amount <= 0) { alert("Please enter what you claimed for and an amount above RM 0."); return; }
  const data = {
    title, amount,
    date: els.clDate.value || todayISO(),
    category: $("clCategory").value,
    source: "Card",
    note: $("clNote").value.trim(),
  };
  if (editingClaimId) {
    const cl = state.claims.find((x) => x.id === editingClaimId);
    if (cl) Object.assign(cl, data);
  } else {
    state.claims.push({ id: uid(), ...data });
  }
  save(); resetClaimForm(); renderClaims(); renderSummary();
});

$("clCancelEdit").addEventListener("click", resetClaimForm);

els.claimList.addEventListener("click", (e) => {
  const btn = e.target.closest("[data-action]"); if (!btn) return;
  const wrap = btn.closest(".expense-item");
  const cl = state.claims.find((x) => x.id === wrap.dataset.id); if (!cl) return;
  if (btn.dataset.action === "delete") {
    if (!confirm(`Delete claim “${cl.title}” (${fmt(num(cl.amount))})?`)) return;
    state.claims = state.claims.filter((x) => x.id !== cl.id);
    if (editingClaimId === cl.id) resetClaimForm();
    save(); renderClaims(); renderSummary();
  } else if (btn.dataset.action === "edit") {
    editingClaimId = cl.id;
    $("clTitle").value = cl.title; $("clAmount").value = cl.amount;
    els.clDate.value = cl.date || todayISO();
    $("clCategory").value = cl.category || "Other";
    $("clNote").value = cl.note || "";
    $("claimFormTitle").textContent = "✏️ Edit claim";
    $("clSubmitBtn").textContent = "Save changes";
    $("clCancelEdit").hidden = false;
    if (els.claimForm.scrollIntoView) els.claimForm.scrollIntoView({ behavior: "smooth", block: "center" });
    $("clTitle").focus();
  } else if (btn.dataset.action === "to-debt") {
    // Unpaid claim → move it to My Debt (lender "Card", due date = claim date). Instant, no
    // popup (like the debt Paid button). As a debt it then carries forward until Paid.
    state.debts.push({
      id: uid(),
      title: cl.title,
      amount: num(cl.amount),
      due: cl.date || "",
      lender: "Card",
      note: cl.note || "",
      createdMonth: MONTH_KEY_RE.test(String(cl.date || "").slice(0, 7)) ? String(cl.date).slice(0, 7) : (els.month.value || currentMonthKey()),
    });
    state.claims = state.claims.filter((x) => x.id !== cl.id);
    if (editingClaimId === cl.id) resetClaimForm();
    save(); renderClaims(); renderDebts(); renderSummary();
  }
});

/* ---------- month picker ---------- */
els.month.addEventListener("change", () => { renderCommitments(); renderClaims(); renderSalaryItems(); renderSummary(); });

/* ---------- export & reset ---------- */
$("exportBtn").addEventListener("click", () => {
  const t = totals();
  const escCsv = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
  // Full income history: every Grab / Other Sources entry with the month it belongs to.
  const incomeHistory = [
    ...state.salary.grabItems.map((x) => ({ month: x.month, source: "Grab", label: x.label, amount: num(x.amount) })),
    ...state.salary.otherItems.map((x) => ({ month: x.month, source: "Other Sources", label: x.label, amount: num(x.amount) })),
  ].sort((a, b) => String(a.month).localeCompare(String(b.month)) || String(a.source).localeCompare(String(b.source)));
  const lines = [
    "MONTHLY COMMITMENTS (" + monthName(els.month.value) + ")",
    `Salary - Maybank,${num(state.salary.maybank).toFixed(2)}`,
    ...salaryItemsForMonth(state.salary.grabItems, t.ym).map((x, i) => `${escCsv(`Salary - Grab ${i + 1}${x.label ? ` (${x.label})` : ""}`)},${num(x.amount).toFixed(2)}`),
    `Salary - Grab total,${sumSalaryItems(salaryItemsForMonth(state.salary.grabItems, t.ym)).toFixed(2)}`,
    ...salaryItemsForMonth(state.salary.otherItems, t.ym).map((x, i) => `${escCsv(`Salary - Other Source ${i + 1}${x.label ? ` (${x.label})` : ""}`)},${num(x.amount).toFixed(2)}`),
    `Salary - Other Sources total,${sumSalaryItems(salaryItemsForMonth(state.salary.otherItems, t.ym)).toFixed(2)}`,
    `Total Salary,${t.salaryTotal.toFixed(2)}`,
    "",
    "No.,Purpose,Amount (RM),Remark,Duration,End Date,Paid,To Sayang",
    ...state.commitments.map((c, i) => [i + 1, escCsv(c.name), num(c.amount).toFixed(2), c.remark, escCsv(displayDuration(c)), c.endDate || "", paidForMonth(c, t.ym) ? "Yes" : "No", c.toSayang ? "Yes" : "No"].join(",")),
    ["TOTAL", "", t.commitmentTotal.toFixed(2), "", "", "", "", ""].join(","),
    ["Total Transfer - Sayang (auto-sum of To Sayang rows)", "", t.sayangTotal.toFixed(2), "", "", "", "", escCsv(t.sayangItems.map((c) => c.name).join(" + "))].join(","),
    "",
    `EXPENSES (${monthName(els.month.value)})`,
    "Date,Purpose,Category,Amount (RM),Paid From,Note",
    ...t.monthExpenses.map((e) => {
      const isSettle = String(e.title || "").startsWith("Debt settled:");
      return [e.date, escCsv(e.title), escCsv(e.category), num(e.amount).toFixed(2), escCsv(isSettle ? (e.note || "") : e.source), escCsv(isSettle ? "" : e.note)].join(",");
    }),
    ["TOTAL EXPENSES", "", "", t.expenseTotal.toFixed(2), "", ""].join(","),
    "",
    "MY CLAIM",
    "Date,Purpose,Category,Amount (RM),Paid From,Note",
    ...state.claims.map((e) => [e.date, escCsv(e.title), escCsv(e.category), num(e.amount).toFixed(2), escCsv(e.source), escCsv(e.note)].join(",")),
    ["TOTAL - CREDIT CARD", "", "", state.claims.reduce((a, c) => a + num(c.amount), 0).toFixed(2), "", ""].join(","),
    "",
    "DEBTS (not deducted from salary)",
    "Debt,Lender,Amount (RM),Due Date,Month Added,Note",
    ...state.debts.map((d) => [escCsv(d.title), escCsv(d.lender), num(d.amount).toFixed(2), d.due || "", d.createdMonth || "", escCsv(d.note)].join(",")),
    ["TOTAL DEBT", "", state.debts.reduce((a, d) => a + num(d.amount), 0).toFixed(2), "", "", ""].join(","),
    "",
    "INCOME HISTORY (Grab & Other Sources — every entry, all months)",
    "Month,Month Name,Source,Entry,Amount (RM)",
    ...incomeHistory.map((x) => [escCsv(x.month), escCsv(monthName(x.month)), escCsv(x.source), escCsv(x.label), x.amount.toFixed(2)].join(",")),
    ["TOTAL GRAB (all months)", "", "", "", sumSalaryItems(state.salary.grabItems).toFixed(2)].join(","),
    ["TOTAL OTHER SOURCES (all months)", "", "", "", sumSalaryItems(state.salary.otherItems).toFixed(2)].join(","),
    "",
    `Carry Forward (from previous months),${t.carryForward.toFixed(2)}`,
    `BALANCE (Carry Forward + Salary - Paid Commitments - Expenses),${t.balance.toFixed(2)}`,
  ];
  const blob = new Blob(["\ufeff" + lines.join("\r\n")], { type: "text/csv;charset=utf-8" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `monthly-commitments-${els.month.value || "dashboard"}.csv`;
  a.click();
  URL.revokeObjectURL(a.href);
});

/* ---------- export / import all data (move the same data between devices) ---------- */
$("exportDataBtn").addEventListener("click", () => {
  const payload = { app: "montlyco-dashboard", version: 1, exportedAt: new Date().toISOString(), data: state };
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `monthly-commitments-backup-${currentMonthKey()}.json`;
  a.click();
  URL.revokeObjectURL(a.href);
});

$("importDataBtn").addEventListener("click", () => $("importFile").click());

$("importFile").addEventListener("change", async (e) => {
  const file = e.target.files && e.target.files[0];
  e.target.value = "";
  if (!file) return;
  try {
    const parsed = JSON.parse(await file.text());
    const clean = sanitizeState((parsed && parsed.data) || parsed);
    if (!clean) throw new Error("invalid data file");
    if (!confirm("Import this data? It will replace the salary, commitments, expenses and debts currently saved in this browser.")) return;
    state = clean;
    editingCommitmentId = null;
    editingExpenseId = null;
    editingDebtId = null;
    editingClaimId = null;
    resetExpenseForm();
    resetDebtForm();
    resetClaimForm();
    save();
    init(false);
    alert("Data imported successfully — the same data now shows on this device.");
  } catch {
    alert("Could not import that file. Please choose a JSON file exported from this dashboard (Export Data).");
  }
});

$("resetBtn").addEventListener("click", () => {
  if (!confirm("Reset ALL data (salary, commitments, expenses) back to your original spreadsheet? This cannot be undone.")) return;
  state = seedState();
  editingCommitmentId = null;
  editingDebtId = null;
  editingClaimId = null;
  resetDebtForm();
  resetExpenseForm();
  resetClaimForm();
  save(); init(false);
});

/* ---------- init ---------- */
function todayISO() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function init(keepMonth = true) {
  if (!keepMonth || !els.month.value) {
    const d = new Date();
    els.month.value = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
  }
  els.salaryMaybank.value = state.salary.maybank ?? "";
  els.expDate.value = todayISO();
  els.clDate.value = todayISO();
  renderSalaryItems();
  renderCommitments();
  renderClaims();
  renderDebts();
  renderSummary();
}

init();
