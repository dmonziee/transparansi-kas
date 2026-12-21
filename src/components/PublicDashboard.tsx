import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Calendar,
  Eye,
  FileText,
  FilterX,
  Flame,
  Landmark,
  ReceiptText,
  Search,
  TrendingDown,
  TrendingUp,
  Users,
  Wallet,
} from 'lucide-react';
import {
  buildLedgerDisplayRows,
  filterTransactions,
  formatDateID,
  formatDateTimeWIB,
  formatIDR,
  formatSignedIDR,
} from '../shared/ledger.ts';
import {
  EXPENSE_CATEGORIES,
  INCOME_CATEGORIES,
  type EventSettings,
  type FirebaseConnectionStatus,
  type LedgerSummary,
  type TransactionFilters,
  type TransactionRecord,
  type TransactionWithBalance,
} from '../shared/types.ts';
import { EvidenceViewerModal } from './EvidenceViewerModal.tsx';
import { ReportsSection } from './ReportsSection.tsx';

interface PublicDashboardProps {
  fbStatus: FirebaseConnectionStatus;
  summary: LedgerSummary;
  transactions: TransactionRecord[];
  settings: EventSettings | null;
  loading: boolean;
  error: string | null;
  onOpenSetup: () => void;
}

const DEFAULT_FILTERS: TransactionFilters = {
  search: '',
  type: 'all',
  category: 'all',
  dateFrom: '',
  dateTo: '',
  month: 'all',
  year: 'all',
};

const MONTHS = [
  { value: '01', label: 'Januari' },
  { value: '02', label: 'Februari' },
  { value: '03', label: 'Maret' },
  { value: '04', label: 'April' },
  { value: '05', label: 'Mei' },
  { value: '06', label: 'Juni' },
  { value: '07', label: 'Juli' },
  { value: '08', label: 'Agustus' },
  { value: '09', label: 'September' },
  { value: '10', label: 'Oktober' },
  { value: '11', label: 'November' },
  { value: '12', label: 'Desember' },
];

export function PublicDashboard({
  fbStatus,
  summary,
  transactions,
  settings,
  loading,
  error,
  onOpenSetup,
}: PublicDashboardProps) {
  const [filters, setFilters] = useState<TransactionFilters>(DEFAULT_FILTERS);
  const [selectedEvidence, setSelectedEvidence] = useState<TransactionWithBalance | null>(null);

  const display = useMemo(
    () => buildLedgerDisplayRows(transactions, 'public'),
    [transactions]
  );

  const availableYears = useMemo(() => {
    const yrs = new Set<string>();
    for (const tx of display.newestFirst) {
      yrs.add(tx.transactionDate.slice(0, 4));
    }
    return Array.from(yrs).sort((a, b) => b.localeCompare(a));
  }, [display.newestFirst]);

  const filtered = useMemo(
    () => filterTransactions(display.newestFirst, filters),
    [display.newestFirst, filters]
  );

  const hasActiveFilter =
    filters.search !== '' ||
    filters.type !== 'all' ||
    filters.category !== 'all' ||
    filters.dateFrom !== '' ||
    filters.dateTo !== '' ||
    filters.month !== 'all' ||
    filters.year !== 'all';

  const target = settings?.fundraisingTarget ?? null;
  const targetProgress =
    target && target > 0 ? Math.min(100, Math.round((summary.totalIncome / target) * 100)) : 0;

  return (
    <div className="mx-auto w-full max-w-6xl space-y-10 px-4 py-8 sm:px-6 lg:px-8 print-container">
      {/* Banner Jujur Jika Firebase Belum Terkonfigurasi / Belum Terhubung */}
      {!fbStatus.connected && (
        <div className="no-print flex flex-col gap-4 rounded-xl border border-amber-300 bg-amber-50 p-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3">
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-800" />
            <div>
              <h2 className="text-sm font-semibold text-amber-950">
                {fbStatus.configured
                  ? 'Gagal Menghubungi Cloud Firestore'
                  : 'Konfigurasi Firebase Belum Tersedia'}
              </h2>
              <p className="mt-1 text-xs leading-relaxed text-amber-900">
                {fbStatus.message} Aplikasi tidak menampilkan data demo seolah-olah transaksi sungguhan dan tidak menyimpan data secara lokal.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onOpenSetup}
            className="inline-flex shrink-0 items-center gap-1.5 self-start rounded-lg bg-[#14532D] px-4 py-2 text-xs font-medium text-white hover:bg-[#166534] sm:self-auto whitespace-nowrap"
          >
            <Flame className="h-3.5 w-3.5" />
            Petunjuk Konfigurasi
          </button>
        </div>
      )}

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          {error}
        </div>
      )}

      {/* Bagian 1-3: Saldo Kas Saat Ini, Total Pemasukan, Total Pengeluaran */}
      <section id="ringkasan" className="rise space-y-6">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
          <div className="max-w-2xl">
            <p className="inline-flex items-center gap-2 rounded-full bg-emerald-700/10 px-3 py-1 text-xs font-bold uppercase tracking-wide text-[#14532D] ring-1 ring-emerald-700/20">
              <span className="live-dot h-2 w-2 rounded-full bg-emerald-500" />
              Laporan Keuangan Terbuka · {settings?.committeeName || 'Panitia Kegiatan Masyarakat'}
            </p>
            <h1 className="text-gradient mt-3 text-3xl font-extrabold tracking-tight sm:text-4xl [text-wrap:balance]">
              {settings?.eventName || 'TRANSPARANSI KAS'}
            </h1>
            {settings?.eventDescription && (
              <p className="mt-2 text-sm leading-relaxed text-slate-600">
                {settings.eventDescription}
              </p>
            )}
          </div>
          <p className="text-xs text-slate-500 shrink-0">
            {summary.updatedAt
              ? `Diperbarui: ${formatDateTimeWIB(summary.updatedAt)}`
              : 'Akses Publik (Baca Saja) · WIB'}
          </p>
        </div>

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          <div className="hero-surface flex flex-col justify-between rounded-3xl p-6 text-white shadow-xl shadow-emerald-900/25 ring-1 ring-emerald-950/20 sm:p-8 lg:col-span-5">
            <div className="relative z-10">
              <div className="flex items-center justify-between gap-3">
                <p className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-widest text-emerald-100/90">
                  <Wallet className="h-4 w-4 text-amber-300" />
                  Saldo Kas Saat Ini
                </p>
                <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-2.5 py-1 text-[11px] font-bold text-white ring-1 ring-white/25 backdrop-blur">
                  <span className="live-dot h-1.5 w-1.5 rounded-full bg-emerald-300" />
                  LIVE
                </span>
              </div>
              <p className="mt-3 font-mono text-4xl font-bold tracking-tight tabular-nums drop-shadow-sm sm:text-5xl">
                {loading ? 'Memuat...' : formatIDR(summary.balance)}
              </p>
              <div className="mt-5 space-y-1.5">
                <div className="flex items-center justify-between text-[11px] font-medium text-emerald-100/85">
                  <span>Pemasukan vs Pengeluaran</span>
                  <span className="font-mono tabular-nums">
                    {summary.totalIncome + summary.totalExpense > 0
                      ? `${Math.round((summary.totalIncome / (summary.totalIncome + summary.totalExpense)) * 100)}% masuk`
                      : 'Belum ada arus kas'}
                  </span>
                </div>
                <div className="h-2 overflow-hidden rounded-full bg-white/20">
                  <div
                    className="ratio-bar h-full rounded-full transition-all duration-700"
                    style={{
                      width: `${
                        summary.totalIncome + summary.totalExpense > 0
                          ? Math.max(4, Math.round((summary.totalIncome / (summary.totalIncome + summary.totalExpense)) * 100))
                          : 0
                      }%`,
                    }}
                  />
                </div>
              </div>
            </div>
            <p className="relative z-10 mt-6 inline-flex items-center gap-1.5 text-xs text-emerald-100/85">
              <Landmark className="h-3.5 w-3.5 shrink-0 text-amber-300" />
              Sumber saldo: dokumen otoritatif Cloud Firestore (bukan hitung ulang browser)
            </p>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3 lg:col-span-7">
            <div className="glass-card lift rounded-3xl p-5 sm:p-6">
              <span className="mb-3 flex h-11 w-11 items-center justify-center rounded-2xl bg-gradient-to-br from-emerald-400 to-green-600 text-white shadow-md shadow-emerald-600/30">
                <TrendingUp className="h-5 w-5" strokeWidth={2.5} />
              </span>
              <p className="text-xs font-bold uppercase tracking-wide text-slate-500">Total Pemasukan</p>
              <p className="mt-1.5 font-mono text-xl font-bold text-[#15803D] tabular-nums sm:text-2xl">
                {loading ? '...' : formatIDR(summary.totalIncome, true)}
              </p>
              <p className="mt-1 text-xs text-slate-500">{summary.incomeCount} transaksi masuk</p>
            </div>

            <div className="glass-card lift rounded-3xl p-5 sm:p-6">
              <span className="mb-3 flex h-11 w-11 items-center justify-center rounded-2xl bg-gradient-to-br from-rose-400 to-red-600 text-white shadow-md shadow-red-600/30">
                <TrendingDown className="h-5 w-5" strokeWidth={2.5} />
              </span>
              <p className="text-xs font-bold uppercase tracking-wide text-slate-500">Total Pengeluaran</p>
              <p className="mt-1.5 font-mono text-xl font-bold text-[#B91C1C] tabular-nums sm:text-2xl">
                {loading ? '...' : `-${formatIDR(summary.totalExpense)}`}
              </p>
              <p className="mt-1 text-xs text-slate-500">{summary.expenseCount} transaksi keluar</p>
            </div>

            <div className="glass-card lift rounded-3xl p-5 sm:p-6">
              <span className="mb-3 flex h-11 w-11 items-center justify-center rounded-2xl bg-gradient-to-br from-amber-400 to-orange-500 text-white shadow-md shadow-orange-500/30">
                <ReceiptText className="h-5 w-5" strokeWidth={2.5} />
              </span>
              <p className="text-xs font-bold uppercase tracking-wide text-slate-500">Jumlah Transaksi</p>
              <p className="mt-1.5 font-mono text-xl font-bold text-slate-900 tabular-nums sm:text-2xl">
                {loading ? '...' : summary.transactionCount}
              </p>
              <p className="mt-1 text-xs text-slate-500">Telah dipublikasikan</p>
            </div>
          </div>
        </div>
      </section>

      {/* Bagian 4 & 5: Riwayat Transaksi Terbaru & Tombol Bukti */}
      <section id="transaksi" className="rise rise-2 space-y-4">
        <div className="flex flex-col gap-2 pb-1 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h2 className="flex items-center gap-2.5 text-2xl font-extrabold tracking-tight text-slate-900">
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-emerald-500 to-teal-600 text-white shadow-md shadow-emerald-600/25">
                <ReceiptText className="h-4.5 w-4.5" />
              </span>
              Riwayat Transaksi Publik
            </h2>
            <p className="mt-0.5 text-sm text-slate-600">
              Menampilkan {filtered.length} dari {display.newestFirst.length} transaksi yang sudah dipublikasikan.
            </p>
          </div>
          {hasActiveFilter && (
            <button
              type="button"
              onClick={() => setFilters(DEFAULT_FILTERS)}
              className="no-print inline-flex items-center gap-1.5 self-start rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 sm:self-auto"
            >
              <FilterX className="h-3.5 w-3.5" />
              Reset Filter
            </button>
          )}
        </div>

        <div className="no-print glass-card rounded-3xl p-4 space-y-3 sm:p-5">
          <div className="flex flex-col gap-3 md:flex-row md:items-center">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="search"
                value={filters.search}
                onChange={(e) => setFilters((f) => ({ ...f, search: e.target.value }))}
                placeholder="Cari keterangan, nomor transaksi, atau kategori..."
                className="w-full rounded-lg border border-slate-300 bg-white py-2 pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#14532D] focus:outline-none focus:ring-2 focus:ring-[#14532D]/15"
              />
            </div>

            <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1 shrink-0">
              {[
                { id: 'all', label: 'Semua' },
                { id: 'income', label: 'Pemasukan' },
                { id: 'expense', label: 'Pengeluaran' },
              ].map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() =>
                    setFilters((f) => ({
                      ...f,
                      type: opt.id as TransactionFilters['type'],
                      category: 'all',
                    }))
                  }
                  className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                    filters.type === opt.id
                      ? 'bg-white text-[#14532D] shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-5">
            <select
              aria-label="Filter kategori"
              value={filters.category}
              onChange={(e) => setFilters((f) => ({ ...f, category: e.target.value }))}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-800 focus:border-[#14532D] focus:outline-none"
            >
              <option value="all">Semua Kategori</option>
              {(filters.type === 'all' || filters.type === 'income') && (
                <optgroup label="Pemasukan">
                  {INCOME_CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </optgroup>
              )}
              {(filters.type === 'all' || filters.type === 'expense') && (
                <optgroup label="Pengeluaran">
                  {EXPENSE_CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </optgroup>
              )}
            </select>

            <input
              type="date"
              aria-label="Tanggal mulai"
              value={filters.dateFrom}
              onChange={(e) => setFilters((f) => ({ ...f, dateFrom: e.target.value }))}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-800 focus:border-[#14532D] focus:outline-none"
            />
            <input
              type="date"
              aria-label="Tanggal akhir"
              value={filters.dateTo}
              onChange={(e) => setFilters((f) => ({ ...f, dateTo: e.target.value }))}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-800 focus:border-[#14532D] focus:outline-none"
            />

            <select
              aria-label="Filter bulan"
              value={filters.month}
              onChange={(e) => setFilters((f) => ({ ...f, month: e.target.value }))}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-800 focus:border-[#14532D] focus:outline-none"
            >
              <option value="all">Semua Bulan</option>
              {MONTHS.map((m) => (
                <option key={m.value} value={m.value}>
                  {m.label}
                </option>
              ))}
            </select>

            <select
              aria-label="Filter tahun"
              value={filters.year}
              onChange={(e) => setFilters((f) => ({ ...f, year: e.target.value }))}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-800 focus:border-[#14532D] focus:outline-none"
            >
              <option value="all">Semua Tahun</option>
              {availableYears.map((y) => (
                <option key={y} value={y}>
                  {y}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="glass-card overflow-hidden rounded-3xl">
          <div className="hidden overflow-x-auto md:block">
            <table className="w-full min-w-[820px] text-left text-sm">
              <thead>
                <tr className="border-b border-emerald-100 bg-gradient-to-r from-emerald-50 via-teal-50 to-amber-50 text-xs font-bold uppercase tracking-wide text-emerald-900">
                  <th className="px-4 py-3">Nomor</th>
                  <th className="px-3 py-3">Tanggal</th>
                  <th className="px-3 py-3">Jenis & Kategori</th>
                  <th className="px-3 py-3">Keterangan</th>
                  <th className="px-3 py-3 text-right">Nominal</th>
                  <th className="px-3 py-3 text-center">Bukti</th>
                  <th className="px-4 py-3 text-right">Saldo Setelah</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {loading ? (
                  <tr>
                    <td colSpan={7} className="px-4 py-10 text-center text-sm text-slate-500">
                      Memuat daftar transaksi dari Firestore...
                    </td>
                  </tr>
                ) : filtered.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-4 py-12 text-center">
                      <p className="text-sm font-medium text-slate-700">
                        {!fbStatus.connected
                          ? 'Menunggu koneksi Firebase Cloud Firestore.'
                          : display.newestFirst.length === 0
                            ? 'Belum ada transaksi yang dipublikasikan.'
                            : 'Tidak ada transaksi yang cocok dengan filter.'}
                      </p>
                    </td>
                  </tr>
                ) : (
                  filtered.map((tx) => {
                    const showEvidenceBtn = Boolean(tx.evidenceApproved && tx.evidenceUrl);
                    return (
                      <tr key={tx.id} className="transition-colors hover:bg-emerald-50/70">
                        <td className="px-4 py-3 font-mono text-xs text-slate-600 whitespace-nowrap">
                          {tx.transactionNumber}
                        </td>
                        <td className="px-3 py-3 text-xs text-slate-700 whitespace-nowrap">
                          {formatDateID(tx.transactionDate)}
                        </td>
                        <td className="px-3 py-3">
                          <div className="text-xs font-medium text-slate-900">{tx.category}</div>
                          <div
                            className={`text-[11px] font-medium ${
                              tx.transactionType === 'income' ? 'text-[#15803D]' : 'text-[#B91C1C]'
                            }`}
                          >
                            {tx.transactionType === 'income' ? 'Pemasukan (+)' : 'Pengeluaran (-)'}
                            {' · '}
                            <span className="font-normal text-slate-500">{tx.paymentMethod}</span>
                          </div>
                        </td>
                        <td className="max-w-xs px-3 py-3 text-xs text-slate-800">
                          <p className="leading-snug">{tx.description}</p>
                          {tx.sourceOrRecipient && (
                            <p className="mt-0.5 text-[11px] text-slate-500">
                              {tx.transactionType === 'income' ? 'Dari' : 'Kepada'}: {tx.sourceOrRecipient}
                            </p>
                          )}
                        </td>
                        <td
                          className={`px-3 py-3 text-right font-mono text-xs font-semibold whitespace-nowrap tabular-nums ${
                            tx.transactionType === 'income' ? 'text-[#15803D]' : 'text-[#B91C1C]'
                          }`}
                        >
                          {formatSignedIDR(tx.transactionType, tx.amount)}
                        </td>
                        <td className="px-3 py-3 text-center">
                          {showEvidenceBtn ? (
                            <button
                              type="button"
                              onClick={() => setSelectedEvidence(tx)}
                              className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-[#1D4ED8] hover:bg-blue-50 whitespace-nowrap"
                            >
                              <Eye className="h-3.5 w-3.5" />
                              Lihat Bukti
                            </button>
                          ) : (
                            <span className="text-xs text-slate-400">—</span>
                          )}
                        </td>
                        <td className="px-4 py-3 text-right font-mono text-xs font-semibold text-[#14532D] whitespace-nowrap tabular-nums">
                          {formatIDR(tx.runningBalance)}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          <div className="divide-y divide-slate-100 md:hidden">
            {loading ? (
              <p className="px-4 py-8 text-center text-sm text-slate-500">Memuat data...</p>
            ) : filtered.length === 0 ? (
              <p className="px-4 py-10 text-center text-sm text-slate-500">
                {!fbStatus.connected
                  ? 'Menunggu koneksi Firebase Cloud Firestore.'
                  : 'Belum ada transaksi yang dipublikasikan.'}
              </p>
            ) : (
              filtered.map((tx) => {
                const showEvidenceBtn = Boolean(tx.evidenceApproved && tx.evidenceUrl);
                return (
                  <div key={tx.id} className="space-y-2 p-4">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="font-mono text-[11px] text-slate-500">
                          {tx.transactionNumber} · {formatDateID(tx.transactionDate)}
                        </p>
                        <p className="mt-0.5 text-sm font-medium text-slate-900">
                          {tx.description}
                        </p>
                      </div>
                      <p
                        className={`shrink-0 font-mono text-sm font-bold tabular-nums ${
                          tx.transactionType === 'income' ? 'text-[#15803D]' : 'text-[#B91C1C]'
                        }`}
                      >
                        {formatSignedIDR(tx.transactionType, tx.amount)}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
                      <span>
                        {tx.transactionType === 'income' ? 'Pemasukan' : 'Pengeluaran'} · {tx.category}
                      </span>
                      <span className="font-mono font-medium text-[#14532D] tabular-nums">
                        Saldo: {formatIDR(tx.runningBalance)}
                      </span>
                    </div>
                    {showEvidenceBtn && (
                      <button
                        type="button"
                        onClick={() => setSelectedEvidence(tx)}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-[#1D4ED8] hover:bg-blue-50"
                      >
                        <FileText className="h-3.5 w-3.5" />
                        Lihat Bukti Transaksi
                      </button>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </div>
      </section>

      {/* Laporan Keuangan & Grafik */}
      <ReportsSection
        chronological={display.chronological}
        newestFirst={display.newestFirst}
        summary={summary}
        settings={settings}
      />

      {/* Informasi Kegiatan */}
      <section id="kegiatan" className="rise rise-4 glass-card rounded-3xl p-6 sm:p-8">
        <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
          <div className="space-y-3 lg:col-span-7">
            <p className="inline-flex rounded-full bg-amber-400/15 px-3 py-1 text-xs font-bold uppercase tracking-wide text-amber-700 ring-1 ring-amber-500/25">Informasi Kegiatan</p>
            <h2 className="text-2xl font-extrabold tracking-tight text-slate-900">
              {settings?.eventName || 'Kegiatan Panitia Masyarakat'}
            </h2>
            <p className="max-w-prose text-sm leading-relaxed text-slate-600">
              {settings?.eventDescription ||
                'Informasi kegiatan akan ditampilkan di sini setelah diperbarui oleh administrator.'}
            </p>
            {settings?.additionalInfo && (
              <p className="border-t border-slate-100 pt-2 text-xs leading-relaxed text-slate-500">
                {settings.additionalInfo}
              </p>
            )}
          </div>

          <div className="space-y-4 border-t border-slate-100 pt-6 lg:col-span-5 lg:border-l lg:border-t-0 lg:pl-8 lg:pt-0">
            <div className="flex items-start gap-3">
              <Users className="mt-0.5 h-4 w-4 shrink-0 text-[#14532D]" />
              <div>
                <p className="text-xs text-slate-500">Nama Panitia</p>
                <p className="text-sm font-medium text-slate-900">
                  {settings?.committeeName || 'Panitia Pelaksana'}
                </p>
              </div>
            </div>

            <div className="flex items-start gap-3">
              <Calendar className="mt-0.5 h-4 w-4 shrink-0 text-[#14532D]" />
              <div>
                <p className="text-xs text-slate-500">Periode Kegiatan</p>
                <p className="text-sm font-medium text-slate-900">
                  {settings?.eventStartDate
                    ? `${formatDateID(settings.eventStartDate)}${
                        settings.eventEndDate ? ` – ${formatDateID(settings.eventEndDate)}` : ''
                      }`
                    : 'Belum ditentukan'}
                </p>
              </div>
            </div>

            {target !== null && target > 0 && (
              <div className="space-y-2 border-t border-slate-100 pt-4">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-slate-700">Capaian Target Dana</span>
                  <span className="font-mono font-semibold text-[#14532D] tabular-nums">
                    {targetProgress}%
                  </span>
                </div>
                <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-100">
                  <div
                    className="ratio-bar h-full rounded-full transition-all duration-700"
                    style={{ width: `${targetProgress}%` }}
                  />
                </div>
                <p className="font-mono text-xs text-slate-600 tabular-nums">
                  {formatIDR(summary.totalIncome)} dari target {formatIDR(target)}
                </p>
              </div>
            )}
          </div>
        </div>
      </section>

      <EvidenceViewerModal
        transaction={selectedEvidence}
        onClose={() => setSelectedEvidence(null)}
      />
    </div>
  );
}
