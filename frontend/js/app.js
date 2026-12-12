import { api } from './api.js';
import {
  renderBillCard,
  renderIncomeCard,
  renderKeepAliveCard,
  renderLoanCard,
  renderReminderCard,
  renderSummaryHero,
  renderWhatsappHub,
} from './components.js';
import {
  addDaysDateInput,
  daysLeftFromToday,
  escapeHtml,
  formatDate,
  formatPkr,
  todayDateInput,
  toLocalDateTimeInput,
} from './format.js';

const state = {
  activeTab: 'overview',
  ledgerSubTab: 'loans', // 'loans' | 'bills'
  ledgerFilter: 'all', // 'all' | 'pending' | 'overdue' | 'cleared'
  incomeFilter: 'All', // 'All' | 'Client' | 'Salary' | 'Repayment' | 'Other'
  health: null,
  summary: null,
  loans: [],
  bills: [],
  income: [],
  reminders: [],
  sheetMode: 'loan', // 'loan' | 'bill' | 'income' | 'reminder'
  editing: null, // { type, item }
  qrPollTimer: null,
};

const els = {
  main: document.getElementById('mainContent'),
  dbModePill: document.getElementById('dbModePill'),
  dbModeText: document.getElementById('dbModeText'),
  waStatusPill: document.getElementById('waStatusPill'),
  waStatusText: document.getElementById('waStatusText'),
  navAlertBadge: document.getElementById('navAlertBadge'),
  desktopAlertBadge: document.getElementById('desktopAlertBadge'),
  fabQuickAdd: document.getElementById('fabQuickAdd'),
  desktopQuickAdd: document.getElementById('desktopQuickAdd'),
  sheetBackdrop: document.getElementById('sheetBackdrop'),
  sheetTitle: document.getElementById('sheetTitle'),
  sheetTypeTabs: document.getElementById('sheetTypeTabs'),
  quickAddForm: document.getElementById('quickAddForm'),
  closeSheetBtn: document.getElementById('closeSheetBtn'),
  toastRegion: document.getElementById('toastRegion'),
};

function showToast(message, isError = false) {
  const toast = document.createElement('div');
  toast.className = `toast ${isError ? 'toast--error' : ''}`;
  toast.textContent = message;
  els.toastRegion.appendChild(toast);
  setTimeout(() => toast.remove(), 3400);
}

async function refreshAll() {
  try {
    const [health, summary, loansRes, billsRes, incomeRes, remindersRes] = await Promise.all([
      api.getHealth(),
      api.getSummary(),
      api.listLoans(),
      api.listBills(),
      api.listIncome(),
      api.listReminders(),
    ]);

    state.health = health;
    state.summary = summary;
    state.loans = loansRes.items || [];
    state.bills = billsRes.items || [];
    state.income = incomeRes.items || [];
    state.reminders = remindersRes.items || [];

    updateHeaderBadges();
    renderActiveTab();
    manageQrPolling();
  } catch (err) {
    showToast(err.message || 'Failed to sync data', true);
  }
}

function updateHeaderBadges() {
  const mode = state.health?.storageMode;
  if (mode === 'supabase') {
    els.dbModePill.className = 'status-pill status-pill--ok';
    els.dbModeText.textContent = 'Supabase';
  } else {
    els.dbModePill.className = 'status-pill status-pill--warn';
    els.dbModeText.textContent = 'Local Mode';
  }

  const waState = state.health?.whatsapp?.state || 'offline';
  if (waState === 'connected') {
    els.waStatusPill.className = 'status-pill status-pill--ok';
    els.waStatusText.textContent = 'WA Live';
  } else if (waState === 'qr_ready') {
    els.waStatusPill.className = 'status-pill status-pill--warn';
    els.waStatusText.textContent = 'Scan QR';
  } else {
    els.waStatusPill.className = 'status-pill status-pill--danger';
    els.waStatusText.textContent = 'WA Off';
  }

  const alertCount = state.summary?.upcomingDueCount || 0;
  for (const badge of [els.navAlertBadge, els.desktopAlertBadge]) {
    if (!badge) continue;
    if (alertCount > 0) {
      badge.textContent = String(alertCount);
      badge.classList.remove('hidden');
    } else {
      badge.classList.add('hidden');
    }
  }
}

function manageQrPolling() {
  const waState = state.health?.whatsapp?.state;
  const needsPoll = waState === 'qr_ready' || waState === 'connecting' || waState === 'reconnecting';
  if (needsPoll && !state.qrPollTimer) {
    state.qrPollTimer = setInterval(async () => {
      try {
        const res = await api.getWhatsappStatus();
        if (state.health) {
          state.health.whatsapp = res.whatsapp;
          state.health.scheduler.lastSweepResult = res.lastSweepResult;
        }
        updateHeaderBadges();
        if (state.activeTab === 'alerts') renderActiveTab();
        if (res.whatsapp?.state === 'connected') {
          clearInterval(state.qrPollTimer);
          state.qrPollTimer = null;
          showToast('WhatsApp connected successfully!');
        }
      } catch {
        // ignore transient poll error
      }
    }, 3500);
  } else if (!needsPoll && state.qrPollTimer) {
    clearInterval(state.qrPollTimer);
    state.qrPollTimer = null;
  }
}

function setActiveTab(tab) {
  state.activeTab = tab;
  document.querySelectorAll('[data-tab]').forEach((btn) => {
    btn.classList.toggle('is-active', btn.dataset.tab === tab);
  });
  renderActiveTab();
}

function renderActiveTab() {
  if (!state.summary) return;
  if (state.activeTab === 'overview') return renderOverview();
  if (state.activeTab === 'ledger') return renderLedger();
  if (state.activeTab === 'income') return renderIncomeView();
  if (state.activeTab === 'alerts') return renderAlertsView();
}

function renderOverview() {
  const alerts = state.summary.upcomingDueAlerts || [];
  const pendingLoans = state.loans.filter((l) => l.status === 'pending').slice(0, 3);
  const unpaidBills = state.bills.filter((b) => b.status === 'unpaid').slice(0, 3);
  const recentIncome = state.income.slice(0, 3);

  els.main.innerHTML = `
    ${renderSummaryHero(state.summary)}

    <div class="overview-grid">
      <section class="flex flex-col gap-2.5">
        <div class="section-header">
          <h2 class="section-title">Active Loans &amp; Bills</h2>
          <button type="button" class="section-action" data-go-tab="ledger">View All &rarr;</button>
        </div>
        ${
          pendingLoans.length || unpaidBills.length
            ? `<div class="item-list">
                ${pendingLoans.map(renderLoanCard).join('')}
                ${unpaidBills.map(renderBillCard).join('')}
              </div>`
            : `<div class="empty-state">All loans and bills are cleared! Tap + to log a new entry.</div>`
        }
      </section>

      <div class="overview-side-stack">
        <section class="flex flex-col gap-2.5">
          <div class="section-header">
            <h2 class="section-title">Upcoming &amp; Overdue Alerts</h2>
            <button type="button" class="section-action" data-go-tab="alerts">WhatsApp Hub &rarr;</button>
          </div>
          ${
            alerts.length
              ? `<div class="item-list">
                  ${alerts
                    .slice(0, 4)
                    .map(
                      (a) => `
                      <div class="glass-card flex items-center justify-between gap-3 ${a.severity === 'overdue' ? 'border-rose-500/40' : ''}">
                        <div>
                          <div class="flex items-center gap-2">
                            <span class="badge ${a.severity === 'overdue' ? 'badge--overdue' : a.severity === 'due_today' ? 'badge--today' : 'badge--soon'}">
                              ${a.severity === 'overdue' ? `OVERDUE ${Math.abs(a.days_left)}d` : a.days_left === 0 ? 'TODAY' : `IN ${a.days_left}d`}
                            </span>
                            <span class="text-[11px] uppercase tracking-wider text-slate-400">${escapeHtml(a.kind)}</span>
                          </div>
                          <p class="m-0 mt-1 text-sm font-bold text-slate-100">${escapeHtml(a.title)}</p>
                          <p class="m-0 text-xs text-slate-400">${escapeHtml(a.subtitle)} &middot; ${formatDate(a.due_date)}</p>
                        </div>
                        <div class="entry-amount ${a.severity === 'overdue' ? 'text-rose' : 'text-gold'}">${formatPkr(a.amount)}</div>
                      </div>
                    `
                    )
                    .join('')}
                </div>`
              : `<div class="empty-state">No overdue or due-soon loans or bills right now.</div>`
          }
        </section>

        <section class="flex flex-col gap-2.5">
          <div class="section-header">
            <h2 class="section-title">Recent Income</h2>
            <button type="button" class="section-action" data-go-tab="income">View Log &rarr;</button>
          </div>
          ${
            recentIncome.length
              ? `<div class="item-list">${recentIncome.map(renderIncomeCard).join('')}</div>`
              : `<div class="empty-state">No income logged yet. Tap + to record income.</div>`
          }
        </section>
      </div>
    </div>
  `;
}

function renderLedger() {
  const isLoans = state.ledgerSubTab === 'loans';
  const rawList = isLoans ? state.loans : state.bills;

  const filtered = rawList.filter((item) => {
    const isDone = isLoans ? item.status === 'cleared' : item.status === 'paid';
    const isOverdue = !isDone && daysLeftFromToday(item.due_date) < 0;
    if (state.ledgerFilter === 'pending') return !isDone;
    if (state.ledgerFilter === 'overdue') return isOverdue;
    if (state.ledgerFilter === 'cleared') return isDone;
    return true;
  });

  els.main.innerHTML = `
    <div class="segmented" role="tablist">
      <button type="button" class="segmented-btn ${isLoans ? 'is-active' : ''}" data-subtab="loans">
        Loans &amp; Udhaar (${state.loans.length})
      </button>
      <button type="button" class="segmented-btn ${!isLoans ? 'is-active' : ''}" data-subtab="bills">
        Bills &amp; Dues (${state.bills.length})
      </button>
    </div>

    <div class="chip-strip">
      ${[
        ['all', 'All'],
        ['pending', isLoans ? 'Pending' : 'Unpaid'],
        ['overdue', 'Overdue'],
        ['cleared', isLoans ? 'Cleared' : 'Paid'],
      ]
        .map(
          ([key, label]) => `
            <button type="button" class="filter-chip ${state.ledgerFilter === key ? 'is-active' : ''}" data-ledger-filter="${key}">
              ${label}
            </button>
          `
        )
        .join('')}
    </div>

    <div class="item-list">
      ${
        filtered.length
          ? filtered.map((item) => (isLoans ? renderLoanCard(item) : renderBillCard(item))).join('')
          : `<div class="empty-state">No ${isLoans ? 'loans' : 'bills'} match this filter.</div>`
      }
    </div>
  `;
}

function renderIncomeView() {
  const types = ['All', 'Client', 'Salary', 'Repayment', 'Other'];
  const filtered =
    state.incomeFilter === 'All'
      ? state.income
      : state.income.filter((i) => i.source_type === state.incomeFilter);

  const filteredTotal = filtered.reduce((sum, i) => sum + Number(i.amount || 0), 0);

  els.main.innerHTML = `
    <section class="glass-card flex items-center justify-between gap-3">
      <div>
        <span class="eyebrow">${escapeHtml(state.incomeFilter)} Income Total</span>
        <div class="hero-amount text-emerald mt-1 text-2xl">${formatPkr(filteredTotal)}</div>
      </div>
      <button type="button" class="secondary-btn" data-open-add="income">+ Log Income</button>
    </section>

    <div class="chip-strip">
      ${types
        .map(
          (t) => `
            <button type="button" class="filter-chip ${state.incomeFilter === t ? 'is-active' : ''}" data-income-filter="${t}">
              ${t}
            </button>
          `
        )
        .join('')}
    </div>

    <div class="item-list">
      ${
        filtered.length
          ? filtered.map(renderIncomeCard).join('')
          : `<div class="empty-state">No income entries in this category yet.</div>`
      }
    </div>
  `;
}

function renderAlertsView() {
  els.main.innerHTML = `
    <div class="alerts-top-grid">
      ${renderWhatsappHub(state.health?.whatsapp, state.health?.scheduler?.lastSweepResult)}
      ${renderKeepAliveCard(state.health?.ping)}
    </div>

    <section class="flex flex-col gap-2.5">
      <div class="section-header">
        <h2 class="section-title">Custom WhatsApp Reminders</h2>
        <button type="button" class="section-action" data-open-add="reminder">+ Schedule New</button>
      </div>
      ${
        state.reminders.length
          ? `<div class="item-list">${state.reminders.map(renderReminderCard).join('')}</div>`
          : `<div class="empty-state">No custom reminders scheduled. Tap "+ Schedule New" or + to create one!</div>`
      }
    </section>
  `;
}

/* -------------------- Quick-Add & Edit Sheet -------------------- */
function openSheet(mode = 'loan', editingItem = null) {
  state.sheetMode = mode;
  state.editing = editingItem ? { type: mode, item: editingItem } : null;

  els.sheetTitle.textContent = editingItem ? `Edit ${mode.toUpperCase()}` : 'Quick Add';
  els.sheetTypeTabs.classList.toggle('hidden', Boolean(editingItem));

  document.querySelectorAll('.type-chip').forEach((chip) => {
    chip.classList.toggle('is-active', chip.dataset.formType === mode);
  });

  renderSheetForm();
  els.sheetBackdrop.classList.remove('hidden');
}

function closeSheet() {
  els.sheetBackdrop.classList.add('hidden');
  state.editing = null;
}

function renderSheetForm() {
  const item = state.editing?.item || {};

  if (state.sheetMode === 'loan') {
    els.quickAddForm.innerHTML = `
      <div class="form-field">
        <label class="field-label" for="loanPerson">Person Name *</label>
        <input id="loanPerson" name="person_name" class="field-input" required placeholder="e.g., Hamza Tariq" value="${escapeHtml(item.person_name || '')}" />
      </div>
      <div class="form-row">
        <div class="form-field">
          <label class="field-label" for="loanAmount">Amount (PKR) *</label>
          <input id="loanAmount" name="amount" type="number" step="0.01" min="1" class="field-input" required placeholder="15000" value="${escapeHtml(item.amount || '')}" />
        </div>
        <div class="form-field">
          <label class="field-label" for="loanDueDate">Due Date *</label>
          <input id="loanDueDate" name="due_date" type="date" class="field-input" required value="${escapeHtml((item.due_date || addDaysDateInput(3)).slice(0, 10))}" />
        </div>
      </div>
      <div class="form-row">
        <div class="form-field">
          <label class="field-label" for="loanType">Direction</label>
          <select id="loanType" name="loan_type" class="field-select">
            <option value="payable" ${item.loan_type !== 'receivable' ? 'selected' : ''}>I Owe (Payable)</option>
            <option value="receivable" ${item.loan_type === 'receivable' ? 'selected' : ''}>Owed to Me (Receivable)</option>
          </select>
        </div>
        <div class="form-field">
          <label class="field-label" for="loanPhone">WhatsApp Phone (Optional)</label>
          <input id="loanPhone" name="phone_number" class="field-input" placeholder="03001234567" value="${escapeHtml(item.phone_number || '')}" />
        </div>
      </div>
      <div class="form-field">
        <label class="field-label" for="loanReason">Reason</label>
        <input id="loanReason" name="reason" class="field-input" placeholder="e.g., Medical / Laptop repair / Udhaar" value="${escapeHtml(item.reason || '')}" />
      </div>
      <button type="submit" class="primary-btn">${state.editing ? 'Save Loan Changes' : 'Save Loan'}</button>
    `;
    return;
  }

  if (state.sheetMode === 'bill') {
    els.quickAddForm.innerHTML = `
      <div class="form-field">
        <label class="field-label" for="billTitle">Bill / Service Name *</label>
        <input id="billTitle" name="title" class="field-input" required placeholder="e.g., K-Electric, PTCL Fiber, House Rent" value="${escapeHtml(item.title || '')}" />
      </div>
      <div class="form-row">
        <div class="form-field">
          <label class="field-label" for="billAmount">Amount (PKR) *</label>
          <input id="billAmount" name="amount" type="number" step="0.01" min="1" class="field-input" required placeholder="12500" value="${escapeHtml(item.amount || '')}" />
        </div>
        <div class="form-field">
          <label class="field-label" for="billDueDate">Due Date *</label>
          <input id="billDueDate" name="due_date" type="date" class="field-input" required value="${escapeHtml((item.due_date || addDaysDateInput(5)).slice(0, 10))}" />
        </div>
      </div>
      <div class="form-row">
        <div class="form-field">
          <label class="field-label" for="billCategory">Category</label>
          <select id="billCategory" name="category" class="field-select">
            ${['Electricity', 'Gas', 'Internet', 'Water', 'Rent', 'Subscription', 'Utility', 'Other']
              .map((c) => `<option value="${c}" ${item.category === c ? 'selected' : ''}>${c}</option>`)
              .join('')}
          </select>
        </div>
        <div class="form-field">
          <label class="field-label" for="billRecurrence">Recurrence</label>
          <select id="billRecurrence" name="recurrence" class="field-select">
            ${[
              ['monthly', 'Monthly'],
              ['none', 'One-time'],
              ['weekly', 'Weekly'],
              ['quarterly', 'Quarterly'],
              ['yearly', 'Yearly'],
            ]
              .map(([val, lbl]) => `<option value="${val}" ${(item.recurrence || 'monthly') === val ? 'selected' : ''}>${lbl}</option>`)
              .join('')}
          </select>
        </div>
      </div>
      <div class="form-field">
        <label class="field-label" for="billNotes">Notes (Optional)</label>
        <input id="billNotes" name="notes" class="field-input" placeholder="Consumer ID or reference" value="${escapeHtml(item.notes || '')}" />
      </div>
      <button type="submit" class="primary-btn">${state.editing ? 'Save Bill Changes' : 'Save Bill'}</button>
    `;
    return;
  }

  if (state.sheetMode === 'income') {
    els.quickAddForm.innerHTML = `
      <div class="form-row">
        <div class="form-field">
          <label class="field-label" for="incomeType">Source Type *</label>
          <select id="incomeType" name="source_type" class="field-select">
            ${['Client', 'Salary', 'Repayment', 'Other']
              .map((t) => `<option value="${t}" ${(item.source_type || 'Client') === t ? 'selected' : ''}>${t}</option>`)
              .join('')}
          </select>
        </div>
        <div class="form-field">
          <label class="field-label" for="incomeDate">Received Date *</label>
          <input id="incomeDate" name="received_date" type="date" class="field-input" required value="${escapeHtml((item.received_date || todayDateInput()).slice(0, 10))}" />
        </div>
      </div>
      <div class="form-field">
        <label class="field-label" for="incomeName">Source Name *</label>
        <input id="incomeName" name="source_name" class="field-input" required placeholder="e.g., Acme Studio, Monthly Salary, Ali Repayment" value="${escapeHtml(item.source_name || '')}" />
      </div>
      <div class="form-field">
        <label class="field-label" for="incomeAmount">Amount (PKR) *</label>
        <input id="incomeAmount" name="amount" type="number" step="0.01" min="1" class="field-input" required placeholder="85000" value="${escapeHtml(item.amount || '')}" />
      </div>
      <div class="form-field">
        <label class="field-label" for="incomeNotes">Notes (Optional)</label>
        <input id="incomeNotes" name="notes" class="field-input" placeholder="Invoice #, bank transfer, etc." value="${escapeHtml(item.notes || '')}" />
      </div>
      <button type="submit" class="primary-btn">${state.editing ? 'Save Income Changes' : 'Log Income'}</button>
    `;
    return;
  }

  // Custom WhatsApp Reminder form
  const defaultSchedule = toLocalDateTimeInput(Date.now() + 3 * 86400000);
  const currentTarget = state.health?.whatsapp?.targetNumber;
  els.quickAddForm.innerHTML = `
    <div class="form-field">
      <label class="field-label">Quick Schedule Presets</label>
      <div class="chip-strip">
        <button type="button" class="filter-chip" data-preset-hours="2">In 2 Hours</button>
        <button type="button" class="filter-chip" data-preset-days="1">Tomorrow 9 AM</button>
        <button type="button" class="filter-chip" data-preset-days="3">After 3 Days</button>
        <button type="button" class="filter-chip" data-preset-days="7">After 7 Days</button>
      </div>
    </div>
    <div class="form-row">
      <div class="form-field">
        <label class="field-label" for="remTitle">Reminder Title</label>
        <input id="remTitle" name="title" class="field-input" placeholder="e.g., Pay Rent / Call Client" value="${escapeHtml(item.title || '')}" />
      </div>
      <div class="form-field">
        <label class="field-label" for="remPhone">Send To Number (Optional)</label>
        <input id="remPhone" name="recipient_phone" class="field-input" placeholder="${currentTarget ? `Blank = +${escapeHtml(currentTarget)}` : 'e.g. 923001234567'}" value="${escapeHtml(item.recipient_phone || '')}" />
      </div>
    </div>
    <div class="form-field">
      <label class="field-label" for="remAt">Date &amp; Time *</label>
      <input id="remAt" name="scheduled_at" type="datetime-local" class="field-input" required value="${escapeHtml(defaultSchedule)}" />
    </div>
    <div class="form-field">
      <label class="field-label" for="remMsg">Custom WhatsApp Message *</label>
      <textarea id="remMsg" name="message" rows="3" class="field-textarea" required placeholder="Write the exact WhatsApp message to send...">${escapeHtml(item.message || '')}</textarea>
    </div>
    <button type="submit" class="primary-btn">Schedule WhatsApp Alert</button>
  `;
}

/* -------------------- Event Wiring -------------------- */
document.querySelectorAll('[data-tab]').forEach((btn) => {
  btn.addEventListener('click', () => setActiveTab(btn.dataset.tab));
});

els.waStatusPill.addEventListener('click', () => setActiveTab('alerts'));

const handleOpenQuickAdd = () => {
  const defaultMode =
    state.activeTab === 'income'
      ? 'income'
      : state.activeTab === 'alerts'
        ? 'reminder'
        : state.activeTab === 'ledger' && state.ledgerSubTab === 'bills'
          ? 'bill'
          : 'loan';
  openSheet(defaultMode);
};

els.fabQuickAdd.addEventListener('click', handleOpenQuickAdd);
if (els.desktopQuickAdd) {
  els.desktopQuickAdd.addEventListener('click', handleOpenQuickAdd);
}

els.closeSheetBtn.addEventListener('click', closeSheet);
els.sheetBackdrop.addEventListener('click', (e) => {
  if (e.target === els.sheetBackdrop) closeSheet();
});

els.sheetTypeTabs.addEventListener('click', (e) => {
  const btn = e.target.closest('.type-chip');
  if (!btn) return;
  state.sheetMode = btn.dataset.formType;
  document.querySelectorAll('.type-chip').forEach((c) => {
    c.classList.toggle('is-active', c === btn);
  });
  renderSheetForm();
});

els.quickAddForm.addEventListener('click', (e) => {
  const presetBtn = e.target.closest('[data-preset-hours], [data-preset-days]');
  if (!presetBtn) return;
  const input = document.getElementById('remAt');
  if (!input) return;

  const target = new Date();
  if (presetBtn.dataset.presetHours) {
    target.setHours(target.getHours() + Number(presetBtn.dataset.presetHours));
  } else if (presetBtn.dataset.presetDays) {
    target.setDate(target.getDate() + Number(presetBtn.dataset.presetDays));
    target.setHours(9, 0, 0, 0);
  }
  input.value = toLocalDateTimeInput(target);
});

els.quickAddForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  const fd = new FormData(els.quickAddForm);
  const payload = Object.fromEntries(fd.entries());

  try {
    if (state.sheetMode === 'loan') {
      if (state.editing) {
        await api.updateLoan(state.editing.item.id, payload);
        showToast('Loan updated.');
      } else {
        await api.createLoan(payload);
        showToast('Loan added to Khata.');
      }
    } else if (state.sheetMode === 'bill') {
      if (state.editing) {
        await api.updateBill(state.editing.item.id, payload);
        showToast('Bill updated.');
      } else {
        await api.createBill(payload);
        showToast('Bill added.');
      }
    } else if (state.sheetMode === 'income') {
      if (state.editing) {
        await api.updateIncome(state.editing.item.id, payload);
        showToast('Income entry updated.');
      } else {
        await api.createIncome(payload);
        showToast('Income logged.');
      }
    } else if (state.sheetMode === 'reminder') {
      payload.scheduled_at = new Date(payload.scheduled_at).toISOString();
      await api.createReminder(payload);
      showToast('WhatsApp reminder scheduled!');
    }

    closeSheet();
    await refreshAll();
  } catch (err) {
    showToast(err.message, true);
  }
});

// Delegated interactions across main view
els.main.addEventListener('click', async (e) => {
  const goTab = e.target.closest('[data-go-tab]');
  if (goTab) return setActiveTab(goTab.dataset.goTab);

  const openAdd = e.target.closest('[data-open-add]');
  if (openAdd) return openSheet(openAdd.dataset.openAdd);

  const subTab = e.target.closest('[data-subtab]');
  if (subTab) {
    state.ledgerSubTab = subTab.dataset.subtab;
    return renderLedger();
  }

  const ledgerFilter = e.target.closest('[data-ledger-filter]');
  if (ledgerFilter) {
    state.ledgerFilter = ledgerFilter.dataset.ledgerFilter;
    return renderLedger();
  }

  const incomeFilter = e.target.closest('[data-income-filter]');
  if (incomeFilter) {
    state.incomeFilter = incomeFilter.dataset.incomeFilter;
    return renderIncomeView();
  }

  const actionBtn = e.target.closest('[data-action]');
  if (!actionBtn) return;

  const { action, id } = actionBtn.dataset;

  try {
    if (action === 'toggle-loan') {
      await api.toggleLoan(id);
      showToast('Loan status updated.');
      await refreshAll();
    } else if (action === 'remind-loan') {
      await api.remindLoan(id);
      showToast('WhatsApp loan alert sent!');
    } else if (action === 'edit-loan') {
      const item = state.loans.find((l) => l.id === id);
      if (item) openSheet('loan', item);
    } else if (action === 'delete-loan') {
      await api.deleteLoan(id);
      showToast('Loan deleted.');
      await refreshAll();
    } else if (action === 'toggle-bill') {
      await api.toggleBill(id);
      showToast('Bill status updated.');
      await refreshAll();
    } else if (action === 'remind-bill') {
      await api.remindBill(id);
      showToast('WhatsApp bill alert sent!');
    } else if (action === 'edit-bill') {
      const item = state.bills.find((b) => b.id === id);
      if (item) openSheet('bill', item);
    } else if (action === 'delete-bill') {
      await api.deleteBill(id);
      showToast('Bill deleted.');
      await refreshAll();
    } else if (action === 'edit-income') {
      const item = state.income.find((i) => i.id === id);
      if (item) openSheet('income', item);
    } else if (action === 'delete-income') {
      await api.deleteIncome(id);
      showToast('Income entry deleted.');
      await refreshAll();
    } else if (action === 'send-reminder-now') {
      await api.sendReminderNow(id);
      showToast('Custom WhatsApp reminder sent!');
      await refreshAll();
    } else if (action === 'delete-reminder') {
      await api.deleteReminder(id);
      showToast('Reminder deleted.');
      await refreshAll();
    } else if (action === 'wa-test') {
      const res = await api.sendTestWhatsapp();
      showToast(`Test WhatsApp alert sent to +${res.delivery?.phone || state.health?.whatsapp?.targetNumber || ''}!`);
    } else if (action === 'wa-run-due') {
      const res = await api.runDueCheckNow(true);
      showToast(res.result?.message || 'Due check completed.');
      await refreshAll();
    } else if (action === 'wa-reconnect') {
      await api.reconnectWhatsapp(false);
      showToast('Refreshing WhatsApp connection...');
      await refreshAll();
    } else if (action === 'wa-reset') {
      await api.reconnectWhatsapp(true);
      showToast('Session cleared. Scan new QR code.');
      await refreshAll();
    } else if (action === 'ping-now') {
      const res = await api.triggerPingNow();
      if (res.ok) {
        showToast(`Ping OK (${res.ping?.lastLatencyMs ?? 0}ms)`);
      } else {
        showToast(res.ping?.lastError || 'Ping failed', true);
      }
      await refreshAll();
    }
  } catch (err) {
    showToast(err.message, true);
  }
});

// Delegated submit for WhatsApp target number form inside Alerts tab
els.main.addEventListener('submit', async (e) => {
  if (e.target.id !== 'waTargetForm') return;
  e.preventDefault();
  const input = document.getElementById('waTargetInput');
  try {
    const res = await api.setWhatsappTarget(input?.value || '');
    showToast(`Send To number saved: +${res.whatsapp?.targetNumber}`);
    await refreshAll();
  } catch (err) {
    showToast(err.message, true);
  }
});

// Boot application
refreshAll();
