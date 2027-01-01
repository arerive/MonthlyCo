/* Monthly Commitments dashboard
   Salary (Maybank + Grab entries + Other Sources entries) − Commitments (auto-sum) − Expenses = Balance
   Data persists in localStorage. Commitments repeat every month. Salary does NOT
   repeat: Maybank, Grab and Other Sources are all entered fresh for the month
   selected (a new month starts at RM0 until entered), while any leftover balance
   still brings forward. The database starts January 2027 — earlier data is removed. */

const STORAGE_KEY = "montlyco_dashboard_v1";
const RM = new Intl.NumberFormat("en-MY", { style: "currency", currency: "MYR", minimumFractionDigits: 2 });
const fmt = (n) => RM.format(isFinite(n) ? n : 0).replace("MYR", "RM");
const num = (v) => { const n = parseFloat(String(v).replace(/[^0-9.\-]/g, "")); return isFinite(n) ? n : 0; };
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

/* Rows ticked "Sayang" are auto-summed into Total Transfer — Sayang.
   Default set matches the spreadsheet total exactly: 300 + 525 + 280 + 375 + 100 = RM 1,580. */
const SAYANG_SEED = new Set(["Sayang", "Rumah", "Motor", "Pengasuh", "Hanna Insurance"]);

/* TouchNGo stays listed in Monthly Commitments so its Paid box can still be
   ticked/un ticked for tracking, but its amount is NOT summed into the
   commitment totals (KPI, table footer, Fixed/Unfixed chips) and ticking it
   Paid never deducts from Balance Left or the brought-forward carry.
   A one-time migration (touchNGoRestored) brings the row back into saves that
   lost it while it was briefly removed altogether. */
function isTouchNGoName(name) {
  // Any TouchNGo/TNG-style name counts, however renamed ("TouchNGo", "Touch & Go",
  // "Touch and Go", "TnG", "TNG Topup", "MyTNGRow", ...): letters-only comparison,
  // so spaces/punctuation/case never hide it.
  const compact = String(name ?? "").toLowerCase().replace(/[^a-z]/g, "");
  return compact.includes("tng") || compact.includes("touchngo") || compact.includes("touchgo") || compact.includes("touchandgo");
}
function isNonDeductible(c) {
  return !!(c && c.nonDeductible);
}
/* A row counts as TouchNGo if it is flagged non-deductible, if its name looks
   like TouchNGo/TNG, or if it is the original seeded row (its id ends with
   "TouchNGo") even after being renamed to something else entirely. */
function isTouchNGoRow(c) {
  if (!c || typeof c !== "object") return false;
  if (isNonDeductible(c)) return true;
  if (String(c.id || "").endsWith("TouchNGo")) return true;
  return isTouchNGoName(c.name);
}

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
    touchNGoRestored: true,
    startMonth: clampYm(currentMonthKey()),
    salary: { maybankItems: [], grabItems: [], otherItems: [] },
    commitments: rows.map(([name, amount, remark, duration]) => ({ id: uid() + name, name, amount, remark, duration, endDate: "", paidMonths: {}, toSayang: SAYANG_SEED.has(name), nonDeductible: isTouchNGoName(name) })),
    expenses: [],
    claims: [],
    savings: [],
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
/* The database starts January 2027: months before this are removed/clamped. */
const FLOOR_MONTH = "2027-01";
function clampYm(ym) {
  const v = MONTH_KEY_RE.test(String(ym || "")) ? String(ym) : currentMonthKey();
  return v < FLOOR_MONTH ? FLOOR_MONTH : v;
}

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
      month: MONTH_KEY_RE.test(String(x.month || "")) ? String(x.month) : clampYm(currentMonthKey()),
    }))
    .filter((x) => x.month >= FLOOR_MONTH);
  const grabItems = toItems(src.grabItems);
  if (!grabItems.length && src.grab !== "" && src.grab != null && num(src.grab) !== 0) {
    const amount = num(src.grab);
    let ym = clampYm(anchor < currentMonthKey() ? anchor : currentMonthKey());
    for (let i = 0; ym <= currentMonthKey() && i < 240; i++) {
      grabItems.push({ id: uid(), label: "Grab income", amount, month: ym });
      ym = addMonth(ym, 1);
    }
  }
  // Maybank is now per-month like Grab/Other (it no longer repeats). An older
  // save's single repeating Maybank amount becomes one entry in the start month.
  const maybankItems = toItems(src.maybankItems);
  if (!maybankItems.length && src.maybank !== "" && src.maybank != null && num(src.maybank) !== 0) {
    maybankItems.push({ id: uid(), label: "", amount: num(src.maybank), month: clampYm(anchor) });
  }
  return {
    maybankItems,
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
      Object.entries(c.paidMonths).forEach(([k, v]) => { if (MONTH_KEY_RE.test(k) && k >= FLOOR_MONTH && v) pm[k] = true; });
    }
    if (c.paid === true && !Object.keys(pm).length) pm[clampYm(currentMonthKey())] = true;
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
  const startMonth = clampYm(startCandidates.sort()[0]);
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
      nonDeductible: isTouchNGoRow(c),
    })),
    // Expenses dated before Jan 2027 are kept like claims (shown under
    // "Earlier expenses") — but they still count ONLY in their own month and
    // are never brought forward into the next month's balance. (Claims are
    // different: pre-2027 claims are included in the selected month's total.)
    expenses: (Array.isArray(parsed.expenses) ? parsed.expenses : [])
      .filter((e) => e && typeof e === "object")
      .map((e) => ({
        id: String(e.id || uid()), title: String(e.title ?? ""), amount: num(e.amount),
        date: String(e.date ?? ""), category: String(e.category || "Other"),
        source: String(e.source || "Maybank"), note: String(e.note ?? ""),
        // Debt-settlement linkage (old saves have neither — handled by title lookup)
        debtId: String(e.debtId || ""),
        debtCreatedMonth: MONTH_KEY_RE.test(String(e.debtCreatedMonth || "")) ? String(e.debtCreatedMonth) : "",
      })),
    // Claims are the one exception to the Jan 2027 floor: a deliberately
    // backdated claim (e.g. a Nov 2026 receipt entered later) is kept and
    // included in the selected month's Total - Credit Card — see renderClaims.
    claims: (Array.isArray(parsed.claims) ? parsed.claims : [])
      .filter((e) => e && typeof e === "object")
      .map((e) => ({
        id: String(e.id || uid()), title: String(e.title ?? ""), amount: num(e.amount),
        date: String(e.date ?? ""), category: String(e.category || "Other"),
        source: "Card", note: String(e.note ?? ""), paid: e.paid === true,
      })),
    // Savings: like expenses — kept whatever the date, counted only in their own month.
    savings: (Array.isArray(parsed.savings) ? parsed.savings : [])
      .filter((e) => e && typeof e === "object")
      .map((e) => ({
        id: String(e.id || uid()), title: String(e.title ?? ""), amount: num(e.amount),
        date: String(e.date ?? ""), note: String(e.note ?? ""),
      })),
    debts: (Array.isArray(parsed.debts) ? parsed.debts : [])
      .filter((x) => x && typeof x === "object")
      .map((x) => ({
        id: String(x.id || uid()), title: String(x.title ?? ""), amount: num(x.amount),
        due: String(x.due ?? ""), lender: String(x.lender || "Other"), note: String(x.note ?? ""),
        createdMonth: clampYm(x.createdMonth),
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
  // One-time migration: saves that lost the TouchNGo row while it was briefly
  // removed get it back (once — the flag stops it reappearing after a deliberate
  // delete). Saves that still have the row just get the flag.
  clean.touchNGoRestored = parsed.touchNGoRestored === true;
  if (clean.commitments.some((c) => isTouchNGoRow(c))) {
    clean.touchNGoRestored = true;
  } else if (!clean.touchNGoRestored) {
    const row = { id: uid() + "TouchNGo", name: "TouchNGo", amount: 100, remark: "Fixed", duration: "Work", endDate: "", paidMonths: {}, toSayang: false, nonDeductible: true };
    const parkingIdx = clean.commitments.findIndex((c) => String(c.name || "").trim().toLowerCase() === "parking");
    if (parkingIdx >= 0) clean.commitments.splice(parkingIdx + 1, 0, row);
    else clean.commitments.push(row);
    clean.touchNGoRestored = true;
  }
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
let editingSavingsId = null;

const $ = (id) => document.getElementById(id);
const els = {
  month: $("monthPicker"), salaryMaybank: $("salaryMaybank"),
  grabList: $("grabList"), otherList: $("otherList"),
  commitBody: $("commitBody"), expenseList: $("expenseList"), expenseEmpty: $("expenseEmpty"),
  form: $("expenseForm"), expDate: $("expDate"),
  debtForm: $("debtForm"), debtList: $("debtList"), debtEmpty: $("debtEmpty"),
  claimForm: $("claimForm"), claimList: $("claimList"), claimEmpty: $("claimEmpty"), clDate: $("clDate"),
  savingsForm: $("savingsForm"), savingsList: $("savingsList"), savingsEmpty: $("savingsEmpty"), svDate: $("svDate"),
};

function save() {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); } catch {}
  // Local save is instant, but it now differs from GitHub until the top Save button syncs it.
  if (syncConfig.token) hasUnsyncedChanges = true;
  updateSyncStatus();
  const s = $("saveStatus");
  if (s) { s.textContent = "✓ Saved automatically."; clearTimeout(save._t); save._t = setTimeout(() => (s.textContent = ""), 1800); }
}

/* ---------- GitHub sync config (local only — NEVER part of `state`,
   never written into the exported/synced data file) ---------- */
const SYNC_KEY = "montlyco_github_sync_v1";
const SYNC_GIST_FILE = "montlyco-data.json";
const SYNC_GIST_DESC = "Monthly Commitments (MonthlyCo) sync data";
function loadSyncConfig() {
  const empty = { token: "", gistId: "", login: "", lastSyncedAt: "" };
  try {
    const raw = localStorage.getItem(SYNC_KEY);
    if (!raw) return empty;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object") return empty;
    return {
      token: String(parsed.token || ""),
      gistId: String(parsed.gistId || ""),
      login: String(parsed.login || ""),
      lastSyncedAt: String(parsed.lastSyncedAt || ""),
    };
  } catch { return empty; }
}
let syncConfig = loadSyncConfig();
let hasUnsyncedChanges = false;
let syncBusy = false;
function persistSyncConfig() {
  try { localStorage.setItem(SYNC_KEY, JSON.stringify(syncConfig)); } catch {}
}
function updateSyncStatus() {
  const el = $("syncStatus");
  if (!el) return;
  if (syncBusy) { el.textContent = "☁ Syncing…"; el.className = "sync-status"; return; }
  if (!syncConfig.token) { el.textContent = ""; el.className = "sync-status"; return; }
  const who = syncConfig.login ? ` @${syncConfig.login}` : "";
  if (hasUnsyncedChanges) {
    el.textContent = `● Unsaved changes${who} — press Save to sync`;
    el.className = "sync-status dirty";
  } else if (syncConfig.lastSyncedAt) {
    const when = new Date(syncConfig.lastSyncedAt);
    el.textContent = `☁ Synced to GitHub${who} ✓${isNaN(when) ? "" : " " + when.toLocaleString("en-MY")}`;
    el.className = "sync-status ok";
  } else {
    el.textContent = `☁ GitHub connected${who} — press Save to sync`;
    el.className = "sync-status";
  }
}
function setSyncMessage(msg, isError = false) {
  const el = $("syncMsg");
  if (!el) return;
  el.textContent = msg || "";
  el.className = "sync-msg" + (isError ? " error" : "");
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
/* Salary is entered fresh every month for all three sources — Maybank, Grab
   and Other Sources amounts apply only to the month they were entered in and
   do not repeat into later months. (Leftover BALANCE still brings forward;
   see computeCarryForward.) All three work the same way: type an amount, press
   Add, and it joins that month's entry list (the input clears — no amount sits
   in the box). Maybank entries are stored as month-stamped maybankItems. */
function maybankItems() {
  return Array.isArray(state.salary.maybankItems) ? state.salary.maybankItems : [];
}
function maybankAmountForMonth(ym) {
  return sumSalaryItems(salaryItemsForMonth(maybankItems(), ym));
}
function salaryForMonth(ym) {
  return maybankAmountForMonth(ym)
    + sumSalaryItems(salaryItemsForMonth(state.salary.grabItems, ym))
    + sumSalaryItems(salaryItemsForMonth(state.salary.otherItems, ym));
}

/* Balance brought forward from months before targetYm.
   Expenses do NOT bring forward (they only affect their own month's balance).
   What brings forward is each earlier month's (salary − paid commitments),
   minus any debt that was created in an earlier month and is still unpaid —
   unpaid debt keeps being brought forward every month until it is Paid. */
function computeCarryForward(targetYm) {
  return computeCarryComponents(targetYm).total;
}
function computeCarryComponents(targetYm) {
  if (!MONTH_KEY_RE.test(targetYm || "")) return { salaryPaid: 0, debt: 0, total: 0 };
  let start = targetYm;
  const consider = (k) => { if (MONTH_KEY_RE.test(k || "") && k < start) start = k; };
  consider(state.startMonth);
  state.expenses.forEach((e) => consider(String(e.date || "").slice(0, 7)));
  // A settled debt is deleted, so its settlement's debtCreatedMonth is the only
  // remaining anchor for the month that debt (and its salary) belongs to.
  state.expenses.forEach((e) => consider(e.debtCreatedMonth));
  state.commitments.forEach((c) => Object.keys(c.paidMonths || {}).forEach(consider));
  state.debts.forEach((x) => consider(x.createdMonth));
  state.salary.grabItems.forEach((x) => consider(x.month));
  state.salary.otherItems.forEach((x) => consider(x.month));
  maybankItems().forEach((x) => consider(x.month));
  if (start < FLOOR_MONTH) start = FLOOR_MONTH;
  let carry = 0;
  let ym = start;
  for (let i = 0; ym < targetYm && i < 240; i++) {
    const paid = state.commitments.reduce((a, c) => a + (paidForMonth(c, ym) && !isNonDeductible(c) ? num(c.amount) : 0), 0);
    // That month's own salary: Maybank repeats, Grab / Other entries are the ones
    // recorded for that month (so past months keep the income history you added).
    carry += salaryForMonth(ym) - paid;
    ym = addMonth(ym, 1);
  }
  const debt = debtBroughtForward(targetYm);
  return { salaryPaid: carry, debt, total: carry - debt };
}

/* Debt payments are expenses titled "Debt settled: <debt title>" and, like other
   expenses, they affect only the month they are paid in. In that payment month,
   however, a payment on a debt created BEFORE the month is counted on top of the
   still-unpaid debt reservation for that month. That makes Balance Left visibly
   drop by the amount paid when you press Paid on an older debt: without it,
   deleting/reducing the debt would raise the carry-forward by exactly the new
   settlement expense and the balance would not move at all. In later months only
   the remaining unpaid amount is brought forward, so a clean month with no
   unpaid debt and no earlier paid commitments shows Balance Left = Total Salary. */
function isDebtSettlement(e) {
  return String((e && e.title) || "").startsWith("Debt settled:");
}
function settlementCreatedBefore(e, targetYm) {
  if (MONTH_KEY_RE.test(String(e.debtCreatedMonth || ""))) return String(e.debtCreatedMonth) < targetYm;
  const byDebt = state.debts.find((d) => (e.debtId && d.id === e.debtId) || `Debt settled: ${d.title}` === String(e.title || ""));
  if (byDebt) return !byDebt.createdMonth || String(byDebt.createdMonth) < targetYm;
  return true; // fully settled before this fix: debt record gone, assume it was older
}
function debtBroughtForward(targetYm) {
  const remaining = state.debts
    .filter((x) => !x.createdMonth || x.createdMonth < targetYm)
    .reduce((a, x) => a + num(x.amount), 0);
  let paidThisMonthOnOlderDebt = 0;
  state.expenses.forEach((e) => {
    if (!isDebtSettlement(e)) return;
    const m = String(e.date || "").slice(0, 7);
    if (m === targetYm && settlementCreatedBefore(e, targetYm)) paidThisMonthOnOlderDebt += num(e.amount);
  });
  return remaining + paidThisMonthOnOlderDebt;
}

function totals() {
  const ym = els.month.value || currentMonthKey();
  const deductibleCommitments = state.commitments.filter((c) => !isNonDeductible(c));
  const commitmentTotal = deductibleCommitments.reduce((a, c) => a + num(c.amount), 0);
  const fixedTotal = deductibleCommitments.filter((c) => c.remark === "Fixed").reduce((a, c) => a + num(c.amount), 0);
  const unfixedTotal = commitmentTotal - fixedTotal;
  const paidItems = deductibleCommitments.filter((c) => paidForMonth(c, ym));
  const paidTotal = paidItems.reduce((a, c) => a + num(c.amount), 0);
  const paidCount = paidItems.length;
  const unpaidTotal = commitmentTotal - paidTotal;
  const sayangItems = state.commitments.filter((c) => c.toSayang);
  const sayangTotal = sayangItems.reduce((a, c) => a + num(c.amount), 0);
  const salaryTotal = salaryForMonth(ym);
  const monthExpenses = expensesForMonth(ym);
  const expenseTotal = monthExpenses.reduce((a, e) => a + num(e.amount), 0);
  const monthClaims = claimsForMonth(ym);
  const unpaidClaimTotal = unpaidClaimTotalForMonth(ym); // unpaid counted claims — the Total - Credit Card box
  const paidClaimTotal = paidClaimTotalForMonth(ym); // Paid claims only — the part that deducts
  const savingsTotal = savingsForMonth(ym).reduce((a, e) => a + num(e.amount), 0); // this month's savings (deducts like expenses)
  const carryParts = computeCarryComponents(ym);
  const carryForward = carryParts.total;
  // Balance Left deducts only PAID commitments (tick Paid to deduct) + this month's expenses + savings
  // + the PAID portion of Total - Credit Card (the box shows the unpaid total — tapping Paid
  // deducts the claim from the box AND from Balance Left); claims count in their own month,
  // no carry-forward, plus whatever was left over from previous months brought forward.
  const balance = carryForward + salaryTotal - paidTotal - expenseTotal - paidClaimTotal - savingsTotal;
  return {
    ym, deductibleCount: deductibleCommitments.length, commitmentTotal, fixedTotal, unfixedTotal, paidTotal, paidCount, unpaidTotal,
    sayangItems, sayangTotal, salaryTotal, expenseTotal, monthExpenses, unpaidClaimTotal, paidClaimTotal, savingsTotal, monthClaims, carryForward, carrySalaryPaid: carryParts.salaryPaid, debtBroughtForwardAmt: carryParts.debt,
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
function savingsForMonth(month) {
  if (!month) return state.savings;
  return state.savings.filter((e) => String(e.date || "").startsWith(month));
}
/* Claims counted for a month: that month's own claims plus, for
   Jan-2027-or-later views, every pre-Jan-2027 (earlier) claim. The Total -
   Credit Card box shows the UNPAID ones (unpaidClaimTotalForMonth) — tapping
   Paid deducts the claim from the box and from Balance Left
   (paidClaimTotalForMonth). */
function countedClaimsForMonth(month) {
  const own = claimsForMonth(month);
  if (!MONTH_KEY_RE.test(month || "") || month < FLOOR_MONTH) return own;
  return own.concat(state.claims.filter((e) => {
    const m = String(e.date || "").slice(0, 7);
    return MONTH_KEY_RE.test(m) && m < FLOOR_MONTH;
  }));
}
function unpaidClaimTotalForMonth(month) {
  return countedClaimsForMonth(month)
    .filter((e) => e.paid !== true)
    .reduce((a, e) => a + num(e.amount), 0);
}
function paidClaimTotalForMonth(month) {
  return countedClaimsForMonth(month)
    .filter((e) => e.paid === true)
    .reduce((a, e) => a + num(e.amount), 0);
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
      <td class="cell-amount" ${isNonDeductible(c) ? 'title="Not summed in commitment totals and not deducted from balance"' : ""}>${c.amount === "" || c.amount == null ? "—" : fmt(num(c.amount))}</td>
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
  const ym = els.month.value || currentMonthKey();
  const earlierExpenses = ym >= FLOOR_MONTH ? state.expenses
    .filter((e) => MONTH_KEY_RE.test(String(e.date || "").slice(0, 7)) && String(e.date).slice(0, 7) < FLOOR_MONTH)
    .sort((a, b) => String(b.date).localeCompare(String(a.date))) : [];
  const sorted = [...list].sort((a, b) => String(b.date).localeCompare(String(a.date)));
  const expenseItemHtml = (e) => `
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
    </div>`;
  els.expenseList.innerHTML = sorted.map(expenseItemHtml).join("")
    + (earlierExpenses.length
      ? `<h4 class="expenses-earlier-title">Earlier expenses (before ${monthName(FLOOR_MONTH)})</h4>` + earlierExpenses.map(expenseItemHtml).join("")
      : "");
  els.expenseEmpty.style.display = sorted.length || earlierExpenses.length ? "none" : "";
}

/* ---------- render: claims (selected month's claims plus pre-Jan-2027 earlier claims.
   The Total - Credit Card box at the top shows the UNPAID claims total — tapping Paid
   deducts the claim from the box as well as from Balance Left, and moves it under the
   "Paid claims" section below the unpaid ones) ---------- */
function renderClaims() {
  const ym = els.month.value || currentMonthKey();
  const monthClaims = claimsForMonth(ym).sort((a, b) => String(b.date).localeCompare(String(a.date)));
  const earlierClaims = ym >= FLOOR_MONTH ? state.claims
    .filter((e) => MONTH_KEY_RE.test(String(e.date || "").slice(0, 7)) && String(e.date).slice(0, 7) < FLOOR_MONTH)
    .sort((a, b) => String(b.date).localeCompare(String(a.date))) : [];
  const allClaims = monthClaims.concat(earlierClaims);
  const unpaidClaims = allClaims.filter((e) => e.paid !== true);
  const paidClaims = allClaims.filter((e) => e.paid === true);
  const total = unpaidClaimTotalForMonth(ym);
  const claimTotalSide = $("claimTotalSide");
  if (claimTotalSide) claimTotalSide.textContent = fmt(total);
  $("claimListTitle").textContent = `Claims in ${monthName(ym)}`;
  const claimItemHtml = (e) => `
    <div class="expense-item" data-id="${e.id}">
      <div class="expense-item-main">
        <div class="expense-item-title">${esc(e.title)} <span class="expense-cat">${esc(e.category || "Other")}</span>${e.paid === true ? ' <span class="claim-paid-badge">Paid</span>' : ""}</div>
        <div class="expense-meta">${esc(e.date)} · Paid from ${esc(e.source || "Card")}${e.note ? " · " + esc(e.note) : ""}</div>
      </div>
      <div class="expense-amount claim-amount">
        <strong>− ${fmt(num(e.amount))}</strong>
        <div class="expense-actions">
          ${e.paid === true
            ? `<button type="button" class="small-btn" data-action="unpaid" title="Mark as unpaid (stops the deduction)" aria-label="Mark ${esc(e.title)} as unpaid">Unpaid</button>`
            : `<button type="button" class="small-btn paid-btn" data-action="paid" title="Mark paid — deducts from Balance Left" aria-label="Mark ${esc(e.title)} as paid">Paid</button>`}
          <button type="button" class="small-btn" data-action="edit">Edit</button>
          <button type="button" class="small-btn del" data-action="delete">Delete</button>
        </div>
      </div>
    </div>`;
  const paidTotal = paidClaims.reduce((a, e) => a + num(e.amount), 0);
  const paidHtml = paidClaims.length
    ? `<div class="claims-paid-title">Paid claims \u2014 ${fmt(paidTotal)}</div>` + paidClaims.map(claimItemHtml).join("")
    : "";
  els.claimList.innerHTML = unpaidClaims.map(claimItemHtml).join("") + paidHtml;
  els.claimEmpty.style.display = allClaims.length ? "none" : "";
}

/* ---------- render: savings (this month's entries; the total deducts from Balance Left
   in its own month only, like expenses — no paid/unpaid step) ---------- */
function renderSavings() {
  const ym = els.month.value || currentMonthKey();
  const items = savingsForMonth(ym).sort((a, b) => String(b.date).localeCompare(String(a.date)));
  const total = items.reduce((a, e) => a + num(e.amount), 0);
  const side = $("savingsTotalSide");
  if (side) side.textContent = fmt(total);
  $("savingsMonthLabel").textContent = `Savings \u2014 ${monthName(ym)}`;
  $("savingsListTitle").textContent = `Savings in ${monthName(ym)}`;
  els.savingsList.innerHTML = items.map((e) => `
    <div class="expense-item" data-id="${e.id}">
      <div class="expense-item-main">
        <div class="expense-item-title">${esc(e.title)}</div>
        <div class="expense-meta">${esc(e.date)}${e.note ? " \u00b7 " + esc(e.note) : ""}</div>
      </div>
      <div class="expense-amount">
        <strong>\u2212 ${fmt(num(e.amount))}</strong>
        <div class="expense-actions">
          <button type="button" class="small-btn" data-action="edit">Edit</button>
          <button type="button" class="small-btn del" data-action="delete">Delete</button>
        </div>
      </div>
    </div>`).join("");
  els.savingsEmpty.style.display = items.length ? "none" : "";
}

/* Live auto-sum: while typing a claim amount, the Total - Credit Card box
   previews the selected month's UNPAID total with the typed amount included
   (a new claim is unpaid; editing an unpaid claim swaps its old amount for
   the typed one; editing a paid claim leaves the box unchanged). A typed
   claim counts when its effective month is the selected month or a
   pre-Jan-2027 earlier month (earlier claims are included in the selected
   month's total); other-month claims show their real total on submit, when
   the picker jumps to their >=Jan-2027 month and renderClaims re-renders. */
function updateClaimTotalPreview() {
  const side = $("claimTotalSide");
  if (!side) return;
  const ym = els.month.value || currentMonthKey();
  const monthTotal = unpaidClaimTotalForMonth(ym);
  const typed = num($("clAmount").value);
  const dateMonth = String(els.clDate.value || "").slice(0, 7);
  const editing = editingClaimId ? state.claims.find((x) => x.id === editingClaimId) : null;
  const effectiveMonth = MONTH_KEY_RE.test(dateMonth) ? dateMonth : (editing ? String(editing.date || "").slice(0, 7) : ym);
  let preview = monthTotal;
  const counted = (m) => MONTH_KEY_RE.test(m || "") && (m === ym || (ym >= FLOOR_MONTH && m < FLOOR_MONTH));
  // The box holds unpaid claims only: a new claim is unpaid (enters the preview
  // when counted); editing an unpaid claim swaps its old amount for the typed
  // one; editing a PAID claim never changes the box (submit only re-points the
  // Balance Left deduction).
  const editingUnpaid = editing && editing.paid !== true;
  if (editingUnpaid && counted(String(editing.date || "").slice(0, 7))) preview -= num(editing.amount);
  if (counted(effectiveMonth) && (!editing || editingUnpaid)) preview += typed;
  side.textContent = fmt(preview);
}
$("clAmount").addEventListener("input", updateClaimTotalPreview);
$("clDate").addEventListener("change", updateClaimTotalPreview);
$("clDate").addEventListener("input", updateClaimTotalPreview);

/* ---------- render: debts (sums up on its own card only — never touches salary/balance) ---------- */
function renderDebts() {
  const ym = els.month.value || currentMonthKey();
  const sorted = [...state.debts].sort((a, b) => String(a.due || "9999-12-31").localeCompare(String(b.due || "9999-12-31")));
  const total = state.debts.reduce((a, d) => a + num(d.amount), 0);
  $("debtTotalSide").textContent = fmt(total);
  els.debtList.innerHTML = sorted.map((d) => `
    <div class="expense-item" data-id="${d.id}">
      <div class="expense-item-main">
        <div class="expense-item-title">${esc(d.title)} <span class="expense-cat">${esc(d.lender || "Other")}</span></div>
        <div class="expense-meta">${d.due ? "Due " + esc(d.due) : "No due date"}${d.note ? " · " + esc(d.note) : ""}${d.createdMonth && d.createdMonth < ym ? ` · <span class="debt-bf">Bringing forward</span>` : ""}</div>
      </div>
      <div class="expense-amount debt-amount">
        <strong>${fmt(num(d.amount))}</strong>
        <div class="expense-actions">
          <button type="button" class="small-btn settle-btn" data-action="settle" title="Paid? Enter the amount paid — the full amount settles this debt, less leaves the remainder">Paid</button>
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
  const render = (kind, title, allItems, emptyText) => {
    const items = salaryItemsForMonth(allItems, ym);
    const wrap = $(kind + "List");
    if (!items.length) {
      wrap.innerHTML = `<p class="empty-state salary-empty">${emptyText}</p>`;
    } else {
      // Amount only — the cards take no labels. (Labels kept in older saves
      // are just not shown here.)
      wrap.innerHTML = items.map((x) => `
        <div class="salary-item" data-id="${x.id}">
          <div class="salary-item-title"><strong>${fmt(num(x.amount))}</strong></div>
          <button type="button" class="small-btn del" data-action="delete" title="Delete" aria-label="Delete ${fmt(num(x.amount))}">Delete</button>
        </div>`).join("");
    }
    $(kind + "Total").textContent = `Total ${title}: ${fmt(sumSalaryItems(items))}`;
  };
  render("maybank", "Maybank", state.salary.maybankItems, "No Maybank income added for this month yet.");
  render("grab", "Grab", state.salary.grabItems, "No Grab income added for this month yet.");
  render("other", "Other Sources", state.salary.otherItems, "No other income for this month yet.");
}

/* ---------- render: all derived numbers ---------- */
function renderSummary() {
  const t = totals();
  const monthLabel = monthName(els.month.value);

  $("kpiSalary").textContent = fmt(t.salaryTotal);
  $("kpiCommitments").textContent = fmt(t.commitmentTotal);
  $("kpiExpenses").textContent = fmt(t.expenseTotal);
  $("kpiBalance").textContent = fmt(t.balance);
  $("kpiBalanceNote").textContent = t.carryForward !== 0 ? `Includes ${fmt(t.carryForward)} brought forward` : "";
  $("kpiSavings").textContent = fmt(t.savingsTotal);
  $("balanceCard").title = t.carryForward !== 0
    ? `Brought forward breakdown — previous months (salary − paid commitments): ${fmt(t.carrySalaryPaid)}; debts brought forward: ${fmt(-t.debtBroughtForwardAmt)}`
    : "";
  $("balanceCard").classList.toggle("positive", t.balance >= 0 && (t.salaryTotal > 0 || t.carryForward > 0));
  $("balanceCard").classList.toggle("negative", t.balance < 0);

  // Allocation bar (this month's salary: paid commitments + expenses + left in hand)
  const pct = (v) => (t.salaryTotal > 0 ? Math.min(100, Math.max(0, (v / t.salaryTotal) * 100)) : 0);
  const cPct = pct(t.paidTotal), ePct = pct(t.expenseTotal), clPct = pct(t.paidClaimTotal), sPct = pct(t.savingsTotal);
  const lPct = Math.max(0, 100 - cPct - ePct - clPct - sPct);
  $("allocCommit").style.width = cPct + "%";
  $("allocExpense").style.width = ePct + "%";
  $("allocLeft").style.width = lPct + "%";
  $("allocCommitPct").textContent = Math.round((t.salaryTotal ? t.paidTotal / t.salaryTotal * 100 : 0)) + "%";
  $("allocExpensePct").textContent = Math.round((t.salaryTotal ? t.expenseTotal / t.salaryTotal * 100 : 0)) + "%";
  const allocDenom = t.salaryTotal + t.carryForward;
  $("allocLeftPct").textContent = Math.round((allocDenom > 0 ? Math.min(100, Math.max(0, t.balance / allocDenom * 100)) : 100)) + "%";

  $("salaryTotal").textContent = fmt(t.salaryTotal);
  $("salaryTotalLabel").textContent = `Total Salary — ${monthLabel}`;

  $("tfootTotal").textContent = fmt(t.commitmentTotal);
  // Total Transfer — Sayang is auto-summed from Sayang-ticked rows (not editable itself)
  $("transferSayangTotal").textContent = fmt(t.sayangTotal);

  $("commitChips").innerHTML = `
    <span class="chip gold">Fixed <b>${fmt(t.fixedTotal)}</b> (${state.commitments.filter((c) => !isNonDeductible(c) && c.remark === "Fixed").length})</span>
    <span class="chip orange">Unfixed <b>${fmt(t.unfixedTotal)}</b> (${state.commitments.filter((c) => !isNonDeductible(c) && c.remark === "Unfixed").length})</span>
    <span class="chip green">Paid this month <b>${fmt(t.paidTotal)}</b> (${t.paidCount}/${t.deductibleCount})</span>
    <span class="chip pink">Transfer — Sayang <b>${fmt(t.sayangTotal)}</b> (${t.sayangItems.length} item${t.sayangItems.length === 1 ? "" : "s"})</span>`;

  // Expense breakdown chips by source
  const bySource = {};
  t.monthExpenses.forEach((e) => { bySource[e.source || "Maybank"] = (bySource[e.source || "Maybank"] || 0) + num(e.amount); });
  $("expenseChips").innerHTML = Object.entries(bySource)
    .map(([src, v]) => `<span class="chip">via <b>${esc(src)}</b> ${fmt(v)}</span>`).join("");
  $("expenseTotalSide").textContent = fmt(t.expenseTotal);
  $("expenseMonthLabel").textContent = `Expenses — ${monthLabel}`;
  $("expenseListTitle").textContent = `Purchases in ${monthLabel}`;


  renderExpenses(t.monthExpenses);
}

function monthName(ym) {
  if (!ym) return "this month";
  const d = new Date(ym + "-02T00:00:00");
  return isNaN(d) ? ym : d.toLocaleDateString("en-MY", { month: "long", year: "numeric" });
}

/* ---------- salary inputs ---------- */
/* Maybank, Grab and Other Sources: add as many amounts as you like — each card
   sums its own entries and all totals feed into Total Salary. The amount box
   clears after adding (nothing sits in it to mistouch); press Enter to add too. */
function addSalaryEntry(kind, amountId) {
  const amount = num($(amountId).value);
  if (amount <= 0) { alert("Please enter an amount above RM 0."); $(amountId).focus(); return; }
  const key = kind === "grab" ? "grabItems" : kind === "maybank" ? "maybankItems" : "otherItems";
  const list = state.salary[key];
  list.push({ id: uid(), label: "", amount, month: els.month.value || currentMonthKey() });
  $(amountId).value = "";
  save(); renderSalaryItems(); renderSummary();
  $(amountId).focus();
}
$("addMaybankBtn").addEventListener("click", () => addSalaryEntry("maybank", "salaryMaybank"));
$("addGrabBtn").addEventListener("click", () => addSalaryEntry("grab", "grabAmount"));
$("addOtherBtn").addEventListener("click", () => addSalaryEntry("other", "otherAmount"));

// Pressing Enter in the amount field adds the entry
[["salaryMaybank", "addMaybankBtn"], ["grabAmount", "addGrabBtn"], ["otherAmount", "addOtherBtn"]].forEach(([inputId, btnId]) => {
  $(inputId).addEventListener("keydown", (e) => {
    if (e.key !== "Enter") return;
    e.preventDefault();
    $(btnId).click();
  });
});

[["maybankList", "maybankItems"], ["grabList", "grabItems"], ["otherList", "otherItems"]].forEach(([listId, key]) => {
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
    // Automatic TouchNGo detection, plus any exclusion already stored on the row
    item.nonDeductible = isTouchNGoName(name) || String(item.id || "").endsWith("TouchNGo") || item.nonDeductible === true;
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
  const item = { id: uid(), name: "", amount: "", remark: "Fixed", duration: "Lifetime", endDate: "", paidMonths: {}, toSayang: false, nonDeductible: false };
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
  }
  // Jump the month picker to that purchase's month so it is visible (like
  // claims). Pre-Jan-2027 expenses stay on the current month and show under
  // "Earlier expenses" instead; either way an expense counts only in its
  // own month and never brings forward.
  const expenseMonth = String(data.date || "").slice(0, 7);
  if (MONTH_KEY_RE.test(expenseMonth) && expenseMonth >= FLOOR_MONTH) els.month.value = expenseMonth;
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
  };
  if (editingDebtId) {
    // Keep the original createdMonth: resetting it to the currently viewed
    // month would stop an unsettled debt bringing forward in earlier months.
    const db = state.debts.find((x) => x.id === editingDebtId);
    if (db) Object.assign(db, data);
  } else {
    state.debts.push({ id: uid(), ...data, createdMonth: els.month.value || currentMonthKey() });
  }
  save(); resetDebtForm(); renderDebts(); renderSummary();
});

$("dbCancelEdit").addEventListener("click", () => { resetDebtForm(); });

els.debtList.addEventListener("click", (e) => {
  const btn = e.target.closest("[data-action]"); if (!btn) return;
  const wrap = btn.closest(".expense-item");
  const db = state.debts.find((x) => x.id === wrap.dataset.id); if (!db) return;
  if (btn.dataset.action === "settle") {
    const amt = num(db.amount);
    // Ask how much was actually paid: the full amount settles (and removes) the
    // debt; a smaller amount pays part of it — that part is recorded as a
    // settlement expense this month and the remainder stays on the card.
    const paidInput = prompt(
      `How much did you pay for "${db.title}"?\nAmount owed: ${fmt(amt)}\nEnter the amount paid (the full amount settles this debt completely).`,
      String(db.amount)
    );
    if (paidInput === null) return; // cancelled — nothing changes
    const paidAmt = Math.round(num(paidInput) * 100) / 100;
    if (paidAmt <= 0) { alert("Please enter an amount paid above RM 0."); return; }
    if (paidAmt > amt) { alert(`That is more than the amount owed (${fmt(amt)}). Please enter ${fmt(amt)} or less.`); return; }
    const ym = els.month.value || currentMonthKey();
    const [yy, mm] = ym.split("-").map(Number);
    const day = Math.min(new Date().getDate(), new Date(Date.UTC(yy, mm, 0)).getUTCDate());
    const date = `${ym}-${String(day).padStart(2, "0")}`;
    state.expenses.push({
      id: uid(), title: `Debt settled: ${db.title}`, amount: paidAmt, date,
      category: "Other", source: "Maybank",
      note: String(db.lender || "").trim(),
      debtId: db.id, debtCreatedMonth: db.createdMonth || "",
    });
    if (paidAmt >= amt) {
      state.debts = state.debts.filter((x) => x.id !== db.id);
      if (editingDebtId === db.id) resetDebtForm();
    } else {
      db.amount = Math.round((amt - paidAmt) * 100) / 100;
    }
    save(); renderDebts(); renderSummary();
  } else if (btn.dataset.action === "delete") {
    if (!confirm(`Delete debt “${db.title}” (${fmt(num(db.amount))})?`)) return;
    state.debts = state.debts.filter((x) => x.id !== db.id);
    if (editingDebtId === db.id) resetDebtForm();
    save(); renderDebts(); renderSummary();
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

/* ---------- claims: add / edit / delete / mark paid (like expenses; the box totals unpaid claims — Paid taps deduct from box + balance) ---------- */
function resetClaimForm() {
  editingClaimId = null;
  els.claimForm.reset();
  els.clDate.value = todayISO();
  $("claimFormTitle").textContent = "+ Add a claim";
  $("clSubmitBtn").textContent = "Add claim";
  $("clCancelEdit").hidden = true;
  renderClaims();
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
  // Jump the month picker to the claim's month so it is visible in the list
  // (like expenses). Pre-Jan-2027 claims stay on the current month — while
  // unpaid they count in that month's Total - Credit Card box (see renderClaims).
  const claimMonth = String(data.date || "").slice(0, 7);
  if (MONTH_KEY_RE.test(claimMonth) && claimMonth >= FLOOR_MONTH) els.month.value = claimMonth;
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
  } else if (btn.dataset.action === "paid" || btn.dataset.action === "unpaid") {
    // Paid → the claim deducts from Balance Left (via paidClaimTotalForMonth) and moves
    // under "Paid claims" below; Unpaid again stops the deduction. Instant, no popup.
    cl.paid = btn.dataset.action === "paid";
    if (editingClaimId === cl.id) resetClaimForm();
    save(); renderClaims(); renderSummary();
  }
});

/* ---------- month picker ---------- */
/* ---------- savings: add / edit / delete (deducts from Balance Left in its own month) ---------- */
function resetSavingsForm() {
  editingSavingsId = null;
  els.savingsForm.reset();
  els.svDate.value = todayISO();
  $("savingsFormTitle").textContent = "+ Add savings";
  $("svSubmitBtn").textContent = "Add savings";
  $("svCancelEdit").hidden = true;
  renderSavings();
}

els.savingsForm.addEventListener("submit", (e) => {
  e.preventDefault();
  const title = $("svTitle").value.trim();
  const amount = num($("svAmount").value);
  if (!title || amount <= 0) { alert("Please enter what you are saving for and an amount above RM 0."); return; }
  const data = {
    title, amount,
    date: els.svDate.value || todayISO(),
    note: $("svNote").value.trim(),
  };
  if (editingSavingsId) {
    const sv = state.savings.find((x) => x.id === editingSavingsId);
    if (sv) Object.assign(sv, data);
  } else {
    state.savings.push({ id: uid(), ...data });
  }
  // Jump the month picker to the savings month so it is visible (like
  // expenses/claims). Pre-Jan-2027 savings stay on the current month; either
  // way savings count only in their own month and never bring forward.
  const savingsMonth = String(data.date || "").slice(0, 7);
  if (MONTH_KEY_RE.test(savingsMonth) && savingsMonth >= FLOOR_MONTH) els.month.value = savingsMonth;
  save(); resetSavingsForm(); renderSavings(); renderSummary();
});

$("svCancelEdit").addEventListener("click", resetSavingsForm);

els.savingsList.addEventListener("click", (e) => {
  const btn = e.target.closest("[data-action]"); if (!btn) return;
  const wrap = btn.closest(".expense-item");
  const sv = state.savings.find((x) => x.id === wrap.dataset.id); if (!sv) return;
  if (btn.dataset.action === "delete") {
    if (!confirm(`Delete savings \u201c${sv.title}\u201d (${fmt(num(sv.amount))})? It will be added back to your balance.`)) return;
    state.savings = state.savings.filter((x) => x.id !== sv.id);
    if (editingSavingsId === sv.id) resetSavingsForm();
    save(); renderSavings(); renderSummary();
  } else if (btn.dataset.action === "edit") {
    editingSavingsId = sv.id;
    $("svTitle").value = sv.title; $("svAmount").value = sv.amount;
    els.svDate.value = sv.date || todayISO();
    $("svNote").value = sv.note || "";
    $("savingsFormTitle").textContent = "\u270f\ufe0f Edit savings";
    $("svSubmitBtn").textContent = "Save changes";
    $("svCancelEdit").hidden = false;
    if (els.savingsForm.scrollIntoView) els.savingsForm.scrollIntoView({ behavior: "smooth", block: "center" });
    $("svTitle").focus();
  }
});

// Dashboard Savings card -> open the Savings page
$("savingsCard").addEventListener("click", () => { location.hash = "#/savings"; });

els.month.addEventListener("change", () => { renderCommitments(); renderClaims(); renderSavings(); renderSalaryItems(); renderDebts(); renderSummary(); });

/* ---------- import / reset ---------- */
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
    editingSavingsId = null;
    resetExpenseForm();
    resetDebtForm();
    resetClaimForm();
    resetSavingsForm();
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
  editingSavingsId = null;
  resetDebtForm();
  resetExpenseForm();
  resetClaimForm();
  resetSavingsForm();
  save(); init(false);
});

/* ---------- GitHub sync (private Gist via the user's own token) ----------
   The whole dashboard state is stored as montlyco-data.json inside one secret
   Gist. Save (top button) uploads it; Load downloads it on another device.
   The token lives only in syncConfig (separate localStorage key). */
function syncPayload() {
  return { app: "montlyco-dashboard", version: 1, exportedAt: new Date().toISOString(), data: state };
}

async function githubApi(path, { method = "GET", body } = {}) {
  const res = await fetch(`https://api.github.com${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${syncConfig.token}`,
      Accept: "application/vnd.github+json",
      "X-GitHub-Api-Version": "2022-11-28",
      ...(body ? { "Content-Type": "application/json" } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!res.ok) {
    let msg = `GitHub API ${res.status}`;
    try { const j = await res.json(); if (j && j.message) msg += `: ${j.message}`; } catch {}
    throw new Error(msg);
  }
  if (res.status === 204) return null;
  return res.json();
}

/* Find this dashboard's Gist: the saved ID first, otherwise search the user's
   own gists for our sync file (newest updated wins) so a fresh device only
   needs the token — no Gist ID to copy across. */
async function findSyncGist() {
  if (syncConfig.gistId) {
    try {
      const g = await githubApi(`/gists/${encodeURIComponent(syncConfig.gistId)}`);
      if (g && g.files && g.files[SYNC_GIST_FILE]) return g;
    } catch (e) {
      if (/404/.test(e.message)) syncConfig.gistId = "";
      else throw e;
    }
  }
  const matches = [];
  for (let page = 1; page <= 3; page++) {
    const list = await githubApi(`/gists?per_page=100&page=${page}`);
    if (!Array.isArray(list) || !list.length) break;
    list.forEach((g) => {
      if (g.files && g.files[SYNC_GIST_FILE]) matches.push(g);
    });
    if (list.length < 100) break;
  }
  matches.sort((a, b) => String(b.updated_at || "").localeCompare(String(a.updated_at || "")));
  if (matches.length) { syncConfig.gistId = matches[0].id; persistSyncConfig(); }
  return matches[0] || null;
}

async function verifyGitHubToken() {
  const user = await githubApi("/user");
  syncConfig.login = (user && user.login) || "";
  return user;
}

/* Upload current state to the sync Gist (creates it on first Save). */
async function pushToGitHub() {
  if (!syncConfig.token) throw new Error("No GitHub token connected yet.");
  const content = JSON.stringify(syncPayload(), null, 2);
  const fileBody = { description: SYNC_GIST_DESC, files: { [SYNC_GIST_FILE]: { content } } };
  let gist = null;
  if (syncConfig.gistId) {
    try {
      gist = await githubApi(`/gists/${encodeURIComponent(syncConfig.gistId)}`, { method: "PATCH", body: fileBody });
    } catch (e) {
      if (!/404/.test(e.message)) throw e;
      syncConfig.gistId = ""; // Gist was deleted on GitHub — recreate below
    }
  }
  if (!gist) {
    gist = await githubApi("/gists", { method: "POST", body: { ...fileBody, public: false } });
  }
  syncConfig.gistId = gist.id;
  syncConfig.lastSyncedAt = new Date().toISOString();
  persistSyncConfig();
  hasUnsyncedChanges = false;
  updateSyncStatus();
  return gist;
}

/* Download the sync Gist (auto-detected) and replace this device's data. */
async function pullFromGitHub() {
  if (!syncConfig.token) throw new Error("No GitHub token connected yet.");
  const gist = await findSyncGist();
  if (!gist) throw new Error("No MonthlyCo sync data found on GitHub yet — press Save on your other device first.");
  const file = gist.files[SYNC_GIST_FILE];
  let text = file.content || "";
  if (file.truncated && file.raw_url) {
    const raw = await fetch(file.raw_url);
    if (!raw.ok) throw new Error(`GitHub download failed (${raw.status})`);
    text = await raw.text();
  }
  const parsed = JSON.parse(text);
  const clean = sanitizeState((parsed && parsed.data) || parsed);
  if (!clean) throw new Error("The synced GitHub data could not be read.");
  state = clean;
  editingCommitmentId = null;
  editingExpenseId = null;
  editingDebtId = null;
  editingClaimId = null;
  editingSavingsId = null;
  resetExpenseForm();
  resetDebtForm();
  resetClaimForm();
  resetSavingsForm();
  save();
  init(false);
  syncConfig.lastSyncedAt = new Date().toISOString();
  persistSyncConfig();
  hasUnsyncedChanges = false;
  updateSyncStatus();
}

function setSyncBusy(busy) {
  syncBusy = busy;
  ["saveBtn", "githubSyncBtn", "syncConnectBtn", "syncLoadBtn"].forEach((id) => {
    const b = $(id);
    if (b) b.disabled = busy;
  });
  updateSyncStatus();
}

function refreshSyncDialog() {
  const tokenInput = $("syncTokenInput");
  const gistInput = $("syncGistIdInput");
  if (tokenInput) tokenInput.value = syncConfig.token || "";
  if (gistInput) gistInput.value = syncConfig.gistId || "";
  const disconnectBtn = $("syncDisconnectBtn");
  if (disconnectBtn) disconnectBtn.hidden = !syncConfig.token;
}

function openSyncDialog() {
  refreshSyncDialog();
  setSyncMessage(syncConfig.token
    ? `Connected${syncConfig.login ? ` as @${syncConfig.login}` : ""}. Press Save (top) to upload, or Load to pull the latest from another device.`
    : "");
  const dlg = $("syncDialog");
  if (dlg && !dlg.open) dlg.showModal();
}

/* Top Save button: always saves on this device, and syncs to GitHub when
   a token is connected. Without a token it opens the GitHub setup instead. */
async function handleSave() {
  save(); // localStorage first — your data is safe on this device regardless
  if (!syncConfig.token) {
    setSyncMessage("Saved on this device. Paste a GitHub token to also sync across devices.");
    openSyncDialog();
    return;
  }
  setSyncBusy(true);
  try {
    await pushToGitHub();
    setSyncMessage(`Saved & synced to GitHub ✓${syncConfig.login ? ` as @${syncConfig.login}` : ""}.`);
    const s = $("saveStatus");
    if (s) { s.textContent = "✓ Saved & synced to GitHub."; clearTimeout(save._t); save._t = setTimeout(() => (s.textContent = ""), 4000); }
  } catch (e) {
    setSyncMessage(`Saved on this device, but GitHub sync failed: ${e.message}`, true);
    updateSyncStatus();
  } finally {
    setSyncBusy(false);
  }
}

$("saveBtn").addEventListener("click", handleSave);
$("githubSyncBtn").addEventListener("click", openSyncDialog);
document.addEventListener("keydown", (e) => {
  if ((e.ctrlKey || e.metaKey) && String(e.key || "").toLowerCase() === "s") {
    e.preventDefault();
    handleSave();
  }
});

$("syncCloseBtn").addEventListener("click", () => { const d = $("syncDialog"); if (d) d.close(); });

$("syncConnectBtn").addEventListener("click", async () => {
  const tokenInput = $("syncTokenInput");
  const gistInput = $("syncGistIdInput");
  const newToken = tokenInput.value.trim();
  if (!newToken) { setSyncMessage("Paste your GitHub token first.", true); tokenInput.focus(); return; }
  const previous = { ...syncConfig };
  syncConfig.token = newToken;
  const wantedGistId = gistInput.value.trim();
  if (wantedGistId) syncConfig.gistId = wantedGistId;
  setSyncBusy(true);
  setSyncMessage("Connecting to GitHub…");
  try {
    await verifyGitHubToken();
    persistSyncConfig();
    setSyncMessage(`Connected as @${syncConfig.login || "?"}. Looking for your sync data…`);
    const gist = await findSyncGist().catch(() => null);
    persistSyncConfig();
    setSyncMessage(gist
      ? `Connected as @${syncConfig.login}. Sync data found — press Load from GitHub, or Save to upload this device's data.`
      : `Connected as @${syncConfig.login}. No sync data yet — press the Save button at the top to create it.`);
    refreshSyncDialog();
    updateSyncStatus();
  } catch (e) {
    syncConfig = previous; // bad token — keep whatever worked before
    persistSyncConfig();
    setSyncMessage(`Could not connect: ${e.message}. Check the token (classic token with the gist scope).`, true);
  } finally {
    setSyncBusy(false);
  }
});

$("syncLoadBtn").addEventListener("click", async () => {
  if (!syncConfig.token) {
    const tokenInput = $("syncTokenInput");
    if (tokenInput && tokenInput.value.trim()) { $("syncConnectBtn").click(); return; }
    setSyncMessage("Connect with your GitHub token first, then load.", true);
    return;
  }
  if (!confirm("Load the latest data from GitHub? It will replace the data currently on this device.")) return;
  setSyncBusy(true);
  setSyncMessage("Loading from GitHub…");
  try {
    await pullFromGitHub();
    setSyncMessage("Loaded from GitHub ✓ — this device now shows your synced data.");
  } catch (e) {
    setSyncMessage(`Load failed: ${e.message}`, true);
  } finally {
    setSyncBusy(false);
  }
});

$("syncDisconnectBtn").addEventListener("click", () => {
  if (!confirm("Disconnect GitHub on this device? Your data stays in this browser and on GitHub — only the token is removed here.")) return;
  syncConfig = { token: "", gistId: "", login: "", lastSyncedAt: "" };
  try { localStorage.removeItem(SYNC_KEY); } catch {}
  hasUnsyncedChanges = false;
  refreshSyncDialog();
  setSyncMessage("Disconnected. Reconnect anytime with the same token.");
  updateSyncStatus();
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
  els.expDate.value = todayISO();
  els.clDate.value = todayISO();
  els.svDate.value = todayISO();
  renderSalaryItems();
  renderCommitments();
  renderClaims();
  renderSavings();
  renderDebts();
  renderSummary();
  updateSyncStatus();
}


/* ---------- navigation: side menu + page views ----------
   Dashboard (KPIs + allocation + Monthly Salary) is the default home view.
   Monthly Commitments, My Expenses, My Claim, My Debt and Settings
   (Export/Import/Reset data) are separate pages.
   The side menu collapses when a page is chosen, when the backdrop outside
   the menu is tapped, via its close button, or on Escape. The current page
   is kept in the URL hash (#/dashboard, #/commitments, ...) so refresh and
   the browser back button stay on that page. */
const ROUTES = ["dashboard", "commitments", "expenses", "claims", "savings", "debts", "settings"];
const ROUTE_TITLES = {
  dashboard: "Monthly Commitments — Dashboard",
  commitments: "Monthly Commitments — Monthly Commitments",
  expenses: "Monthly Commitments — My Expenses",
  claims: "Monthly Commitments — My Claim",
  savings: "Monthly Commitments — Savings",
  debts: "Monthly Commitments — My Debt",
  settings: "Monthly Commitments — Settings",
};
const sideMenu = $("sideMenu"), sideBackdrop = $("sideBackdrop"), navToggleBtn = $("navToggleBtn");
function routeFromHash() {
  const r = String(location.hash || "").replace(/^#\/?/, "").split("?")[0];
  return ROUTES.includes(r) ? r : "dashboard";
}
function showView(route, opts = {}) {
  const target = ROUTES.includes(route) ? route : "dashboard";
  document.querySelectorAll("[data-view-section]").forEach((el) => {
    el.classList.toggle("is-active", el.dataset.viewSection === target);
  });
  document.querySelectorAll(".side-link").forEach((link) => {
    const active = link.dataset.route === target;
    link.classList.toggle("is-active", active);
    if (active) link.setAttribute("aria-current", "page");
    else link.removeAttribute("aria-current");
  });
  document.title = ROUTE_TITLES[target] || ROUTE_TITLES.dashboard;
  if (opts.scroll !== false) { try { window.scrollTo(0, 0); } catch (e) { /* headless/file contexts */ } }
  return target;
}
function setMenuOpen(open) {
  sideMenu.classList.toggle("is-open", open);
  sideBackdrop.classList.toggle("is-open", open);
  navToggleBtn.setAttribute("aria-expanded", String(open));
  sideMenu.setAttribute("aria-hidden", String(!open));
  if (open) sideMenu.removeAttribute("inert");
  else sideMenu.setAttribute("inert", "");
  document.body.classList.toggle("nav-locked", open);
}
function closeMenu() { setMenuOpen(false); }
navToggleBtn.addEventListener("click", () => setMenuOpen(!sideMenu.classList.contains("is-open")));
$("navCloseBtn").addEventListener("click", closeMenu);
sideBackdrop.addEventListener("click", closeMenu); // tap outside the sub menu -> collapse
document.addEventListener("keydown", (e) => { if (e.key === "Escape") closeMenu(); });
document.querySelectorAll(".side-link").forEach((link) => {
  link.addEventListener("click", () => {
    const route = link.dataset.route;
    closeMenu(); // choosing a page collapses the menu
    if (location.hash === "#/" + route) showView(route);
    else location.hash = "#/" + route; // hashchange handler shows the view
  });
});
window.addEventListener("hashchange", () => showView(routeFromHash()));
function initNavigation() {
  const route = showView(routeFromHash(), { scroll: false });
  if (location.hash !== "#/" + route) {
    try { history.replaceState(null, "", "#/" + route); } catch (e) { /* file:// contexts */ }
  }
  setMenuOpen(false);
}

/* ---------- website password lock (website only — the APK app never locks) ----------
   A static site has no server-side login, so this is a lock screen: the entered
   password is hashed with SHA-256 (pure JS below) and compared to the stored hash —
   the plain password is never kept in the code. The dashboard stays covered until it
   matches; the unlocked state lasts for the browser tab session only (reopening the
   site asks again). Native Capacitor (APK) runs skip the lock entirely. */
const SITE_PASSWORD_SHA256 = "7e09053b6d31dae81a5fc9f842f078bcd2b45f69461d5a48e56867e86bf1a6b9";
function sha256Hex(input) {
  const K = [1116352408, 1899447441, 3049323471, 3921009573, 961987163, 1508970993, 2453635748, 2870763221, 3624381080, 310598401, 607225278, 1426881987, 1925078388, 2162078206, 2614888103, 3248222580, 3835390401, 4022224774, 264347078, 604807628, 770255983, 1249150122, 1555081692, 1996064986, 2554220882, 2821834349, 2952996808, 3210313671, 3336571891, 3584528711, 113926993, 338241895, 666307205, 773529912, 1294757372, 1396182291, 1695183700, 1986661051, 2177026350, 2456956037, 2730485921, 2820302411, 3259730800, 3345764771, 3516065817, 3600352804, 4094571909, 275423344, 430227734, 506948616, 659060556, 883997877, 958139571, 1322822218, 1537002063, 1747873779, 1955562222, 2024104815, 2227730452, 2361852424, 2428436474, 2756734187, 3204031479, 3329325298];
  let H = [1779033703, 3144134277, 1013904242, 2773480762, 1359893119, 2600822924, 528734635, 1541459225];
  const bytes = [];
  for (let i = 0; i < input.length; i++) {
    const cp = input.codePointAt(i);
    if (cp > 0xffff) i++; // skip the low surrogate
    if (cp < 0x80) bytes.push(cp);
    else if (cp < 0x800) bytes.push(0xc0 | (cp >> 6), 0x80 | (cp & 63));
    else if (cp < 0x10000) bytes.push(0xe0 | (cp >> 12), 0x80 | ((cp >> 6) & 63), 0x80 | (cp & 63));
    else bytes.push(0xf0 | (cp >> 18), 0x80 | ((cp >> 12) & 63), 0x80 | ((cp >> 6) & 63), 0x80 | (cp & 63));
  }
  const bitLen = bytes.length * 8;
  const bitLenHi = Math.floor(bitLen / 4294967296);
  const bitLenLo = bitLen >>> 0;
  bytes.push(0x80);
  while (bytes.length % 64 !== 56) bytes.push(0);
  bytes.push((bitLenHi >>> 24) & 255, (bitLenHi >>> 16) & 255, (bitLenHi >>> 8) & 255, bitLenHi & 255);
  bytes.push((bitLenLo >>> 24) & 255, (bitLenLo >>> 16) & 255, (bitLenLo >>> 8) & 255, bitLenLo & 255);
  const rotr = (x, n) => (x >>> n) | (x << (32 - n));
  for (let chunk = 0; chunk < bytes.length; chunk += 64) {
    const w = new Array(64);
    for (let i = 0; i < 16; i++) {
      w[i] = (bytes[chunk + i * 4] << 24) | (bytes[chunk + i * 4 + 1] << 16) | (bytes[chunk + i * 4 + 2] << 8) | bytes[chunk + i * 4 + 3];
    }
    for (let i = 16; i < 64; i++) {
      const s0 = rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >>> 3);
      const s1 = rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) | 0;
    }
    let a = H[0], b = H[1], c = H[2], d = H[3], e = H[4], f = H[5], g = H[6], h = H[7];
    for (let i = 0; i < 64; i++) {
      const S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
      const ch = (e & f) ^ (~e & g);
      const t1 = (h + S1 + ch + K[i] + w[i]) | 0;
      const S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const t2 = (S0 + maj) | 0;
      h = g; g = f; f = e; e = (d + t1) | 0; d = c; c = b; b = a; a = (t1 + t2) | 0;
    }
    H = [(H[0] + a) | 0, (H[1] + b) | 0, (H[2] + c) | 0, (H[3] + d) | 0, (H[4] + e) | 0, (H[5] + f) | 0, (H[6] + g) | 0, (H[7] + h) | 0];
  }
  return H.map((x) => (x >>> 0).toString(16).padStart(8, "0")).join("");
}
const isNativeApp = (() => {
  try {
    return !!(window.Capacitor && typeof window.Capacitor.isNativePlatform === "function" && window.Capacitor.isNativePlatform())
      || window.location.protocol === "capacitor:";
  } catch { return false; }
})();
(function initLockScreen() {
  const lockScreen = $("lockScreen");
  if (!lockScreen) return;
  let unlocked = false;
  try { unlocked = sessionStorage.getItem("montlyco_unlocked") === "1"; } catch {}
  if (isNativeApp || unlocked) { lockScreen.hidden = true; return; }
  const form = $("lockForm"), pw = $("lockPassword");
  if (!form || !pw) { lockScreen.hidden = true; return; }
  pw.focus();
  form.addEventListener("submit", (e) => {
    e.preventDefault();
    if (sha256Hex(pw.value) === SITE_PASSWORD_SHA256) {
      try { sessionStorage.setItem("montlyco_unlocked", "1"); } catch {}
      lockScreen.hidden = true;
    } else {
      $("lockError").hidden = false;
      pw.value = "";
      pw.focus();
    }
  });
})();

init();
initNavigation();
