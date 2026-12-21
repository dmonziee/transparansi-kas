import { useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Download, FileSpreadsheet, Printer } from 'lucide-react';
import { exportReportToExcel, exportReportToPDF } from '../lib/exportReports.ts';
import {
  buildCategoryBreakdown,
  buildPeriodReport,
  formatIDR,
} from '../shared/ledger.ts';
import type {
  EventSettings,
  LedgerSummary,
  ReportGranularity,
  TransactionWithBalance,
} from '../shared/types.ts';

interface ReportsSectionProps {
  chronological: TransactionWithBalance[];
  newestFirst: TransactionWithBalance[];
  summary: LedgerSummary;
  settings: EventSettings | null;
  title?: string;
}

const PERIOD_TABS: { id: ReportGranularity; label: string }[] = [
  { id: 'daily', label: 'Harian' },
  { id: 'weekly', label: 'Mingguan' },
  { id: 'monthly', label: 'Bulanan' },
  { id: 'yearly', label: 'Tahunan' },
];

export function ReportsSection({
  chronological,
  newestFirst,
  summary,
  settings,
  title = 'Laporan Keuangan',
}: ReportsSectionProps) {
  const [granularity, setGranularity] = useState<ReportGranularity>('monthly');
  const [exportingExcel, setExportingExcel] = useState(false);

  const periodRows = useMemo(
    () => buildPeriodReport(chronological, granularity),
    [chronological, granularity]
  );

  const expenseCategories = useMemo(
    () => buildCategoryBreakdown(chronological, 'expense'),
    [chronological]
  );
  const incomeCategories = useMemo(
    () => buildCategoryBreakdown(chronological, 'income'),
    [chronological]
  );

  const handleDownloadPDF = () => {
    exportReportToPDF({
      settings,
      summary,
      granularity,
      periodRows,
      transactions: newestFirst,
    });
  };

  const handleDownloadExcel = async () => {
    setExportingExcel(true);
    try {
      await exportReportToExcel({
        settings,
        summary,
        granularity,
        periodRows,
        transactions: newestFirst,
      });
    } finally {
      setExportingExcel(false);
    }
  };

  return (
    <section id="laporan" className="rise rise-3 space-y-6">
      <div className="flex flex-col gap-4 pb-1 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <h2 className="text-2xl font-extrabold tracking-tight text-slate-900">{title}</h2>
          <p className="mt-1 text-sm text-slate-600">
            Ringkasan saldo bersumber langsung dari dokumen Firestore otoritatif (zona waktu Asia/Jakarta).
          </p>
        </div>

        <div className="no-print flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1">
            {PERIOD_TABS.map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setGranularity(tab.id)}
                className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  granularity === tab.id
                    ? 'bg-white text-[#14532D] shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={handleDownloadPDF}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#14532D] px-3.5 py-2 text-xs font-medium text-white hover:bg-[#166534] whitespace-nowrap shrink-0"
          >
            <Download className="h-3.5 w-3.5" />
            Unduh PDF
          </button>
          <button
            type="button"
            onClick={handleDownloadExcel}
            disabled={exportingExcel}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-800 hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            <FileSpreadsheet className="h-3.5 w-3.5 text-[#15803D]" />
            {exportingExcel ? 'Menyiapkan...' : 'Unduh Excel'}
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-800 hover:bg-slate-50 whitespace-nowrap shrink-0"
          >
            <Printer className="h-3.5 w-3.5" />
            Cetak
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="glass-card lift rounded-3xl p-5">
          <p className="text-xs font-bold uppercase tracking-wide text-slate-500">Total Pemasukan</p>
          <p className="mt-1.5 font-mono text-2xl font-bold text-[#15803D] tabular-nums">
            {formatIDR(summary.totalIncome, true)}
          </p>
          <p className="mt-1 text-xs text-slate-500">{summary.incomeCount} transaksi masuk</p>
        </div>
        <div className="glass-card lift rounded-3xl p-5">
          <p className="text-xs font-bold uppercase tracking-wide text-slate-500">Total Pengeluaran</p>
          <p className="mt-1.5 font-mono text-2xl font-bold text-[#B91C1C] tabular-nums">
            -{formatIDR(summary.totalExpense)}
          </p>
          <p className="mt-1 text-xs text-slate-500">{summary.expenseCount} transaksi keluar</p>
        </div>
        <div className="hero-surface lift rounded-3xl p-5 text-white shadow-lg shadow-emerald-900/20">
          <p className="relative z-10 text-xs font-bold uppercase tracking-wide text-emerald-100">Saldo Akhir</p>
          <p className="relative z-10 mt-1.5 font-mono text-2xl font-bold text-white tabular-nums">
            {formatIDR(summary.balance)}
          </p>
          <p className="relative z-10 mt-1 text-xs text-emerald-100/85">Dihitung via transaksi atomik Firestore</p>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="glass-card rounded-3xl p-5 lg:col-span-2">
          <h3 className="text-sm font-semibold text-slate-900">
            Perbandingan Pemasukan dan Pengeluaran
          </h3>
          <p className="mt-0.5 text-xs text-slate-500">
            Dikelompokkan secara {PERIOD_TABS.find((t) => t.id === granularity)?.label.toLowerCase()}
          </p>

          {periodRows.length === 0 ? (
            <div className="mt-4 flex h-64 items-center justify-center rounded-lg border border-dashed border-slate-200 bg-slate-50 px-4 text-center text-sm text-slate-500">
              Belum ada data transaksi aktif untuk ditampilkan dalam grafik.
            </div>
          ) : (
            <div className="mt-4 h-72 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={periodRows} margin={{ top: 10, right: 12, left: 8, bottom: 8 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                  <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#475569' }} />
                  <YAxis
                    tick={{ fontSize: 11, fill: '#475569' }}
                    tickFormatter={(v: number) =>
                      v >= 1_000_000
                        ? `${(v / 1_000_000).toFixed(1)}jt`
                        : v >= 1_000
                          ? `${Math.round(v / 1_000)}rb`
                          : String(v)
                    }
                  />
                  <Tooltip
                    formatter={(value) => formatIDR(Number(value ?? 0))}
                    contentStyle={{
                      borderRadius: '8px',
                      border: '1px solid #E2E8F0',
                      fontSize: '12px',
                    }}
                  />
                  <Legend wrapperStyle={{ fontSize: '12px' }} />
                  <Bar dataKey="income" name="Pemasukan" fill="#15803D" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="expense" name="Pengeluaran" fill="#B91C1C" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        <div className="glass-card rounded-3xl p-5 space-y-5">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">Komposisi per Kategori</h3>
            <p className="mt-0.5 text-xs text-slate-500">Distribusi sumber dana & penggunaan</p>
          </div>

          <div className="space-y-3">
            <p className="text-xs font-semibold text-[#15803D]">Sumber Pemasukan</p>
            {incomeCategories.length === 0 ? (
              <p className="text-xs text-slate-400">Belum ada pemasukan tercatat.</p>
            ) : (
              <div className="space-y-2.5">
                {incomeCategories.map((c) => {
                  const pct =
                    summary.totalIncome > 0
                      ? Math.round((c.amount / summary.totalIncome) * 100)
                      : 0;
                  return (
                    <div key={c.category} className="space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <span className="truncate text-slate-700">{c.category}</span>
                        <span className="font-mono font-medium text-slate-900 tabular-nums">
                          {formatIDR(c.amount)} ({pct}%)
                        </span>
                      </div>
                      <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
                        <div
                          className="h-full rounded-full bg-[#15803D]"
                          style={{ width: `${Math.max(pct, 2)}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <div className="border-t border-slate-100 pt-4 space-y-3">
            <p className="text-xs font-semibold text-[#B91C1C]">Pos Pengeluaran</p>
            {expenseCategories.length === 0 ? (
              <p className="text-xs text-slate-400">Belum ada pengeluaran tercatat.</p>
            ) : (
              <div className="space-y-2.5">
                {expenseCategories.map((c) => {
                  const pct =
                    summary.totalExpense > 0
                      ? Math.round((c.amount / summary.totalExpense) * 100)
                      : 0;
                  return (
                    <div key={c.category} className="space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <span className="truncate text-slate-700">{c.category}</span>
                        <span className="font-mono font-medium text-slate-900 tabular-nums">
                          {formatIDR(c.amount)} ({pct}%)
                        </span>
                      </div>
                      <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
                        <div
                          className="h-full rounded-full bg-[#B91C1C]"
                          style={{ width: `${Math.max(pct, 2)}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>

      <div className="overflow-hidden glass-card rounded-3xl">
        <div className="border-b border-slate-200 px-5 py-3.5">
          <h3 className="text-sm font-semibold text-slate-900">
            Tabel Rekapitulasi {PERIOD_TABS.find((t) => t.id === granularity)?.label}
          </h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                <th className="px-5 py-3">Periode</th>
                <th className="px-4 py-3 text-right">Pemasukan</th>
                <th className="px-4 py-3 text-right">Pengeluaran</th>
                <th className="px-4 py-3 text-right">Selisih Bersih</th>
                <th className="px-4 py-3 text-right">Saldo Akhir</th>
                <th className="px-5 py-3 text-right">Transaksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {periodRows.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-5 py-8 text-center text-sm text-slate-500">
                    Belum ada transaksi pada periode laporan ini.
                  </td>
                </tr>
              ) : (
                periodRows.map((row) => (
                  <tr key={row.periodKey} className="hover:bg-slate-50">
                    <td className="px-5 py-3 font-medium text-slate-900">{row.label}</td>
                    <td className="px-4 py-3 text-right font-mono text-[#15803D] tabular-nums">
                      {formatIDR(row.income, row.income > 0)}
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-[#B91C1C] tabular-nums">
                      {row.expense > 0 ? `-${formatIDR(row.expense)}` : formatIDR(0)}
                    </td>
                    <td
                      className={`px-4 py-3 text-right font-mono font-medium tabular-nums ${
                        row.net >= 0 ? 'text-[#15803D]' : 'text-[#B91C1C]'
                      }`}
                    >
                      {formatIDR(row.net, true)}
                    </td>
                    <td className="px-4 py-3 text-right font-mono font-semibold text-[#14532D] tabular-nums">
                      {formatIDR(row.closingBalance)}
                    </td>
                    <td className="px-5 py-3 text-right font-mono text-slate-600 tabular-nums">
                      {row.transactionCount}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );
}
