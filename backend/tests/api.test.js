import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { loadConfig } from '../src/config.js';
import { LocalStoreRepository } from '../src/db/localStore.js';
import { AlertScheduler } from '../src/services/scheduler.js';
import { KeepAliveService } from '../src/services/keepAlive.js';
import { normalizePhoneToJid } from '../src/services/whatsapp.js';
import { createApp } from '../src/app.js';

async function createTestContext() {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'khata-test-'));
  const config = loadConfig({
    supabaseUrl: '',
    supabaseKey: '',
    localDataFile: path.join(tmpDir, 'db.json'),
    whatsappEnabled: false,
    whatsappTargetNumber: '923001234567',
    alertDaysBefore: 2,
    keepAliveCron: '*/5 * * * *',
    timezone: 'Asia/Karachi',
  });

  const repo = new LocalStoreRepository(config.localDataFile);
  const sentMessages = [];

  const mockWhatsapp = {
    targetNumber: config.whatsappTargetNumber,
    getStatus: () => ({
      enabled: true,
      state: 'connected',
      qrDataUrl: null,
      connectedUser: { id: '923001234567@s.whatsapp.net', phone: '923001234567', name: 'Test User' },
      targetNumberConfigured: Boolean(mockWhatsapp.targetNumber),
      targetNumber: mockWhatsapp.targetNumber,
      targetNumberMasked: '9230••••567',
      lastError: null,
    }),
    setTargetNumber: async (phone) => {
      const jid = normalizePhoneToJid(phone);
      if (!jid) throw new Error('Invalid phone');
      mockWhatsapp.targetNumber = jid.split('@')[0];
      return mockWhatsapp.getStatus();
    },
    sendMessage: async (phone, text) => {
      const msg = { phone: phone || mockWhatsapp.targetNumber, text, sentAt: new Date().toISOString() };
      sentMessages.push(msg);
      return { jid: normalizePhoneToJid(msg.phone), messageId: `msg-${sentMessages.length}`, sentAt: msg.sentAt };
    },
    reconnect: async () => mockWhatsapp.getStatus(),
    shutdown: async () => {},
  };

  const scheduler = new AlertScheduler(repo, mockWhatsapp, config);
  const keepAlive = new KeepAliveService(config);
  const app = createApp({ repo, whatsapp: mockWhatsapp, scheduler, keepAlive, config });

  const server = await new Promise((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });

  const addr = server.address();
  keepAlive.setPort(addr.port);
  const baseUrl = `http://127.0.0.1:${addr.port}`;

  return {
    baseUrl,
    repo,
    scheduler,
    keepAlive,
    sentMessages,
    cleanup: async () => {
      keepAlive.stop();
      await new Promise((resolve) => server.close(resolve));
      await fs.rm(tmpDir, { recursive: true, force: true });
    },
  };
}

async function api(baseUrl, route, options = {}) {
  const res = await fetch(`${baseUrl}${route}`, {
    headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
    ...options,
  });
  const text = await res.text();
  return { status: res.status, data: text ? JSON.parse(text) : null };
}

test('normalizePhoneToJid handles Pakistani local and international formats', () => {
  assert.equal(normalizePhoneToJid('03001234567'), '923001234567@s.whatsapp.net');
  assert.equal(normalizePhoneToJid('3001234567'), '923001234567@s.whatsapp.net');
  assert.equal(normalizePhoneToJid('+92 321 9876543'), '923219876543@s.whatsapp.net');
  assert.equal(normalizePhoneToJid('923001112233@s.whatsapp.net'), '923001112233@s.whatsapp.net');
  assert.equal(normalizePhoneToJid(''), null);
});

test('CRUD, summary aggregation, toggle status, and scheduler sweeps work end-to-end', async () => {
  const ctx = await createTestContext();
  try {
    const today = new Date();
    const yesterday = new Date(today.getTime() - 86400000).toISOString().slice(0, 10);
    const tomorrow = new Date(today.getTime() + 86400000).toISOString().slice(0, 10);
    const nextWeek = new Date(today.getTime() + 7 * 86400000).toISOString().slice(0, 10);

    // 1. Add Income
    const incRes = await api(ctx.baseUrl, '/api/income', {
      method: 'POST',
      body: JSON.stringify({
        source_type: 'Client',
        source_name: 'Fintech Retainer',
        amount: 150000,
        received_date: yesterday,
      }),
    });
    assert.equal(incRes.status, 201);

    // 2. Add Overdue Payable Loan & Future Loan
    const loan1Res = await api(ctx.baseUrl, '/api/loans', {
      method: 'POST',
      body: JSON.stringify({
        person_name: 'Hamza Tariq',
        amount: 25000,
        reason: 'Laptop Repair',
        loan_type: 'payable',
        due_date: yesterday,
      }),
    });
    assert.equal(loan1Res.status, 201);

    const loan2Res = await api(ctx.baseUrl, '/api/loans', {
      method: 'POST',
      body: JSON.stringify({
        person_name: 'Zainab Ali',
        amount: 10000,
        reason: 'Travel split',
        loan_type: 'payable',
        due_date: nextWeek,
      }),
    });
    assert.equal(loan2Res.status, 201);

    // 3. Add Due-Soon Bill
    const billRes = await api(ctx.baseUrl, '/api/bills', {
      method: 'POST',
      body: JSON.stringify({
        title: 'K-Electric',
        category: 'Electricity',
        amount: 18500,
        due_date: tomorrow,
        recurrence: 'monthly',
      }),
    });
    assert.equal(billRes.status, 201);

    // 4. Verify Summary KPIs before clearing
    let summaryRes = await api(ctx.baseUrl, '/api/summary');
    assert.equal(summaryRes.status, 200);
    assert.equal(summaryRes.data.totalIncomeReceived, 150000);
    assert.equal(summaryRes.data.totalPendingPayables, 53500);
    assert.equal(summaryRes.data.totalCleared, 0);
    assert.equal(summaryRes.data.overdueCount, 1);
    assert.equal(summaryRes.data.upcomingDueCount, 2); // loan1 (overdue) + bill (tomorrow)

    // 5. Run automated due-alert sweep -> should alert loan1 + bill, then deduplicate same-day
    const sweep1 = await ctx.scheduler.runDueAlertSweep({ now: today });
    assert.equal(sweep1.alertsSent, 2);
    assert.equal(ctx.sentMessages.length, 1);
    assert.match(ctx.sentMessages[0].text, /Hamza Tariq/);
    assert.match(ctx.sentMessages[0].text, /K-Electric/);

    const sweep2 = await ctx.scheduler.runDueAlertSweep({ now: today });
    assert.equal(sweep2.alertsSent, 0);

    // 6. Toggle loan1 to cleared -> updates Total Cleared & Pending Payables
    const toggleLoan = await api(ctx.baseUrl, `/api/loans/${loan1Res.data.item.id}/toggle`, {
      method: 'POST',
    });
    assert.equal(toggleLoan.status, 200);
    assert.equal(toggleLoan.data.item.status, 'cleared');

    summaryRes = await api(ctx.baseUrl, '/api/summary');
    assert.equal(summaryRes.data.totalPendingPayables, 28500);
    assert.equal(summaryRes.data.totalCleared, 25000);

    // 7. Create a Custom Reminder due in the past and run custom reminder sweep
    const pastIso = new Date(Date.now() - 60000).toISOString();
    const remRes = await api(ctx.baseUrl, '/api/reminders', {
      method: 'POST',
      body: JSON.stringify({
        title: 'Follow up with client',
        message: 'Send invoice #1042 to Usman',
        scheduled_at: pastIso,
      }),
    });
    assert.equal(remRes.status, 201);

    const customSweep = await ctx.scheduler.runCustomReminderSweep();
    assert.equal(customSweep.processed, 1);
    assert.equal(customSweep.results[0].status, 'sent');
    assert.match(ctx.sentMessages[1].text, /Send invoice #1042/);
  } finally {
    await ctx.cleanup();
  }
});

test('keep-alive 5-minute ping endpoints and trigger update ping metrics', async () => {
  const ctx = await createTestContext();
  try {
    const pingRes = await api(ctx.baseUrl, '/api/ping');
    assert.equal(pingRes.status, 200);
    assert.equal(pingRes.data.pong, true);

    const triggerRes = await api(ctx.baseUrl, '/api/ping/trigger', { method: 'POST' });
    assert.equal(triggerRes.status, 200);
    assert.equal(triggerRes.data.ok, true);
    assert.equal(triggerRes.data.ping.totalPings, 1);
    assert.equal(triggerRes.data.ping.lastStatus, 'ok');
    assert.equal(triggerRes.data.ping.cronExpression, '*/5 * * * *');

    const healthRes = await api(ctx.baseUrl, '/api/health');
    assert.equal(healthRes.status, 200);
    assert.equal(healthRes.data.ping.totalPings, 1);

    const targetRes = await api(ctx.baseUrl, '/api/whatsapp/target', {
      method: 'POST',
      body: JSON.stringify({ phone: '03219876543' }),
    });
    assert.equal(targetRes.status, 200);
    assert.equal(targetRes.data.whatsapp.targetNumber, '923219876543');
  } finally {
    await ctx.cleanup();
  }
});
