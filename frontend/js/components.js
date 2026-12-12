import { dueBadgeInfo, escapeHtml, formatDate, formatDateTime, formatPkr } from './format.js';

const ICON_BELL = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/></svg>`;
const ICON_EDIT = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.121 2.121 0 1 1 3 3L7 19l-4 1 1-4Z"/></svg>`;
const ICON_TRASH = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6M14 11v6"/></svg>`;

/**
 * Top Summary Card (no multi-wallet cards, no progress bars).
 */
export function renderSummaryHero(summary) {
  return `
    <section class="summary-hero" aria-label="Khata Summary">
      <div class="summary-top-row">
        <div>
          <span class="eyebrow">Total Pending Payables (Loans + Bills)</span>
          <div class="hero-amount">${formatPkr(summary.totalPendingPayables)}</div>
          <div class="hero-sub">
            Loans ${formatPkr(summary.pendingLoansPayable)} &middot; Bills ${formatPkr(summary.unpaidBillsTotal)}
          </div>
        </div>
        <span class="badge ${summary.overdueCount > 0 ? 'badge--overdue' : 'badge--ok'}">
          ${summary.overdueCount > 0 ? `${summary.overdueCount} Overdue` : 'On Track'}
        </span>
      </div>

      <div class="kpi-grid">
        <div class="kpi-tile">
          <div class="kpi-label"><span>Total Income Received</span></div>
          <div class="kpi-value text-emerald">${formatPkr(summary.totalIncomeReceived)}</div>
          <div class="kpi-meta">${summary.counts.incomeEntries} logged source(s)</div>
        </div>

        <div class="kpi-tile">
          <div class="kpi-label"><span>Total Pending Payables</span></div>
          <div class="kpi-value text-gold">${formatPkr(summary.totalPendingPayables)}</div>
          <div class="kpi-meta">${summary.counts.loansPending} loans &middot; ${summary.counts.billsUnpaid} bills</div>
        </div>

        <div class="kpi-tile">
          <div class="kpi-label"><span>Total Cleared</span></div>
          <div class="kpi-value text-emerald">${formatPkr(summary.totalCleared)}</div>
          <div class="kpi-meta">${summary.clearedCount} settled item(s)</div>
        </div>

        <div class="kpi-tile">
          <div class="kpi-label"><span>Upcoming Due Alerts</span></div>
          <div class="kpi-value ${summary.upcomingDueCount > 0 ? 'text-rose' : 'text-primary'}">${summary.upcomingDueCount}</div>
          <div class="kpi-meta">${summary.pendingCustomRemindersCount} custom WA alert(s)</div>
        </div>
      </div>
    </section>
  `;
}

export function renderLoanCard(loan) {
  const isCleared = loan.status === 'cleared';
  const badge = dueBadgeInfo(loan.due_date, isCleared, 'CLEARED');
  const typeTag = loan.loan_type === 'receivable' ? 'Owed to Me' : 'I Owe';

  return `
    <article class="entry-card ${isCleared ? 'is-cleared' : ''} ${badge.isOverdue ? 'is-overdue' : ''}">
      <div class="entry-top">
        <div>
          <h3 class="entry-title">${escapeHtml(loan.person_name)}</h3>
          <p class="entry-subtitle">
            ${escapeHtml(loan.reason || 'Personal Udhaar')} &middot; Due ${formatDate(loan.due_date)}
          </p>
        </div>
        <div class="entry-amount ${isCleared ? 'text-emerald' : badge.isOverdue ? 'text-rose' : 'text-gold'}">
          ${formatPkr(loan.amount)}
        </div>
      </div>

      <div class="entry-footer">
        <div class="badge-row">
          <span class="badge ${badge.badgeClass}">${escapeHtml(badge.label)}</span>
          <span class="badge badge--neutral">${typeTag}</span>
        </div>

        <div class="entry-actions">
          <button
            type="button"
            class="toggle-btn ${isCleared ? 'is-done' : ''}"
            data-action="toggle-loan"
            data-id="${escapeHtml(loan.id)}"
          >
            ${isCleared ? 'Cleared ✓' : 'Mark Cleared'}
          </button>
          ${
            !isCleared
              ? `<button type="button" class="icon-btn" title="Send WhatsApp Alert" data-action="remind-loan" data-id="${escapeHtml(loan.id)}">${ICON_BELL}</button>`
              : ''
          }
          <button type="button" class="icon-btn" title="Edit Loan" data-action="edit-loan" data-id="${escapeHtml(loan.id)}">${ICON_EDIT}</button>
          <button type="button" class="icon-btn icon-btn--danger" title="Delete Loan" data-action="delete-loan" data-id="${escapeHtml(loan.id)}">${ICON_TRASH}</button>
        </div>
      </div>
    </article>
  `;
}

export function renderBillCard(bill) {
  const isPaid = bill.status === 'paid';
  const badge = dueBadgeInfo(bill.due_date, isPaid, 'PAID');
  const recurrenceLabel =
    bill.recurrence && bill.recurrence !== 'none'
      ? bill.recurrence.charAt(0).toUpperCase() + bill.recurrence.slice(1)
      : 'One-time';

  return `
    <article class="entry-card ${isPaid ? 'is-cleared' : ''} ${badge.isOverdue ? 'is-overdue' : ''}">
      <div class="entry-top">
        <div>
          <h3 class="entry-title">${escapeHtml(bill.title)}</h3>
          <p class="entry-subtitle">
            ${escapeHtml(bill.category)} &middot; Due ${formatDate(bill.due_date)}
          </p>
        </div>
        <div class="entry-amount ${isPaid ? 'text-emerald' : badge.isOverdue ? 'text-rose' : 'text-gold'}">
          ${formatPkr(bill.amount)}
        </div>
      </div>

      <div class="entry-footer">
        <div class="badge-row">
          <span class="badge ${badge.badgeClass}">${escapeHtml(badge.label)}</span>
          <span class="badge badge--neutral">${escapeHtml(recurrenceLabel)}</span>
        </div>

        <div class="entry-actions">
          <button
            type="button"
            class="toggle-btn ${isPaid ? 'is-done' : ''}"
            data-action="toggle-bill"
            data-id="${escapeHtml(bill.id)}"
          >
            ${isPaid ? 'Paid ✓' : 'Mark Paid'}
          </button>
          ${
            !isPaid
              ? `<button type="button" class="icon-btn" title="Send WhatsApp Bill Alert" data-action="remind-bill" data-id="${escapeHtml(bill.id)}">${ICON_BELL}</button>`
              : ''
          }
          <button type="button" class="icon-btn" title="Edit Bill" data-action="edit-bill" data-id="${escapeHtml(bill.id)}">${ICON_EDIT}</button>
          <button type="button" class="icon-btn icon-btn--danger" title="Delete Bill" data-action="delete-bill" data-id="${escapeHtml(bill.id)}">${ICON_TRASH}</button>
        </div>
      </div>
    </article>
  `;
}

export function renderIncomeCard(income) {
  return `
    <article class="entry-card">
      <div class="entry-top">
        <div>
          <h3 class="entry-title">${escapeHtml(income.source_name)}</h3>
          <p class="entry-subtitle">
            ${formatDate(income.received_date)}${income.notes ? ` &middot; ${escapeHtml(income.notes)}` : ''}
          </p>
        </div>
        <div class="entry-amount text-emerald">+${formatPkr(income.amount)}</div>
      </div>

      <div class="entry-footer">
        <div class="badge-row">
          <span class="badge badge--ok">${escapeHtml(income.source_type)}</span>
        </div>
        <div class="entry-actions">
          <button type="button" class="icon-btn" title="Edit Income" data-action="edit-income" data-id="${escapeHtml(income.id)}">${ICON_EDIT}</button>
          <button type="button" class="icon-btn icon-btn--danger" title="Delete Income" data-action="delete-income" data-id="${escapeHtml(income.id)}">${ICON_TRASH}</button>
        </div>
      </div>
    </article>
  `;
}

export function renderReminderCard(rem) {
  const statusMap = {
    pending: { label: 'SCHEDULED', cls: 'badge--soon' },
    sent: { label: 'SENT ✓', cls: 'badge--ok' },
    failed: { label: 'FAILED', cls: 'badge--overdue' },
    cancelled: { label: 'CANCELLED', cls: 'badge--neutral' },
  };
  const st = statusMap[rem.status] || statusMap.pending;

  return `
    <article class="entry-card ${rem.status === 'sent' ? 'is-cleared' : ''}">
      <div class="entry-top">
        <div>
          <h3 class="entry-title">${escapeHtml(rem.title)}</h3>
          <p class="entry-subtitle">
            ${formatDateTime(rem.scheduled_at)}
            ${rem.recipient_phone ? ` &middot; To ${escapeHtml(rem.recipient_phone)}` : ' &middot; To My WhatsApp'}
          </p>
        </div>
        <span class="badge ${st.cls}">${st.label}</span>
      </div>

      <p class="m-0 text-[13px] leading-relaxed text-slate-200 bg-slate-950/60 px-3 py-2 rounded-xl border border-slate-800/80">
        ${escapeHtml(rem.message)}
      </p>

      ${
        rem.error_message
          ? `<p class="m-0 text-[11px] text-rose-300">Error: ${escapeHtml(rem.error_message)}</p>`
          : ''
      }

      <div class="entry-footer">
        <span class="text-[11px] text-slate-400">
          ${rem.sent_at ? `Sent ${formatDateTime(rem.sent_at)}` : 'Managed by node-cron + Baileys'}
        </span>
        <div class="entry-actions">
          ${
            rem.status !== 'sent'
              ? `<button type="button" class="toggle-btn" data-action="send-reminder-now" data-id="${escapeHtml(rem.id)}">Send Now</button>`
              : ''
          }
          <button type="button" class="icon-btn icon-btn--danger" title="Delete Reminder" data-action="delete-reminder" data-id="${escapeHtml(rem.id)}">${ICON_TRASH}</button>
        </div>
      </div>
    </article>
  `;
}

export function renderWhatsappHub(waStatus, lastSweepResult) {
  const state = waStatus?.state || 'offline';
  const stateLabel =
    state === 'connected'
      ? 'Connected & Ready'
      : state === 'qr_ready'
        ? 'Scan QR in WhatsApp'
        : state === 'disabled'
          ? 'Disabled via ENV'
          : state === 'logged_out'
            ? 'Logged Out'
            : 'Connecting...';

  const pillClass =
    state === 'connected'
      ? 'badge--ok'
      : state === 'qr_ready' || state === 'reconnecting' || state === 'connecting'
        ? 'badge--today'
        : 'badge--overdue';

  const targetPhone = waStatus?.targetNumber || '';
  const connectedPhone = waStatus?.connectedUser?.phone || '';

  return `
    <section class="glass-card flex flex-col gap-3">
      <div class="flex items-start justify-between gap-2">
        <div>
          <span class="eyebrow">Baileys WhatsApp Engine</span>
          <h2 class="section-title mt-1">${escapeHtml(stateLabel)}</h2>
          <p class="entry-subtitle">
            ${
              waStatus?.connectedUser
                ? `Connected As: +${escapeHtml(connectedPhone || waStatus.connectedUser.id)} (${escapeHtml(waStatus.connectedUser.name || 'Linked')})`
                : 'Scan QR below to link your WhatsApp'
            }
          </p>
        </div>
        <span class="badge ${pillClass}">${escapeHtml(state.toUpperCase())}</span>
      </div>

      <div class="badge-row">
        <span class="badge ${targetPhone ? 'badge--soon' : 'badge--overdue'}">
          Send To: ${targetPhone ? `+${escapeHtml(targetPhone)}` : 'Not Configured'}
        </span>
        ${
          connectedPhone
            ? `<span class="badge badge--ok">Linked: +${escapeHtml(connectedPhone)}</span>`
            : ''
        }
      </div>

      <form id="waTargetForm" class="flex items-center gap-2">
        <input
          id="waTargetInput"
          name="phone"
          type="text"
          class="field-input flex-1"
          placeholder="Send to number (e.g. 923001234567)"
          value="${escapeHtml(targetPhone)}"
        />
        <button type="submit" class="secondary-btn whitespace-nowrap">Save Number</button>
      </form>

      ${
        waStatus?.qrDataUrl
          ? `
            <div class="qr-box">
              <img src="${waStatus.qrDataUrl}" alt="WhatsApp Link QR Code" />
              <p class="m-0 text-xs text-slate-300 text-center">
                Open WhatsApp &rarr; Linked Devices &rarr; Link a Device (also printed in terminal)
              </p>
            </div>
          `
          : ''
      }

      ${
        waStatus?.lastError
          ? `<p class="m-0 text-xs text-rose-300">${escapeHtml(waStatus.lastError)}</p>`
          : ''
      }

      <div class="grid grid-cols-2 gap-2">
        <button type="button" class="secondary-btn" data-action="wa-test">
          Send Test Alert
        </button>
        <button type="button" class="secondary-btn" data-action="wa-run-due">
          Run Due Check Now
        </button>
      </div>

      ${
        state !== 'connected'
          ? `<button type="button" class="secondary-btn" data-action="wa-reconnect">Reconnect / Refresh QR</button>`
          : `<button type="button" class="secondary-btn text-rose-300" data-action="wa-reset">Reset WhatsApp Session</button>`
      }

      ${
        lastSweepResult
          ? `<p class="m-0 text-[11px] text-slate-400">Last auto-check: ${escapeHtml(lastSweepResult.message)}</p>`
          : ''
      }
    </section>
  `;
}

export function renderKeepAliveCard(ping) {
  const enabled = ping?.enabled !== false;
  const lastStatus = ping?.lastStatus || 'idle';
  const badgeCls = !enabled
    ? 'badge--neutral'
    : lastStatus === 'error'
      ? 'badge--overdue'
      : lastStatus === 'ok'
        ? 'badge--ok'
        : 'badge--soon';
  const badgeLabel = !enabled
    ? 'DISABLED'
    : lastStatus === 'ok'
      ? `LIVE · ${ping.lastLatencyMs ?? 0}ms`
      : lastStatus === 'error'
        ? 'PING FAILED'
        : 'SCHEDULED (5m)';

  return `
    <section class="glass-card flex flex-col gap-2.5">
      <div class="flex items-start justify-between gap-2">
        <div>
          <span class="eyebrow">Render Keep-Alive Ping</span>
          <h2 class="section-title mt-1">Auto-Ping Every 5 Minutes</h2>
          <p class="entry-subtitle break-all">
            Target: ${escapeHtml(ping?.targetUrl || '/api/ping')}
          </p>
        </div>
        <span class="badge ${badgeCls}">${escapeHtml(badgeLabel)}</span>
      </div>

      <div class="kpi-grid kpi-grid--two mt-0">
        <div class="kpi-tile">
          <div class="kpi-label"><span>Total Pings</span></div>
          <div class="kpi-value text-gold">${Number(ping?.totalPings || 0)}</div>
          <div class="kpi-meta">Cron: ${escapeHtml(ping?.cronExpression || '*/5 * * * *')}</div>
        </div>
        <div class="kpi-tile">
          <div class="kpi-label"><span>Last Ping</span></div>
          <div class="kpi-value text-sm ${lastStatus === 'error' ? 'text-rose' : 'text-emerald'}">
            ${ping?.lastPingAt ? escapeHtml(formatDateTime(ping.lastPingAt)) : 'Pending'}
          </div>
          <div class="kpi-meta">
            ${ping?.lastLatencyMs != null ? `Latency: ${ping.lastLatencyMs}ms` : 'Waiting for first tick'}
          </div>
        </div>
      </div>

      ${
        ping?.lastError
          ? `<p class="m-0 text-xs text-rose-300">Error: ${escapeHtml(ping.lastError)}</p>`
          : ''
      }

      <button type="button" class="secondary-btn" data-action="ping-now">
        Ping Server Now
      </button>
    </section>
  `;
}
