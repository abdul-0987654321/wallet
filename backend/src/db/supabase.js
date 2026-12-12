import { createClient } from '@supabase/supabase-js';

/**
 * Supabase PostgreSQL repository implementing CRUD operations for
 * loans, bills, income_sources, and custom_reminders.
 */
export class SupabaseRepository {
  constructor(supabaseUrl, supabaseKey) {
    this.client = createClient(supabaseUrl, supabaseKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    this.mode = 'supabase';
  }

  #unwrap(result, allowNotFound = false) {
    if (result.error) {
      if (allowNotFound && result.error.code === 'PGRST116') {
        return null;
      }
      const err = new Error(result.error.message || 'Supabase query failed');
      err.statusCode = 502;
      err.details = result.error;
      throw err;
    }
    return result.data;
  }

  // --- Loans ---
  async listLoans() {
    const res = await this.client.from('loans').select('*').order('due_date', { ascending: true });
    return this.#unwrap(res);
  }

  async getLoanById(id) {
    const res = await this.client.from('loans').select('*').eq('id', id).single();
    return this.#unwrap(res, true);
  }

  async createLoan(payload) {
    const res = await this.client.from('loans').insert(payload).select().single();
    return this.#unwrap(res);
  }

  async updateLoan(id, patch) {
    const res = await this.client.from('loans').update(patch).eq('id', id).select().single();
    return this.#unwrap(res, true);
  }

  async deleteLoan(id) {
    const res = await this.client.from('loans').delete().eq('id', id).select('id');
    const data = this.#unwrap(res);
    return Array.isArray(data) && data.length > 0;
  }

  // --- Bills ---
  async listBills() {
    const res = await this.client.from('bills').select('*').order('due_date', { ascending: true });
    return this.#unwrap(res);
  }

  async getBillById(id) {
    const res = await this.client.from('bills').select('*').eq('id', id).single();
    return this.#unwrap(res, true);
  }

  async createBill(payload) {
    const res = await this.client.from('bills').insert(payload).select().single();
    return this.#unwrap(res);
  }

  async updateBill(id, patch) {
    const res = await this.client.from('bills').update(patch).eq('id', id).select().single();
    return this.#unwrap(res, true);
  }

  async deleteBill(id) {
    const res = await this.client.from('bills').delete().eq('id', id).select('id');
    const data = this.#unwrap(res);
    return Array.isArray(data) && data.length > 0;
  }

  // --- Income Sources ---
  async listIncome() {
    const res = await this.client
      .from('income_sources')
      .select('*')
      .order('received_date', { ascending: false });
    return this.#unwrap(res);
  }

  async createIncome(payload) {
    const res = await this.client.from('income_sources').insert(payload).select().single();
    return this.#unwrap(res);
  }

  async updateIncome(id, patch) {
    const res = await this.client.from('income_sources').update(patch).eq('id', id).select().single();
    return this.#unwrap(res, true);
  }

  async deleteIncome(id) {
    const res = await this.client.from('income_sources').delete().eq('id', id).select('id');
    const data = this.#unwrap(res);
    return Array.isArray(data) && data.length > 0;
  }

  // --- Custom Reminders ---
  async listReminders() {
    const res = await this.client
      .from('custom_reminders')
      .select('*')
      .order('scheduled_at', { ascending: true });
    return this.#unwrap(res);
  }

  async getReminderById(id) {
    const res = await this.client.from('custom_reminders').select('*').eq('id', id).single();
    return this.#unwrap(res, true);
  }

  async listDueCustomReminders(nowIso) {
    const res = await this.client
      .from('custom_reminders')
      .select('*')
      .eq('status', 'pending')
      .lte('scheduled_at', nowIso)
      .order('scheduled_at', { ascending: true });
    return this.#unwrap(res);
  }

  async createReminder(payload) {
    const res = await this.client.from('custom_reminders').insert(payload).select().single();
    return this.#unwrap(res);
  }

  async updateReminder(id, patch) {
    const res = await this.client
      .from('custom_reminders')
      .update(patch)
      .eq('id', id)
      .select()
      .single();
    return this.#unwrap(res, true);
  }

  async deleteReminder(id) {
    const res = await this.client.from('custom_reminders').delete().eq('id', id).select('id');
    const data = this.#unwrap(res);
    return Array.isArray(data) && data.length > 0;
  }
}
