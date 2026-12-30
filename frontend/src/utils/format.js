export const CURRENCY = 'RWF';

export function money(n, withCurrency = true) {
  const value = Number(n) || 0;
  const formatted = value.toLocaleString('en-US', { maximumFractionDigits: 0 });
  return withCurrency ? `${formatted} RWF` : formatted;
}

export function formatDate(d, withTime = false) {
  if (!d) return '—';
  const date = new Date(d);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    ...(withTime ? { hour: '2-digit', minute: '2-digit' } : {}),
  });
}

export function formatDateTime(d) {
  return formatDate(d, true);
}

export function initials(name = '') {
  return name
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase())
    .join('');
}

export function statusColor(status) {
  switch (status) {
    case 'PAID':
    case 'ACTIVE':
    case 'RECEIVED':
    case 'PRESENT':
      return 'bg-green-100 text-green-700 dark:bg-green-950/70 dark:text-green-400';
    case 'PARTIALLY_PAID':
    case 'INACTIVE':
    case 'PARTIAL':
    case 'LATE':
    case 'REMINDER':
      return 'bg-amber-100 text-amber-700 dark:bg-amber-950/70 dark:text-amber-400';
    case 'UNPAID':
    case 'VOID':
    case 'REVERSED':
    case 'DISABLED':
    case 'ABSENT':
      return 'bg-red-100 text-red-700 dark:bg-red-950/70 dark:text-red-400';
    case 'OVERPAID':
    case 'GRADUATED':
      return 'bg-blue-100 text-blue-700 dark:bg-blue-950/70 dark:text-blue-400';
    case 'TRANSFERRED':
      return 'bg-gray-200 text-gray-700 dark:bg-gray-800 dark:text-gray-300';
    default:
      return 'bg-gray-100 text-gray-700 dark:bg-gray-800 dark:text-gray-300';
  }
}

// Statuses rendered in red (UNPAID, VOID, REVERSED, DISABLED, ABSENT …) so views can flag them loudly.
export const RED_STATUSES = ['UNPAID', 'VOID', 'REVERSED', 'DISABLED', 'ABSENT'];

export function isRedStatus(status) {
  return RED_STATUSES.includes(status);
}

export function paymentMethodLabel(m) {
  return {
    CASH: 'Cash',
    BANK_OF_KIGALI: 'Bank of Kigali',
    EQUITY_BANK: 'Equity Bank',
    URUBUTO_PAY: 'Urubuto Pay',
    MOBILE_MONEY: 'Mobile Money',
    MOMO_PASTER: 'MoMo Paster',
    MOMO_M_PASTER: 'MoMo M.PASTER',
    BANK: 'Bank (Other)',
    OTHER: 'Other',
  }[m] || m;
}

export const PAYMENT_METHOD_OPTIONS = ['CASH', 'BANK_OF_KIGALI', 'EQUITY_BANK', 'URUBUTO_PAY', 'MOMO_PASTER', 'MOMO_M_PASTER', 'OTHER'];

export function normalizePaymentMethod(value) {
  return String(value || '').trim().toUpperCase().replace(/[.\s-]+/g, '_');
}

export function feeTypeLabel(t) {
  return { SCHOOL_FEES: 'School Fees', MATERIALS: 'Materials', UNIFORM: 'Uniform', MEALS: 'School Meals', TRIP: 'Trip', TRANSPORT: 'Transport', OTHER: 'Other' }[t] || t;
}

export function roleLabel(r) {
  return {
    SUPER_ADMIN: 'Super Admin',
    ACCOUNTANT: 'Accountant',
    BIG_BOSS: 'Big Boss',
  }[r] || r;
}
