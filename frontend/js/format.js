export function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function formatPkr(amount) {
  const num = Number(amount || 0);
  return `Rs. ${num.toLocaleString('en-PK', { maximumFractionDigits: 2 })}`;
}

export function todayDateInput() {
  const d = new Date();
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

export function addDaysDateInput(days) {
  const d = new Date();
  d.setDate(d.getDate() + days);
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

export function toLocalDateTimeInput(date) {
  const d = new Date(date);
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  const hh = String(d.getHours()).padStart(2, '0');
  const min = String(d.getMinutes()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}T${hh}:${min}`;
}

export function formatDate(dateStr) {
  if (!dateStr) return '—';
  const [y, m, d] = String(dateStr).slice(0, 10).split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  return dt.toLocaleDateString('en-PK', { day: 'numeric', month: 'short', year: 'numeric' });
}

export function formatDateTime(isoStr) {
  if (!isoStr) return '—';
  const dt = new Date(isoStr);
  if (Number.isNaN(dt.getTime())) return '—';
  return dt.toLocaleString('en-PK', {
    day: 'numeric',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
  });
}

export function daysLeftFromToday(dateStr) {
  if (!dateStr) return 0;
  const now = new Date();
  const todayUtc = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  const [y, m, d] = String(dateStr).slice(0, 10).split('-').map(Number);
  const dueUtc = Date.UTC(y, m - 1, d);
  return Math.round((dueUtc - todayUtc) / 86400000);
}

export function dueBadgeInfo(dateStr, isDone, doneLabel = 'CLEARED') {
  if (isDone) {
    return { label: doneLabel, badgeClass: 'badge--ok', isOverdue: false };
  }
  const days = daysLeftFromToday(dateStr);
  if (days < 0) {
    return {
      label: `OVERDUE · ${Math.abs(days)}d`,
      badgeClass: 'badge--overdue',
      isOverdue: true,
    };
  }
  if (days === 0) {
    return { label: 'DUE TODAY', badgeClass: 'badge--today', isOverdue: false };
  }
  if (days <= 3) {
    return { label: `DUE IN ${days}d`, badgeClass: 'badge--soon', isOverdue: false };
  }
  return { label: `Due ${formatDate(dateStr)}`, badgeClass: 'badge--neutral', isOverdue: false };
}
