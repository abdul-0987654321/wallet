/**
 * Format a Date object into YYYY-MM-DD in the given IANA timezone.
 */
export function getLocalDateString(date = new Date(), timeZone = 'Asia/Karachi') {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);

  const map = Object.fromEntries(parts.map((p) => [p.type, p.value]));
  return `${map.year}-${map.month}-${map.day}`;
}

/**
 * Compute whole calendar days between today (in timeZone) and a YYYY-MM-DD due date.
 * Negative = overdue, 0 = due today, positive = days remaining.
 */
export function daysUntilDue(dueDateStr, now = new Date(), timeZone = 'Asia/Karachi') {
  const todayStr = getLocalDateString(now, timeZone);
  const [ty, tm, td] = todayStr.split('-').map(Number);
  const [dy, dm, dd] = String(dueDateStr).slice(0, 10).split('-').map(Number);

  const todayUtc = Date.UTC(ty, tm - 1, td);
  const dueUtc = Date.UTC(dy, dm - 1, dd);
  return Math.round((dueUtc - todayUtc) / 86400000);
}

export function formatPkr(amount) {
  const num = Number(amount || 0);
  return `Rs. ${num.toLocaleString('en-PK', { maximumFractionDigits: 2 })}`;
}

/**
 * Build the Personal Khata dashboard summary metrics and upcoming/overdue alerts.
 */
export async function buildSummary(repo, config, now = new Date()) {
  const [loans, bills, incomeSources, customReminders] = await Promise.all([
    repo.listLoans(),
    repo.listBills(),
    repo.listIncome(),
    repo.listReminders(),
  ]);

  const totalIncomeReceived = incomeSources.reduce((sum, item) => sum + Number(item.amount || 0), 0);

  let pendingLoansPayable = 0;
  let pendingLoansReceivable = 0;
  let clearedLoansTotal = 0;
  let clearedLoansCount = 0;

  for (const loan of loans) {
    const amt = Number(loan.amount || 0);
    if (loan.status === 'cleared') {
      clearedLoansTotal += amt;
      clearedLoansCount += 1;
    } else if (loan.loan_type === 'receivable') {
      pendingLoansReceivable += amt;
    } else {
      pendingLoansPayable += amt;
    }
  }

  let unpaidBillsTotal = 0;
  let paidBillsTotal = 0;
  let paidBillsCount = 0;

  for (const bill of bills) {
    const amt = Number(bill.amount || 0);
    if (bill.status === 'paid') {
      paidBillsTotal += amt;
      paidBillsCount += 1;
    } else {
      unpaidBillsTotal += amt;
    }
  }

  const totalPendingPayables = pendingLoansPayable + unpaidBillsTotal;
  const totalCleared = clearedLoansTotal + paidBillsTotal;

  const dueAlerts = [];

  for (const loan of loans) {
    if (loan.status !== 'pending') continue;
    const daysLeft = daysUntilDue(loan.due_date, now, config.timezone);
    if (daysLeft <= config.alertDaysBefore) {
      dueAlerts.push({
        kind: 'loan',
        id: loan.id,
        title: loan.person_name,
        subtitle: loan.reason || (loan.loan_type === 'receivable' ? 'Udhaar Receivable' : 'Loan Payable'),
        loan_type: loan.loan_type,
        amount: Number(loan.amount),
        due_date: loan.due_date,
        days_left: daysLeft,
        severity: daysLeft < 0 ? 'overdue' : daysLeft === 0 ? 'due_today' : 'due_soon',
      });
    }
  }

  for (const bill of bills) {
    if (bill.status !== 'unpaid') continue;
    const daysLeft = daysUntilDue(bill.due_date, now, config.timezone);
    if (daysLeft <= config.alertDaysBefore) {
      dueAlerts.push({
        kind: 'bill',
        id: bill.id,
        title: bill.title,
        subtitle: bill.category || 'Utility Bill',
        amount: Number(bill.amount),
        due_date: bill.due_date,
        days_left: daysLeft,
        severity: daysLeft < 0 ? 'overdue' : daysLeft === 0 ? 'due_today' : 'due_soon',
      });
    }
  }

  dueAlerts.sort((a, b) => a.days_left - b.days_left);

  const pendingCustomReminders = customReminders.filter((r) => r.status === 'pending');

  return {
    currency: 'PKR',
    storageMode: repo.mode,
    totalIncomeReceived,
    totalPendingPayables,
    pendingLoansPayable,
    pendingLoansReceivable,
    unpaidBillsTotal,
    totalCleared,
    clearedCount: clearedLoansCount + paidBillsCount,
    overdueCount: dueAlerts.filter((a) => a.severity === 'overdue').length,
    upcomingDueCount: dueAlerts.length,
    pendingCustomRemindersCount: pendingCustomReminders.length,
    upcomingDueAlerts: dueAlerts,
    counts: {
      loansPending: loans.filter((l) => l.status === 'pending').length,
      loansCleared: clearedLoansCount,
      billsUnpaid: bills.filter((b) => b.status === 'unpaid').length,
      billsPaid: paidBillsCount,
      incomeEntries: incomeSources.length,
      customRemindersPending: pendingCustomReminders.length,
    },
  };
}
