/* Monthly Commitments dashboard
   Salary (Maybank + Grab) − Commitments (auto-sum) − Expenses (added on purchase) = Balance
   Data persists in localStorage. Commitments & salary repeat monthly; expenses are per-month. */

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
    salary: { maybank: "", grab: "" },
    commitments: rows.map(([name, amount, remark, duration]) => ({ id: uid() + name, name, amount, remark, duration, paid: false, toSayang: SAYANG_SEED.has(name) })),
    expenses: [],
    debts: [],
  };
}

function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return seedState();
    const parsed = JSON.parse(raw);
    if (!parsed || !Array.isArray(parsed.commitments)) return seedState();
    parsed.salary = { maybank: "", grab: "", ...(parsed.salary || {}) };
    parsed.expenses = Array.isArray(parsed.expenses) ? parsed.expenses : [];
    parsed.debts = Array.isArray(parsed.debts) ? parsed.debts : [];
    // Migrate older saved data: default the Sayang ticks, drop the old editable transfer total.
    parsed.commitments.forEach((c) => { if (typeof c.toSayang !== "boolean") c.toSayang = SAYANG_SEED.has(c.name); });
    delete parsed.transferSayang;
    return parsed;
  } catch { return seedState(); }
}

let state = loadState();
let editingExpenseId = null;
let editingCommitmentId = null;
let editingDebtId = null;

const $ = (id) => document.getElementById(id);
const els = {
  month: $("monthPicker"), salaryMaybank: $("salaryMaybank"), salaryGrab: $("salaryGrab"),
  commitBody: $("commitBody"), expenseList: $("expenseList"), expenseEmpty: $("expenseEmpty"),
  form: $("expenseForm"), expDate: $("expDate"),
  debtForm: $("debtForm"), debtList: $("debtList"), debtEmpty: $("debtEmpty"),
};

function save() {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); } catch {}
  const s = $("saveStatus");
  if (s) { s.textContent = "✓ Saved automatically."; clearTimeout(save._t); save._t = setTimeout(() => (s.textContent = ""), 1800); }
}

/* ---------- derived totals ---------- */
function totals() {
  const commitmentTotal = state.commitments.reduce((a, c) => a + num(c.amount), 0);
  const fixedTotal = state.commitments.filter((c) => c.remark === "Fixed").reduce((a, c) => a + num(c.amount), 0);
  const unfixedTotal = commitmentTotal - fixedTotal;
  const paidTotal = state.commitments.filter((c) => c.paid).reduce((a, c) => a + num(c.amount), 0);
  const paidCount = state.commitments.filter((c) => c.paid).length;
  const sayangItems = state.commitments.filter((c) => c.toSayang);
  const sayangTotal = sayangItems.reduce((a, c) => a + num(c.amount), 0);
  const salaryTotal = num(state.salary.maybank) + num(state.salary.grab);
  const monthExpenses = expensesForMonth(els.month.value);
  const expenseTotal = monthExpenses.reduce((a, e) => a + num(e.amount), 0);
  return {
    commitmentTotal, fixedTotal, unfixedTotal, paidTotal, paidCount, sayangItems, sayangTotal,
    salaryTotal, expenseTotal, monthExpenses,
    balance: salaryTotal - commitmentTotal - expenseTotal,
    afterCommitments: salaryTotal - commitmentTotal,
  };
}

function expensesForMonth(month) {
  if (!month) return state.expenses;
  return state.expenses.filter((e) => String(e.date || "").startsWith(month));
}

/* Line-style SVG icons for the commitment row actions (pencil rotated 90 degrees). */
const ICON_EDIT = `<svg class="pencil-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M17 3a2.828 2.828 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5L17 3z"></path></svg>`;
const ICON_DELETE = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="3 6 5 6 21 6"></polyline><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path><line x1="10" y1="11" x2="10" y2="17"></line><line x1="14" y1="11" x2="14" y2="17"></line></svg>`;

/* ---------- render: commitments table ----------
   Rows are read-only text by default (no direct inline editing).
   Clicking the pencil icon turns that one row into inputs with Save / Cancel. */
function renderCommitments() {
  if (!state.commitments.length) {
    els.commitBody.innerHTML = `<tr><td colspan="8" style="text-align:center;color:var(--muted);padding:22px">No commitments yet — click “+ Add Commitment”.</td></tr>`;
    return;
  }
  els.commitBody.innerHTML = state.commitments.map((c, i) => {
    const paidCell = `<input type="checkbox" class="paid-check" data-field="paid" ${c.paid ? "checked" : ""} aria-label="Paid this month">`;
    if (c.id === editingCommitmentId) {
      return `
    <tr data-id="${c.id}" class="is-editing ${c.paid ? "is-paid" : ""}">
      <td class="cell-no">${i + 1}</td>
      <td class="cell-name"><input type="text" data-field="name" value="${esc(c.name)}" aria-label="Purpose" placeholder="Purpose…"></td>
      <td class="cell-amount"><input type="number" data-field="amount" value="${c.amount === "" || c.amount == null ? "" : c.amount}" min="0" step="0.01" inputmode="decimal" placeholder="—" aria-label="Amount in ringgit"></td>
      <td class="cell-remark">
        <select data-field="remark" class="${c.remark === "Fixed" ? "tag-fixed" : "tag-unfixed"}" aria-label="Fixed or unfixed">
          <option ${c.remark === "Fixed" ? "selected" : ""}>Fixed</option>
          <option ${c.remark === "Unfixed" ? "selected" : ""}>Unfixed</option>
        </select>
      </td>
      <td class="cell-duration"><input type="text" data-field="duration" value="${esc(c.duration)}" aria-label="Duration" placeholder="Lifetime, 2 Years…"></td>
      <td class="cell-paid">${paidCell}</td>
      <td class="cell-sayang"><label class="sayang-toggle" title="Tick to include this row in Total Transfer — Sayang"><input type="checkbox" class="sayang-check" data-field="toSayang" ${c.toSayang ? "checked" : ""} aria-label="Include in Total Transfer — Sayang"> Sayang</label></td>
      <td><div class="row-actions">
        <button type="button" class="small-btn save-btn" data-action="save">Save</button>
        <button type="button" class="small-btn" data-action="cancel">Cancel</button>
      </div></td>
    </tr>`;
    }
    return `
    <tr data-id="${c.id}" class="${c.paid ? "is-paid" : ""}">
      <td class="cell-no">${i + 1}</td>
      <td class="cell-name">${esc(c.name) || "—"}</td>
      <td class="cell-amount">${c.amount === "" || c.amount == null ? "—" : fmt(num(c.amount))}</td>
      <td class="cell-remark"><span class="remark-pill ${c.remark === "Fixed" ? "fixed" : "unfixed"}">${esc(c.remark)}</span></td>
      <td class="cell-duration">${esc(c.duration) || "—"}</td>
      <td class="cell-paid">${paidCell}</td>
      <td class="cell-sayang" title="${c.toSayang ? "Counted in Total Transfer — Sayang" : "Not counted in Total Transfer — Sayang"}">${c.toSayang ? "✓" : "—"}</td>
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
        <div class="expense-meta">${esc(e.date)} · Paid from ${esc(e.source || "Maybank")}${e.note ? " · " + esc(e.note) : ""}</div>
      </div>
      <div class="expense-amount">
        <strong>− ${fmt(num(e.amount))}</strong>
        <div class="expense-actions">
          <button type="button" class="small-btn" data-action="edit">Edit</button>
          <button type="button" class="small-btn del" data-action="delete">Delete</button>
        </div>
      </div>
    </div>`).join("");
  els.expenseEmpty.style.display = sorted.length ? "none" : "";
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
          <button type="button" class="small-btn" data-action="edit">Edit</button>
          <button type="button" class="small-btn del" data-action="delete">Delete</button>
        </div>
      </div>
    </div>`).join("");
  els.debtEmpty.style.display = sorted.length ? "none" : "";
}

/* ---------- render: all derived numbers ---------- */
function renderSummary() {
  const t = totals();
  const monthLabel = monthName(els.month.value);

  $("kpiSalary").textContent = fmt(t.salaryTotal);
  $("kpiSalaryNote").textContent = `Maybank ${fmt(num(state.salary.maybank))} + Grab ${fmt(num(state.salary.grab))}`;
  $("kpiCommitments").textContent = fmt(t.commitmentTotal);
  $("kpiCommitmentsNote").textContent = `${state.commitments.length} items · ${t.paidCount} paid (${fmt(t.paidTotal)})`;
  $("kpiExpenses").textContent = fmt(t.expenseTotal);
  $("kpiExpensesNote").textContent = t.monthExpenses.length
    ? `${t.monthExpenses.length} purchase(s) in ${monthLabel}`
    : `No purchases added in ${monthLabel} yet`;
  $("kpiBalance").textContent = fmt(t.balance);
  $("kpiBalanceNote").textContent = t.salaryTotal > 0
    ? (t.balance >= 0 ? "Positive — you still have this much left 💪" : "Negative — commitments + expenses exceed salary ⚠️")
    : "Enter salary below to activate";
  $("balanceCard").classList.toggle("positive", t.balance >= 0 && t.salaryTotal > 0);
  $("balanceCard").classList.toggle("negative", t.balance < 0);

  // Allocation bar
  const pct = (v) => (t.salaryTotal > 0 ? Math.min(100, Math.max(0, (v / t.salaryTotal) * 100)) : 0);
  const cPct = pct(t.commitmentTotal), ePct = pct(t.expenseTotal);
  const lPct = Math.max(0, 100 - cPct - ePct);
  $("allocCommit").style.width = cPct + "%";
  $("allocExpense").style.width = ePct + "%";
  $("allocLeft").style.width = lPct + "%";
  $("allocCommitPct").textContent = Math.round((t.salaryTotal ? t.commitmentTotal / t.salaryTotal * 100 : 0)) + "%";
  $("allocExpensePct").textContent = Math.round((t.salaryTotal ? t.expenseTotal / t.salaryTotal * 100 : 0)) + "%";
  $("allocLeftPct").textContent = Math.round((t.salaryTotal ? Math.max(0, t.balance / t.salaryTotal * 100) : 100)) + "%";
  $("allocText").textContent = t.salaryTotal > 0
    ? `Salary ${fmt(t.salaryTotal)} − Commitments ${fmt(t.commitmentTotal)} − Expenses (${monthLabel}) ${fmt(t.expenseTotal)} = ${fmt(t.balance)} left`
    : "Enter your Maybank / Grab salary below to see the breakdown";

  $("salaryTotal").textContent = fmt(t.salaryTotal);
  $("afterCommitmentsHint").innerHTML = `After commitments only: <b>${fmt(t.afterCommitments)}</b> — expenses you add below will reduce this further to your balance of <b>${fmt(t.balance)}</b>.`;

  $("tfootTotal").textContent = fmt(t.commitmentTotal);
  $("tfootSplit").textContent = `Fixed ${fmt(t.fixedTotal)} · Unfixed ${fmt(t.unfixedTotal)}`;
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
[["salaryMaybank", "maybank"], ["salaryGrab", "grab"]].forEach(([id, key]) => {
  $(id).addEventListener("input", (e) => { state.salary[key] = e.target.value; save(); renderSummary(); });
});

/* ---------- commitments: paid tick works directly; everything else needs Edit + Save ---------- */
els.commitBody.addEventListener("change", (e) => {
  if (!e.target.matches(".paid-check")) return;
  const tr = e.target.closest("tr[data-id]"); if (!tr) return;
  const item = state.commitments.find((c) => c.id === tr.dataset.id); if (!item) return;
  item.paid = e.target.checked;
  tr.classList.toggle("is-paid", item.paid);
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
    item.paid = tr.querySelector('[data-field="paid"]').checked;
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
  const item = { id: uid(), name: "", amount: "", remark: "Fixed", duration: "Lifetime", paid: false, toSayang: false };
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
    lender: $("dbLender").value,
    note: $("dbNote").value.trim(),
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
  if (btn.dataset.action === "delete") {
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

/* ---------- month picker ---------- */
els.month.addEventListener("change", renderSummary);

/* ---------- export & reset ---------- */
$("exportBtn").addEventListener("click", () => {
  const t = totals();
  const escCsv = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
  const lines = [
    "MONTHLY COMMITMENTS (" + monthName(els.month.value) + ")",
    `Salary - Maybank,${num(state.salary.maybank).toFixed(2)}`,
    `Salary - Grab,${num(state.salary.grab).toFixed(2)}`,
    `Total Salary,${t.salaryTotal.toFixed(2)}`,
    "",
    "No.,Purpose,Amount (RM),Remark,Duration,Paid,To Sayang",
    ...state.commitments.map((c, i) => [i + 1, escCsv(c.name), num(c.amount).toFixed(2), c.remark, escCsv(c.duration), c.paid ? "Yes" : "No", c.toSayang ? "Yes" : "No"].join(",")),
    ["TOTAL", "", t.commitmentTotal.toFixed(2), "", "", "", ""].join(","),
    ["Total Transfer - Sayang (auto-sum of To Sayang rows)", "", t.sayangTotal.toFixed(2), "", "", "", escCsv(t.sayangItems.map((c) => c.name).join(" + "))].join(","),
    "",
    `EXPENSES (${monthName(els.month.value)})`,
    "Date,Purpose,Category,Amount (RM),Paid From,Note",
    ...t.monthExpenses.map((e) => [e.date, escCsv(e.title), escCsv(e.category), num(e.amount).toFixed(2), escCsv(e.source), escCsv(e.note)].join(",")),
    ["TOTAL EXPENSES", "", "", t.expenseTotal.toFixed(2), "", ""].join(","),
    "",
    "DEBTS (not deducted from salary)",
    "Debt,Lender,Amount (RM),Due Date,Note",
    ...state.debts.map((d) => [escCsv(d.title), escCsv(d.lender), num(d.amount).toFixed(2), d.due || "", escCsv(d.note)].join(",")),
    ["TOTAL DEBT", "", state.debts.reduce((a, d) => a + num(d.amount), 0).toFixed(2), "", ""].join(","),
    "",
    `BALANCE (Salary - Commitments - Expenses),${t.balance.toFixed(2)}`,
  ];
  const blob = new Blob(["\ufeff" + lines.join("\r\n")], { type: "text/csv;charset=utf-8" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `monthly-commitments-${els.month.value || "dashboard"}.csv`;
  a.click();
  URL.revokeObjectURL(a.href);
});

$("resetBtn").addEventListener("click", () => {
  if (!confirm("Reset ALL data (salary, commitments, expenses) back to your original spreadsheet? This cannot be undone.")) return;
  state = seedState();
  editingCommitmentId = null;
  editingDebtId = null;
  resetDebtForm();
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
  els.salaryGrab.value = state.salary.grab ?? "";
  els.expDate.value = todayISO();
  renderCommitments();
  renderDebts();
  renderSummary();
}

init();
