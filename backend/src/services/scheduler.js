import cron from 'node-cron';
import { daysUntilDue, formatPkr, getLocalDateString } from './summary.js';

/**
 * Scheduler engine powered by node-cron for:
 * 1. Automated WhatsApp alerts on due-soon / overdue loans and bills.
 * 2. Exact-time custom WhatsApp reminders stored in Supabase.
 */
export class AlertScheduler {
  constructor(repo, whatsapp, config) {
    this.repo = repo;
    this.whatsapp = whatsapp;
    this.config = config;
    this.dueTask = null;
    this.customTask = null;
    this.lastSweepResult = null;
  }

  start() {
    this.stop();

    if (cron.validate(this.config.dueAlertCron)) {
      this.dueTask = cron.schedule(
        this.config.dueAlertCron,
        () => {
          this.runDueAlertSweep().catch((err) => {
            console.error('[Scheduler] Due alert sweep error:', err.message);
          });
        },
        { timezone: this.config.timezone }
      );
    } else {
      console.warn(`[Scheduler] Invalid DUE_ALERT_CRON "${this.config.dueAlertCron}", skipping schedule.`);
    }

    if (cron.validate(this.config.customReminderCron)) {
      this.customTask = cron.schedule(
        this.config.customReminderCron,
        () => {
          this.runCustomReminderSweep().catch((err) => {
            console.error('[Scheduler] Custom reminder sweep error:', err.message);
          });
        },
        { timezone: this.config.timezone }
      );
    } else {
      console.warn(
        `[Scheduler] Invalid CUSTOM_REMINDER_CRON "${this.config.customReminderCron}", skipping schedule.`
      );
    }

    console.log(
      `[Scheduler] Active (due="${this.config.dueAlertCron}", custom="${this.config.customReminderCron}", tz=${this.config.timezone})`
    );
  }

  stop() {
    if (this.dueTask) {
      this.dueTask.stop();
      this.dueTask = null;
    }
    if (this.customTask) {
      this.customTask.stop();
      this.customTask = null;
    }
  }

  #wasAlertedToday(lastAlertedAt, now) {
    if (!lastAlertedAt) return false;
    const today = getLocalDateString(now, this.config.timezone);
    const alertedDay = getLocalDateString(new Date(lastAlertedAt), this.config.timezone);
    return today === alertedDay;
  }

  /**
   * Build and send automated WhatsApp alerts for loans & bills that are due soon or overdue.
   */
  async runDueAlertSweep({ force = false, now = new Date() } = {}) {
    const [loans, bills] = await Promise.all([this.repo.listLoans(), this.repo.listBills()]);
    const lines = [];
    const loanIdsToMark = [];
    const billIdsToMark = [];

    for (const loan of loans) {
      if (loan.status !== 'pending') continue;
      const daysLeft = daysUntilDue(loan.due_date, now, this.config.timezone);
      if (daysLeft > this.config.alertDaysBefore) continue;
      if (!force && this.#wasAlertedToday(loan.last_alerted_at, now)) continue;

      const urgency =
        daysLeft < 0
          ? `OVERDUE by ${Math.abs(daysLeft)}d`
          : daysLeft === 0
            ? 'DUE TODAY'
            : `Due in ${daysLeft}d`;
      const direction = loan.loan_type === 'receivable' ? 'Receivable' : 'Payable';
      lines.push(
        `• *Loan (${direction})*: ${loan.person_name} — *${formatPkr(loan.amount)}* (${urgency}, ${loan.due_date})${loan.reason ? ` — _${loan.reason}_` : ''}`
      );
      loanIdsToMark.push(loan.id);
    }

    for (const bill of bills) {
      if (bill.status !== 'unpaid') continue;
      const daysLeft = daysUntilDue(bill.due_date, now, this.config.timezone);
      if (daysLeft > this.config.alertDaysBefore) continue;
      if (!force && this.#wasAlertedToday(bill.last_alerted_at, now)) continue;

      const urgency =
        daysLeft < 0
          ? `OVERDUE by ${Math.abs(daysLeft)}d`
          : daysLeft === 0
            ? 'DUE TODAY'
            : `Due in ${daysLeft}d`;
      lines.push(
        `• *Bill (${bill.category})*: ${bill.title} — *${formatPkr(bill.amount)}* (${urgency}, ${bill.due_date})`
      );
      billIdsToMark.push(bill.id);
    }

    if (lines.length === 0) {
      const summary = {
        checkedAt: now.toISOString(),
        alertsSent: 0,
        message: 'No due-soon or overdue items require alerting right now.',
      };
      this.lastSweepResult = summary;
      return summary;
    }

    const digest = [
      '🔔 *Personal Khata — Due & Overdue Alert*',
      '',
      ...lines,
      '',
      '_Sent automatically by your Khata Alert Engine._',
    ].join('\n');

    await this.whatsapp.sendMessage(null, digest);

    const timestamp = now.toISOString();
    await Promise.all([
      ...loanIdsToMark.map((id) => this.repo.updateLoan(id, { last_alerted_at: timestamp })),
      ...billIdsToMark.map((id) => this.repo.updateBill(id, { last_alerted_at: timestamp })),
    ]);

    const summary = {
      checkedAt: timestamp,
      alertsSent: lines.length,
      loansAlerted: loanIdsToMark.length,
      billsAlerted: billIdsToMark.length,
      message: `Sent WhatsApp digest for ${lines.length} item(s).`,
    };
    this.lastSweepResult = summary;
    return summary;
  }

  /**
   * Check and deliver any scheduled custom_reminders whose scheduled_at <= now.
   */
  async runCustomReminderSweep({ now = new Date() } = {}) {
    const dueReminders = await this.repo.listDueCustomReminders(now.toISOString());
    const results = [];

    for (const reminder of dueReminders) {
      const text = reminder.title
        ? `⏰ *${reminder.title}*\n\n${reminder.message}`
        : `⏰ *Khata Reminder*\n\n${reminder.message}`;

      try {
        await this.whatsapp.sendMessage(reminder.recipient_phone || null, text);
        const updated = await this.repo.updateReminder(reminder.id, {
          status: 'sent',
          sent_at: new Date().toISOString(),
          error_message: null,
        });
        results.push({ id: reminder.id, status: 'sent', record: updated });
      } catch (err) {
        const updated = await this.repo.updateReminder(reminder.id, {
          status: 'failed',
          error_message: err.message,
        });
        results.push({ id: reminder.id, status: 'failed', error: err.message, record: updated });
      }
    }

    return {
      checkedAt: now.toISOString(),
      processed: results.length,
      results,
    };
  }
}
