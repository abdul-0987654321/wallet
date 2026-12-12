async function request(url, options = {}) {
  const res = await fetch(url, {
    headers: {
      'Content-Type': 'application/json',
      ...(options.headers || {}),
    },
    ...options,
  });

  if (res.status === 204) return null;
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || `Request failed (${res.status})`);
  }
  return data;
}

export const api = {
  getHealth: () => request('/api/health'),
  getSummary: () => request('/api/summary'),

  // Loans
  listLoans: () => request('/api/loans'),
  createLoan: (payload) => request('/api/loans', { method: 'POST', body: JSON.stringify(payload) }),
  updateLoan: (id, payload) => request(`/api/loans/${id}`, { method: 'PATCH', body: JSON.stringify(payload) }),
  toggleLoan: (id) => request(`/api/loans/${id}/toggle`, { method: 'POST' }),
  remindLoan: (id, sendToPerson = false) =>
    request(`/api/loans/${id}/remind`, { method: 'POST', body: JSON.stringify({ sendToPerson }) }),
  deleteLoan: (id) => request(`/api/loans/${id}`, { method: 'DELETE' }),

  // Bills
  listBills: () => request('/api/bills'),
  createBill: (payload) => request('/api/bills', { method: 'POST', body: JSON.stringify(payload) }),
  updateBill: (id, payload) => request(`/api/bills/${id}`, { method: 'PATCH', body: JSON.stringify(payload) }),
  toggleBill: (id) => request(`/api/bills/${id}/toggle`, { method: 'POST' }),
  remindBill: (id) => request(`/api/bills/${id}/remind`, { method: 'POST' }),
  deleteBill: (id) => request(`/api/bills/${id}`, { method: 'DELETE' }),

  // Income
  listIncome: () => request('/api/income'),
  createIncome: (payload) => request('/api/income', { method: 'POST', body: JSON.stringify(payload) }),
  updateIncome: (id, payload) => request(`/api/income/${id}`, { method: 'PATCH', body: JSON.stringify(payload) }),
  deleteIncome: (id) => request(`/api/income/${id}`, { method: 'DELETE' }),

  // Custom Reminders
  listReminders: () => request('/api/reminders'),
  createReminder: (payload) => request('/api/reminders', { method: 'POST', body: JSON.stringify(payload) }),
  sendReminderNow: (id) => request(`/api/reminders/${id}/send-now`, { method: 'POST' }),
  deleteReminder: (id) => request(`/api/reminders/${id}`, { method: 'DELETE' }),

  // WhatsApp / Baileys
  getWhatsappStatus: () => request('/api/whatsapp/status'),
  reconnectWhatsapp: (resetAuth = false) =>
    request('/api/whatsapp/reconnect', { method: 'POST', body: JSON.stringify({ resetAuth }) }),
  setWhatsappTarget: (phone) =>
    request('/api/whatsapp/target', { method: 'POST', body: JSON.stringify({ phone }) }),
  sendTestWhatsapp: (message, phone) =>
    request('/api/whatsapp/test', { method: 'POST', body: JSON.stringify({ message, phone }) }),
  runDueCheckNow: (force = false) =>
    request('/api/whatsapp/run-due-check', { method: 'POST', body: JSON.stringify({ force }) }),

  // Keep-Alive Ping
  triggerPingNow: () => request('/api/ping/trigger', { method: 'POST' }),
};
