import fs from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';

const EMPTY_DB = {
  loans: [],
  bills: [],
  income_sources: [],
  custom_reminders: [],
};

/**
 * Local JSON-backed store used automatically when Supabase credentials are not yet configured,
 * or during isolated unit/integration tests.
 */
export class LocalStoreRepository {
  constructor(filePath) {
    this.filePath = filePath;
    this.mode = 'local';
    this.writeQueue = Promise.resolve();
  }

  async #read() {
    try {
      const raw = await fs.readFile(this.filePath, 'utf8');
      const parsed = JSON.parse(raw);
      return {
        loans: Array.isArray(parsed.loans) ? parsed.loans : [],
        bills: Array.isArray(parsed.bills) ? parsed.bills : [],
        income_sources: Array.isArray(parsed.income_sources) ? parsed.income_sources : [],
        custom_reminders: Array.isArray(parsed.custom_reminders) ? parsed.custom_reminders : [],
      };
    } catch (err) {
      if (err.code === 'ENOENT') {
        return structuredClone(EMPTY_DB);
      }
      throw err;
    }
  }

  async #write(data) {
    await fs.mkdir(path.dirname(this.filePath), { recursive: true });
    await fs.writeFile(this.filePath, JSON.stringify(data, null, 2), 'utf8');
  }

  async #mutate(fn) {
    const task = this.writeQueue.then(async () => {
      const db = await this.#read();
      const result = await fn(db);
      await this.#write(db);
      return result;
    });
    this.writeQueue = task.catch(() => {});
    return task;
  }

  // --- Loans ---
  async listLoans() {
    const db = await this.#read();
    return [...db.loans].sort((a, b) => a.due_date.localeCompare(b.due_date));
  }

  async getLoanById(id) {
    const db = await this.#read();
    return db.loans.find((item) => item.id === id) || null;
  }

  async createLoan(payload) {
    return this.#mutate((db) => {
      const now = new Date().toISOString();
      const record = {
        id: randomUUID(),
        ...payload,
        cleared_at: payload.status === 'cleared' ? now : null,
        last_alerted_at: null,
        created_at: now,
        updated_at: now,
      };
      db.loans.push(record);
      return record;
    });
  }

  async updateLoan(id, patch) {
    return this.#mutate((db) => {
      const idx = db.loans.findIndex((item) => item.id === id);
      if (idx === -1) return null;
      const now = new Date().toISOString();
      db.loans[idx] = { ...db.loans[idx], ...patch, updated_at: now };
      return db.loans[idx];
    });
  }

  async deleteLoan(id) {
    return this.#mutate((db) => {
      const idx = db.loans.findIndex((item) => item.id === id);
      if (idx === -1) return false;
      db.loans.splice(idx, 1);
      return true;
    });
  }

  // --- Bills ---
  async listBills() {
    const db = await this.#read();
    return [...db.bills].sort((a, b) => a.due_date.localeCompare(b.due_date));
  }

  async getBillById(id) {
    const db = await this.#read();
    return db.bills.find((item) => item.id === id) || null;
  }

  async createBill(payload) {
    return this.#mutate((db) => {
      const now = new Date().toISOString();
      const record = {
        id: randomUUID(),
        ...payload,
        paid_at: payload.status === 'paid' ? now : null,
        last_alerted_at: null,
        created_at: now,
        updated_at: now,
      };
      db.bills.push(record);
      return record;
    });
  }

  async updateBill(id, patch) {
    return this.#mutate((db) => {
      const idx = db.bills.findIndex((item) => item.id === id);
      if (idx === -1) return null;
      const now = new Date().toISOString();
      db.bills[idx] = { ...db.bills[idx], ...patch, updated_at: now };
      return db.bills[idx];
    });
  }

  async deleteBill(id) {
    return this.#mutate((db) => {
      const idx = db.bills.findIndex((item) => item.id === id);
      if (idx === -1) return false;
      db.bills.splice(idx, 1);
      return true;
    });
  }

  // --- Income Sources ---
  async listIncome() {
    const db = await this.#read();
    return [...db.income_sources].sort((a, b) => b.received_date.localeCompare(a.received_date));
  }

  async createIncome(payload) {
    return this.#mutate((db) => {
      const now = new Date().toISOString();
      const record = {
        id: randomUUID(),
        ...payload,
        created_at: now,
        updated_at: now,
      };
      db.income_sources.push(record);
      return record;
    });
  }

  async updateIncome(id, patch) {
    return this.#mutate((db) => {
      const idx = db.income_sources.findIndex((item) => item.id === id);
      if (idx === -1) return null;
      const now = new Date().toISOString();
      db.income_sources[idx] = { ...db.income_sources[idx], ...patch, updated_at: now };
      return db.income_sources[idx];
    });
  }

  async deleteIncome(id) {
    return this.#mutate((db) => {
      const idx = db.income_sources.findIndex((item) => item.id === id);
      if (idx === -1) return false;
      db.income_sources.splice(idx, 1);
      return true;
    });
  }

  // --- Custom Reminders ---
  async listReminders() {
    const db = await this.#read();
    return [...db.custom_reminders].sort((a, b) => a.scheduled_at.localeCompare(b.scheduled_at));
  }

  async getReminderById(id) {
    const db = await this.#read();
    return db.custom_reminders.find((item) => item.id === id) || null;
  }

  async listDueCustomReminders(nowIso) {
    const db = await this.#read();
    const nowMs = Date.parse(nowIso);
    return db.custom_reminders
      .filter((r) => r.status === 'pending' && Date.parse(r.scheduled_at) <= nowMs)
      .sort((a, b) => a.scheduled_at.localeCompare(b.scheduled_at));
  }

  async createReminder(payload) {
    return this.#mutate((db) => {
      const now = new Date().toISOString();
      const record = {
        id: randomUUID(),
        ...payload,
        status: payload.status || 'pending',
        sent_at: null,
        error_message: null,
        created_at: now,
        updated_at: now,
      };
      db.custom_reminders.push(record);
      return record;
    });
  }

  async updateReminder(id, patch) {
    return this.#mutate((db) => {
      const idx = db.custom_reminders.findIndex((item) => item.id === id);
      if (idx === -1) return null;
      const now = new Date().toISOString();
      db.custom_reminders[idx] = { ...db.custom_reminders[idx], ...patch, updated_at: now };
      return db.custom_reminders[idx];
    });
  }

  async deleteReminder(id) {
    return this.#mutate((db) => {
      const idx = db.custom_reminders.findIndex((item) => item.id === id);
      if (idx === -1) return false;
      db.custom_reminders.splice(idx, 1);
      return true;
    });
  }
}
