import type {
  LedgerSummary,
  PeriodReportRow,
  ReportGranularity,
  TransactionFilters,
  TransactionRecord,
  TransactionWithBalance,
} from './types.ts';

export const JAKARTA_TIMEZONE = 'Asia/Jakarta';

export const EMPTY_SUMMARY: LedgerSummary = {
  totalIncome: 0,
  totalExpense: 0,
  balance: 0,
  transactionCount: 0,
  incomeCount: 0,
  expenseCount: 0,
  updatedAt: null,
};

export function getJakartaToday(): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: JAKARTA_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
}

export function formatIDR(amount: number, showPlusSign = false): string {
  const safeInt = Math.trunc(Number.isFinite(amount) ? amount : 0);
  const abs = Math.abs(safeInt);
  const formatted = new Intl.NumberFormat('id-ID', {
    maximumFractionDigits: 0,
    minimumFractionDigits: 0,
  }).format(abs);
  if (safeInt < 0) return `-Rp${formatted}`;
  if (showPlusSign && safeInt > 0) return `+Rp${formatted}`;
  return `Rp${formatted}`;
}

export function formatSignedIDR(type: 'income' | 'expense', amount: number): string {
  const safeAbs = Math.abs(Math.trunc(Number.isFinite(amount) ? amount : 0));
  const formatted = new Intl.NumberFormat('id-ID', {
    maximumFractionDigits: 0,
    minimumFractionDigits: 0,
  }).format(safeAbs);
  return type === 'income' ? `+Rp${formatted}` : `-Rp${formatted}`;
}

export function parseStrictIDR(raw: string | number): number | null {
  if (typeof raw === 'number') {
    if (!Number.isSafeInteger(raw) || raw <= 0 || raw > 1_000_000_000_000) return null;
    return raw;
  }
  const cleaned = raw.replace(/[^\d]/g, '');
  if (!cleaned) return null;
  const parsed = Number.parseInt(cleaned, 10);
  if (!Number.isSafeInteger(parsed) || parsed <= 0 || parsed > 1_000_000_000_000) return null;
  return parsed;
}

export function formatDateID(dateStr: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return dateStr;
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d, 12, 0, 0));
  return new Intl.DateTimeFormat('id-ID', {
    timeZone: JAKARTA_TIMEZONE,
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(dt);
}

export function formatDateTimeWIB(iso: string | null): string {
  if (!iso) return '-';
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return iso;
  return (
    new Intl.DateTimeFormat('id-ID', {
      timeZone: JAKARTA_TIMEZONE,
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).format(dt) + ' WIB'
  );
}

export function generateTransactionNumber(dateStr: string): string {
  const dateCompact = dateStr.replace(/-/g, '');
  const randomSuffix = Math.random().toString(36).slice(2, 6).toUpperCase();
  const timeSuffix = Date.now().toString(36).slice(-2).toUpperCase();
  return `TRX-${dateCompact}-${randomSuffix}${timeSuffix}`;
}

/**
 * Menyusun urutan tampilan kronologis/terbaru menggunakan saldo setelah transaksi
 * yang sudah tersimpan dari Firestore (balanceAfterPublic / balanceAfterAdmin),
 * sehingga tidak mengandalkan perhitungan ulang browser sebagai sumber otoritatif.
 */
export function buildLedgerDisplayRows(
  transactions: TransactionRecord[],
  mode: 'public' | 'admin'
): {
  chronological: TransactionWithBalance[];
  newestFirst: TransactionWithBalance[];
} {
  const seen = new Set<string>();
  const filtered: TransactionRecord[] = [];
  for (const tx of transactions) {
    if (seen.has(tx.id)) continue;
    seen.add(tx.id);
    if (mode === 'public' && (tx.publicationStatus !== 'published' || tx.recordStatus !== 'active')) {
      continue;
    }
    filtered.push(tx);
  }

  const sortedAsc = [...filtered].sort((a, b) => {
    if (a.transactionDate !== b.transactionDate) {
      return a.transactionDate.localeCompare(b.transactionDate);
    }
    if (a.createdAt !== b.createdAt) {
      return a.createdAt.localeCompare(b.createdAt);
    }
    return a.id.localeCompare(b.id);
  });

  let fallbackRunning = 0;
  const chronological: TransactionWithBalance[] = sortedAsc.map((tx) => {
    const isCounted = tx.recordStatus === 'active' && tx.publicationStatus !== 'archived';
    const amt = Math.trunc(tx.amount);
    if (isCounted) {
      fallbackRunning += tx.transactionType === 'income' ? amt : -amt;
    }
    const stored = mode === 'public' ? tx.balanceAfterPublic : tx.balanceAfterAdmin;
    return {
      ...tx,
      runningBalance: typeof stored === 'number' && Number.isFinite(stored) ? stored : fallbackRunning,
    };
  });

  return {
    chronological,
    newestFirst: [...chronological].reverse(),
  };
}

export function filterTransactions(
  items: TransactionWithBalance[],
  filters: TransactionFilters
): TransactionWithBalance[] {
  const q = filters.search.trim().toLowerCase();
  return items.filter((tx) => {
    if (filters.type !== 'all' && tx.transactionType !== filters.type) return false;
    if (filters.category !== 'all' && tx.category !== filters.category) return false;
    if (filters.dateFrom && tx.transactionDate < filters.dateFrom) return false;
    if (filters.dateTo && tx.transactionDate > filters.dateTo) return false;

    const [y, m] = tx.transactionDate.split('-');
    if (filters.month !== 'all' && m !== filters.month) return false;
    if (filters.year !== 'all' && y !== filters.year) return false;

    if (q) {
      const hay = [
        tx.description,
        tx.transactionNumber,
        tx.category,
        tx.sourceOrRecipient ?? '',
        tx.paymentMethod,
      ]
        .join(' ')
        .toLowerCase();
      if (!hay.includes(q)) return false;
    }

    return true;
  });
}

function getISOWeekStart(dateStr: string): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  const day = dt.getUTCDay();
  const diff = day === 0 ? -6 : 1 - day;
  dt.setUTCDate(dt.getUTCDate() + diff);
  const yy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(dt.getUTCDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}

const MONTH_NAMES_ID = [
  'Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun',
  'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des',
];

export function buildPeriodReport(
  chronological: TransactionWithBalance[],
  granularity: ReportGranularity
): PeriodReportRow[] {
  const map = new Map<
    string,
    { label: string; income: number; expense: number; count: number; closingBalance: number }
  >();

  for (const tx of chronological) {
    if (tx.recordStatus !== 'active' || tx.publicationStatus === 'archived') continue;

    let key = tx.transactionDate;
    let label = formatDateID(tx.transactionDate);

    if (granularity === 'weekly') {
      const weekStart = getISOWeekStart(tx.transactionDate);
      key = `W-${weekStart}`;
      label = `Mgg ${formatDateID(weekStart)}`;
    } else if (granularity === 'monthly') {
      const [y, m] = tx.transactionDate.split('-');
      key = `${y}-${m}`;
      label = `${MONTH_NAMES_ID[Number(m) - 1] ?? m} ${y}`;
    } else if (granularity === 'yearly') {
      const y = tx.transactionDate.slice(0, 4);
      key = y;
      label = `Tahun ${y}`;
    }

    const existing = map.get(key) ?? {
      label,
      income: 0,
      expense: 0,
      count: 0,
      closingBalance: tx.runningBalance,
    };

    if (tx.transactionType === 'income') {
      existing.income += Math.trunc(tx.amount);
    } else {
      existing.expense += Math.trunc(tx.amount);
    }
    existing.count += 1;
    existing.closingBalance = tx.runningBalance;
    map.set(key, existing);
  }

  return Array.from(map.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([periodKey, val]) => ({
      periodKey,
      label: val.label,
      income: val.income,
      expense: val.expense,
      net: val.income - val.expense,
      closingBalance: val.closingBalance,
      transactionCount: val.count,
    }));
}

export function buildCategoryBreakdown(
  items: TransactionWithBalance[],
  type: 'income' | 'expense'
): { category: string; amount: number; count: number }[] {
  const map = new Map<string, { amount: number; count: number }>();
  for (const tx of items) {
    if (tx.recordStatus !== 'active' || tx.publicationStatus === 'archived') continue;
    if (tx.transactionType !== type) continue;
    const prev = map.get(tx.category) ?? { amount: 0, count: 0 };
    prev.amount += Math.trunc(tx.amount);
    prev.count += 1;
    map.set(tx.category, prev);
  }
  return Array.from(map.entries())
    .map(([category, v]) => ({ category, amount: v.amount, count: v.count }))
    .sort((a, b) => b.amount - a.amount);
}

/**
 * Menghitung delta ringkasan saldo untuk digunakan di dalam transaksi atomik Firestore.
 */
export function applySummaryDelta(
  current: LedgerSummary,
  type: 'income' | 'expense',
  amount: number,
  direction: 1 | -1
): Omit<LedgerSummary, 'updatedAt'> {
  const amt = Math.trunc(amount);
  const totalIncome = Math.max(
    0,
    current.totalIncome + (type === 'income' ? direction * amt : 0)
  );
  const totalExpense = Math.max(
    0,
    current.totalExpense + (type === 'expense' ? direction * amt : 0)
  );
  const incomeCount = Math.max(
    0,
    current.incomeCount + (type === 'income' ? direction : 0)
  );
  const expenseCount = Math.max(
    0,
    current.expenseCount + (type === 'expense' ? direction : 0)
  );
  return {
    totalIncome,
    totalExpense,
    balance: totalIncome - totalExpense,
    transactionCount: incomeCount + expenseCount,
    incomeCount,
    expenseCount,
  };
}
