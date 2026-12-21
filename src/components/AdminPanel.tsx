import { useEffect, useMemo, useState } from 'react';
import {
  Archive,
  Ban,
  CheckCircle2,
  ClipboardList,
  Edit3,
  Eye,
  FileSpreadsheet,
  Flame,
  History,
  LayoutDashboard,
  Lock,
  LogOut,
  MinusCircle,
  PencilLine,
  PlusCircle,
  RefreshCw,
  Settings,
  X,
} from 'lucide-react';
import type { CreateTransactionInput } from '../lib/firestoreService.ts';
import {
  buildLedgerDisplayRows,
  formatDateID,
  formatDateTimeWIB,
  formatIDR,
  formatSignedIDR,
  getJakartaToday,
  parseStrictIDR,
} from '../shared/ledger.ts';
import {
  EXPENSE_CATEGORIES,
  INCOME_CATEGORIES,
  PAYMENT_METHODS,
  type AdminSession,
  type AuditLogRecord,
  type EventSettings,
  type FirebaseConnectionStatus,
  type LedgerSummary,
  type PublicationStatus,
  type TransactionRecord,
  type TransactionWithBalance,
} from '../shared/types.ts';
import { EvidenceViewerModal } from './EvidenceViewerModal.tsx';
import { ReportsSection } from './ReportsSection.tsx';
import { TransactionForm } from './TransactionForm.tsx';

type AdminTab =
  | 'dashboard'
  | 'income'
  | 'expense'
  | 'manage'
  | 'reports'
  | 'audit'
  | 'settings';

interface AdminPanelProps {
  fbStatus: FirebaseConnectionStatus;
  session: AdminSession | null;
  publicSummary: LedgerSummary;
  adminSummary: LedgerSummary;
  transactions: TransactionRecord[];
  auditLogs: AuditLogRecord[];
  settings: EventSettings | null;
  onLogin: (username: string, password: string) => Promise<void>;
  onChangePassword: (currentPassword: string, newPassword: string) => Promise<void>;
  onLogout: () => Promise<void>;
  onCreateTransaction: (input: CreateTransactionInput) => Promise<void>;
  onEditDetails: (
    txId: string,
    updates: {
      description: string;
      category: string;
      sourceOrRecipient: string;
      paymentMethod: string;
      transactionDate: string;
    }
  ) => Promise<void>;
  onUpdatePublication: (
    txId: string,
    status: PublicationStatus,
    evidenceApproved?: boolean
  ) => Promise<void>;
  onCancelTransaction: (txId: string, reason: string) => Promise<void>;
  onCorrectTransaction: (
    txId: string,
    reason: string,
    replacement: {
      transactionDate: string;
      category: string;
      description: string;
      sourceOrRecipient: string;
      amount: number;
      paymentMethod: string;
      publicationStatus: 'draft' | 'published';
    }
  ) => Promise<void>;
  onSaveSettings: (payload: {
    eventName: string;
    eventDescription: string;
    committeeName: string;
    eventStartDate: string | null;
    eventEndDate: string | null;
    fundraisingTarget: number | null;
    additionalInfo: string;
  }) => Promise<void>;
  onRecomputeBalances: () => Promise<void>;
  onOpenSetup: () => void;
}

const ACTION_LABEL: Record<string, string> = {
  CREATE_INCOME: 'Tambah Pemasukan',
  CREATE_EXPENSE: 'Tambah Pengeluaran',
  EDIT_DESCRIPTION: 'Edit Keterangan',
  PUBLISH: 'Publikasikan',
  UNPUBLISH: 'Sembunyikan (Draf)',
  ARCHIVE: 'Arsipkan',
  CANCEL: 'Batalkan',
  CORRECT: 'Koreksi Transaksi',
  APPROVE_EVIDENCE: 'Setujui Bukti',
  UPDATE_SETTINGS: 'Ubah Info Kegiatan',
  RECOMPUTE_BALANCE: 'Rekonsiliasi Saldo',
};

const NAV_ITEMS: { id: AdminTab; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: 'dashboard', label: 'Dashboard Admin', icon: LayoutDashboard },
  { id: 'income', label: 'Tambah Pemasukan', icon: PlusCircle },
  { id: 'expense', label: 'Tambah Pengeluaran', icon: MinusCircle },
  { id: 'manage', label: 'Kelola Transaksi', icon: ClipboardList },
  { id: 'reports', label: 'Laporan & Ekspor', icon: FileSpreadsheet },
  { id: 'audit', label: 'Riwayat Aktivitas', icon: History },
  { id: 'settings', label: 'Info Kegiatan', icon: Settings },
];

export function AdminPanel({
  fbStatus,
  session,
  publicSummary,
  adminSummary,
  transactions,
  auditLogs,
  settings,
  onLogin,
  onLogout,
  onCreateTransaction,
  onEditDetails,
  onUpdatePublication,
  onCancelTransaction,
  onCorrectTransaction,
  onSaveSettings,
  onRecomputeBalances,
  onChangePassword,
  onOpenSetup,
}: AdminPanelProps) {
  const [activeTab, setActiveTab] = useState<AdminTab>('dashboard');
  const [loginUsername, setLoginUsername] = useState('admin');
  const [pwModalOpen, setPwModalOpen] = useState(false);
  const [pwCurrent, setPwCurrent] = useState('');
  const [pwNew, setPwNew] = useState('');
  const [pwConfirm, setPwConfirm] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [authError, setAuthError] = useState<string | null>(null);
  const [authBusy, setAuthBusy] = useState(false);

  const [evidenceTarget, setEvidenceTarget] = useState<TransactionWithBalance | null>(null);
  const [editTarget, setEditTarget] = useState<TransactionWithBalance | null>(null);
  const [editDesc, setEditDesc] = useState('');
  const [editCat, setEditCat] = useState('');
  const [editParty, setEditParty] = useState('');
  const [editMethod, setEditMethod] = useState<string>(PAYMENT_METHODS[0]);
  const [editDate, setEditDate] = useState(getJakartaToday());

  const [cancelTarget, setCancelTarget] = useState<TransactionWithBalance | null>(null);
  const [cancelReason, setCancelReason] = useState('');

  const [correctTarget, setCorrectTarget] = useState<TransactionWithBalance | null>(null);
  const [correctReason, setCorrectReason] = useState('');
  const [correctAmount, setCorrectAmount] = useState('');
  const [correctDesc, setCorrectDesc] = useState('');
  const [correctCat, setCorrectCat] = useState('');
  const [correctDate, setCorrectDate] = useState(getJakartaToday());
  const [correctMethod, setCorrectMethod] = useState<string>(PAYMENT_METHODS[0]);
  const [correctPub, setCorrectPub] = useState<'draft' | 'published'>('published');

  const [actionError, setActionError] = useState<string | null>(null);
  const [actionNotice, setActionNotice] = useState<string | null>(null);
  const [busyAction, setBusyAction] = useState(false);

  const [evName, setEvName] = useState(settings?.eventName || '');
  const [evDesc, setEvDesc] = useState(settings?.eventDescription || '');
  const [evCommittee, setEvCommittee] = useState(settings?.committeeName || '');
  const [evStart, setEvStart] = useState(settings?.eventStartDate || '');
  const [evEnd, setEvEnd] = useState(settings?.eventEndDate || '');
  const [evTarget, setEvTarget] = useState(
    settings?.fundraisingTarget ? String(settings.fundraisingTarget) : ''
  );
  const [evExtra, setEvExtra] = useState(settings?.additionalInfo || '');
  const [settingsMsg, setSettingsMsg] = useState<string | null>(null);

  useEffect(() => {
    setEvName(settings?.eventName || '');
    setEvDesc(settings?.eventDescription || '');
    setEvCommittee(settings?.committeeName || '');
    setEvStart(settings?.eventStartDate || '');
    setEvEnd(settings?.eventEndDate || '');
    setEvTarget(settings?.fundraisingTarget ? String(settings.fundraisingTarget) : '');
    setEvExtra(settings?.additionalInfo || '');
  }, [settings]);

  const adminDisplay = useMemo(
    () => buildLedgerDisplayRows(transactions, 'admin'),
    [transactions]
  );

  // Layar Login Firebase Authentication
  if (!session) {
    const handleAuthSubmit = async (e: React.FormEvent) => {
      e.preventDefault();
      if (!fbStatus.configured) {
        setAuthError('Konfigurasi Firebase belum tersedia di environment variables.');
        return;
      }
      setAuthError(null);
      setAuthBusy(true);
      try {
        await onLogin(loginUsername, loginPassword);
      } catch (err) {
        setAuthError(err instanceof Error ? err.message : 'Login gagal. Periksa username dan kata sandi.');
      } finally {
        setAuthBusy(false);
      }
    };

    return (
      <div className="mx-auto flex min-h-[75vh] max-w-md flex-col justify-center px-4 py-12">
        <div className="glass-card rise rounded-3xl p-7 space-y-6">
          <div className="space-y-2 text-center">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-orange-600 to-red-800 text-white shadow-lg shadow-orange-800/30">
              <Lock className="h-6 w-6" />
            </div>
            <h1 className="text-xl font-bold text-slate-900">Login Panel Admin</h1>
            <p className="text-xs leading-relaxed text-slate-500">
Masuk menggunakan username dan kata sandi administrator.
            </p>
          </div>

          {!fbStatus.configured && (
            <div className="rounded-lg border border-amber-200 bg-amber-50 p-3.5 text-xs text-amber-950 space-y-2">
              <p>Firebase belum dikonfigurasi pada environment variables.</p>
              <button
                type="button"
                onClick={onOpenSetup}
                className="inline-flex items-center gap-1.5 font-semibold text-[#7C2D12] underline"
              >
                <Flame className="h-3.5 w-3.5" />
                Lihat Panduan Konfigurasi Firebase & Vercel
              </button>
            </div>
          )}

          {authError && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700">
              {authError}
            </div>
          )}

          <form onSubmit={handleAuthSubmit} className="space-y-4">
            <label className="block space-y-1">
              <span className="text-xs font-medium text-slate-700">Username</span>
              <input
                type="text"
                required
                autoComplete="username"
                placeholder="admin"
                value={loginUsername}
                onChange={(e) => setLoginUsername(e.target.value)}
                disabled={!fbStatus.configured}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-[#7C2D12] focus:outline-none disabled:bg-slate-50"
              />
            </label>

            <label className="block space-y-1">
              <span className="text-xs font-medium text-slate-700">Kata Sandi</span>
              <input
                type="password"
                required
                autoComplete="current-password"
                value={loginPassword}
                onChange={(e) => setLoginPassword(e.target.value)}
                disabled={!fbStatus.configured}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-[#7C2D12] focus:outline-none disabled:bg-slate-50"
              />
            </label>

            <button
              type="submit"
              disabled={authBusy || !fbStatus.configured}
              className="w-full rounded-xl bg-gradient-to-r from-orange-800 to-red-700 py-2.5 text-sm font-bold text-white shadow-md shadow-orange-800/25 transition-transform hover:scale-[1.01] disabled:opacity-50"
            >
              {authBusy ? 'Memverifikasi...' : 'Masuk'}
            </button>
          </form>
        </div>
      </div>
    );
  }

  const openEditModal = (tx: TransactionWithBalance) => {
    setEditTarget(tx);
    setEditDesc(tx.description);
    setEditCat(tx.category);
    setEditParty(tx.sourceOrRecipient || '');
    setEditMethod(tx.paymentMethod);
    setEditDate(tx.transactionDate);
    setActionError(null);
  };

  const openCorrectionModal = (tx: TransactionWithBalance) => {
    setCorrectTarget(tx);
    setCorrectReason('');
    setCorrectAmount(String(tx.amount));
    setCorrectDesc(tx.description);
    setCorrectCat(tx.category);
    setCorrectDate(tx.transactionDate);
    setCorrectMethod(tx.paymentMethod);
    setCorrectPub(tx.publicationStatus === 'draft' ? 'draft' : 'published');
    setActionError(null);
  };

  const handleConfirmEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editTarget) return;
    setActionError(null);
    setBusyAction(true);
    try {
      await onEditDetails(editTarget.id, {
        description: editDesc.trim(),
        category: editCat,
        sourceOrRecipient: editParty.trim(),
        paymentMethod: editMethod,
        transactionDate: editDate,
      });
      setActionNotice(`Keterangan ${editTarget.transactionNumber} diperbarui & tercatat di audit log.`);
      setEditTarget(null);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Gagal memperbarui keterangan.');
    } finally {
      setBusyAction(false);
    }
  };

  const handleConfirmCancel = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!cancelTarget) return;
    setActionError(null);
    setBusyAction(true);
    try {
      await onCancelTransaction(cancelTarget.id, cancelReason.trim());
      setActionNotice(`Transaksi ${cancelTarget.transactionNumber} dibatalkan dengan jejak audit.`);
      setCancelTarget(null);
      setCancelReason('');
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Gagal membatalkan transaksi.');
    } finally {
      setBusyAction(false);
    }
  };

  const handleConfirmCorrect = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!correctTarget) return;
    const amt = parseStrictIDR(correctAmount);
    if (!amt) {
      setActionError('Nominal koreksi harus bilangan bulat positif.');
      return;
    }
    setActionError(null);
    setBusyAction(true);
    try {
      await onCorrectTransaction(correctTarget.id, correctReason.trim(), {
        transactionDate: correctDate,
        category: correctCat,
        description: correctDesc.trim(),
        sourceOrRecipient: correctTarget.sourceOrRecipient || '',
        amount: amt,
        paymentMethod: correctMethod,
        publicationStatus: correctPub,
      });
      setActionNotice(`Transaksi ${correctTarget.transactionNumber} dikoreksi secara atomik.`);
      setCorrectTarget(null);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Gagal mengoreksi transaksi.');
    } finally {
      setBusyAction(false);
    }
  };

  const handleSettingsSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSettingsMsg(null);
    setActionError(null);
    const parsedTarget = evTarget.trim() ? parseStrictIDR(evTarget) : null;
    if (evTarget.trim() && !parsedTarget) {
      setActionError('Target dana harus berupa nominal rupiah bulat positif.');
      return;
    }
    setBusyAction(true);
    try {
      await onSaveSettings({
        eventName: evName.trim(),
        eventDescription: evDesc.trim(),
        committeeName: evCommittee.trim(),
        eventStartDate: evStart || null,
        eventEndDate: evEnd || null,
        fundraisingTarget: parsedTarget,
        additionalInfo: evExtra.trim(),
      });
      setSettingsMsg('Informasi kegiatan berhasil disimpan ke Firestore.');
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Gagal menyimpan pengaturan.');
    } finally {
      setBusyAction(false);
    }
  };

  return (
    <div className="mx-auto flex w-full max-w-7xl flex-col gap-6 px-4 py-6 sm:px-6 lg:flex-row lg:px-8">
      <aside className="no-print w-full shrink-0 lg:w-64">
        <div className="hero-surface rounded-3xl p-4 space-y-4 text-white shadow-xl shadow-orange-950/25 lg:sticky lg:top-24">
          <div className="relative z-10 border-b border-white/15 pb-3">
            <p className="text-xs font-bold uppercase tracking-widest text-amber-300">Panel Administrator</p>
            <p className="mt-0.5 truncate text-sm font-bold text-white">{session.fullName}</p>
            <p className="truncate text-[11px] text-amber-100/80">@{session.username}</p>
          </div>

          <nav className="relative z-10 flex gap-1 overflow-x-auto pb-1 lg:flex-col lg:overflow-visible lg:pb-0">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setActiveTab(item.id);
                    setActionError(null);
                    setActionNotice(null);
                    setSettingsMsg(null);
                  }}
                  className={`flex items-center gap-2.5 rounded-xl px-3 py-2.5 text-left text-xs font-semibold transition-all whitespace-nowrap shrink-0 ${
                    active
                      ? 'bg-gradient-to-r from-amber-400 to-orange-500 text-orange-950 shadow-md shadow-black/25'
                      : 'text-amber-50/85 hover:bg-white/12 hover:text-white'
                  }`}
                >
                  <Icon className="h-4 w-4 shrink-0" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>

          <div className="relative z-10 border-t border-white/15 pt-3 flex flex-col gap-2">
            <button
              type="button"
              onClick={() => { setPwModalOpen(true); setPwCurrent(''); setPwNew(''); setPwConfirm(''); }}
              className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-white/25 bg-white/10 px-3 py-2 text-xs font-semibold text-white backdrop-blur transition-colors hover:bg-white/20"
            >
              <Lock className="h-3.5 w-3.5" />
              Ganti Kata Sandi
            </button>
            <button
              type="button"
              onClick={async () => {
                setActionError(null);
                setBusyAction(true);
                try {
                  await onRecomputeBalances();
                  setActionNotice('Rekonsiliasi saldo server melalui Cloud Functions berhasil.');
                } catch (err) {
                  setActionError(
                    err instanceof Error
                      ? err.message
                      : 'Pastikan Cloud Functions recomputeLedgerBalances sudah di-deploy.'
                  );
                } finally {
                  setBusyAction(false);
                }
              }}
              disabled={busyAction}
              className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-white/25 bg-white/10 px-3 py-2 text-xs font-semibold text-white backdrop-blur transition-colors hover:bg-white/20 disabled:opacity-50"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Rekonsiliasi Saldo
            </button>
            <button
              type="button"
              onClick={() => void onLogout()}
              className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-white/25 bg-white/10 px-3 py-2 text-xs font-semibold text-white backdrop-blur transition-colors hover:bg-rose-500/80"
            >
              <LogOut className="h-3.5 w-3.5" />
              Keluar
            </button>
          </div>
        </div>
      </aside>

      <div className="min-w-0 flex-1 space-y-6">
        {actionError && (
          <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-xs font-medium text-red-800">
            {actionError}
          </div>
        )}
        {actionNotice && (
          <div className="flex items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-xs font-medium text-[#7C2D12]">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span>{actionNotice}</span>
          </div>
        )}

        {activeTab === 'dashboard' && (
          <div className="space-y-6">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div>
                <h1 className="text-gradient text-2xl font-extrabold tracking-tight">Dashboard Admin</h1>
                <p className="text-xs text-slate-500">
                  Saldo diperbarui secara atomik lewat Cloud Firestore <code className="font-mono">runTransaction()</code>.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setActiveTab('income')}
                  className="rounded-lg bg-[#7C2D12] px-3.5 py-2 text-xs font-medium text-white hover:bg-[#9A3412] whitespace-nowrap"
                >
                  + Pemasukan
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('expense')}
                  className="rounded-lg bg-[#B91C1C] px-3.5 py-2 text-xs font-medium text-white hover:bg-red-800 whitespace-nowrap"
                >
                  - Pengeluaran
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
              <div className="hero-surface lift rounded-3xl p-5 text-white shadow-lg shadow-orange-950/20">
                <p className="relative z-10 text-xs font-bold uppercase tracking-wide text-amber-100/90">Saldo Resmi Publik</p>
                <p className="relative z-10 mt-1.5 font-mono text-xl font-bold tabular-nums">
                  {formatIDR(publicSummary.balance)}
                </p>
                <p className="relative z-10 mt-1 text-[11px] text-amber-100/80">
                  {publicSummary.transactionCount} transaksi tampil publik
                </p>
              </div>
              <div className="glass-card lift rounded-3xl p-5">
                <p className="text-xs font-bold uppercase tracking-wide text-slate-500">Saldo Admin (+Draf)</p>
                <p className="mt-1.5 font-mono text-xl font-bold text-slate-900 tabular-nums">
                  {formatIDR(adminSummary.balance)}
                </p>
                <p className="mt-1 text-[11px] text-slate-500">
                  {adminSummary.transactionCount} transaksi aktif total
                </p>
              </div>
              <div className="glass-card lift rounded-3xl p-5">
                <p className="text-xs font-bold uppercase tracking-wide text-slate-500">Total Pemasukan Aktif</p>
                <p className="mt-1.5 font-mono text-xl font-bold text-[#B45309] tabular-nums">
                  {formatIDR(adminSummary.totalIncome, true)}
                </p>
                <p className="mt-1 text-[11px] text-slate-500">{adminSummary.incomeCount} transaksi</p>
              </div>
              <div className="glass-card lift rounded-3xl p-5">
                <p className="text-xs font-bold uppercase tracking-wide text-slate-500">Total Pengeluaran Aktif</p>
                <p className="mt-1.5 font-mono text-xl font-bold text-[#B91C1C] tabular-nums">
                  -{formatIDR(adminSummary.totalExpense)}
                </p>
                <p className="mt-1 text-[11px] text-slate-500">{adminSummary.expenseCount} transaksi</p>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
              <div className="glass-card overflow-hidden rounded-3xl">
                <div className="flex items-center justify-between border-b border-slate-100 px-5 py-3.5">
                  <h2 className="text-sm font-semibold text-slate-900">Transaksi Terbaru</h2>
                  <button
                    type="button"
                    onClick={() => setActiveTab('manage')}
                    className="text-xs font-medium text-[#1D4ED8] hover:underline"
                  >
                    Kelola Semua
                  </button>
                </div>
                <div className="divide-y divide-slate-100">
                  {adminDisplay.newestFirst.slice(0, 6).length === 0 ? (
                    <p className="px-5 py-8 text-center text-xs text-slate-500">
                      Belum ada transaksi tercatat di Firestore.
                    </p>
                  ) : (
                    adminDisplay.newestFirst.slice(0, 6).map((tx) => (
                      <div key={tx.id} className="flex items-center justify-between gap-3 px-5 py-3">
                        <div className="min-w-0">
                          <p className="truncate text-xs font-medium text-slate-900">{tx.description}</p>
                          <p className="text-[11px] text-slate-500">
                            {formatDateID(tx.transactionDate)} · {tx.publicationStatus}
                            {tx.recordStatus === 'cancelled' ? ' · dibatalkan' : ''}
                          </p>
                        </div>
                        <span
                          className={`shrink-0 font-mono text-xs font-semibold tabular-nums ${
                            tx.recordStatus === 'cancelled'
                              ? 'text-slate-400 line-through'
                              : tx.transactionType === 'income'
                                ? 'text-[#B45309]'
                                : 'text-[#B91C1C]'
                          }`}
                        >
                          {formatSignedIDR(tx.transactionType, tx.amount)}
                        </span>
                      </div>
                    ))
                  )}
                </div>
              </div>

              <div className="glass-card overflow-hidden rounded-3xl">
                <div className="flex items-center justify-between border-b border-slate-100 px-5 py-3.5">
                  <h2 className="text-sm font-semibold text-slate-900">Riwayat Aktivitas Terbaru</h2>
                  <button
                    type="button"
                    onClick={() => setActiveTab('audit')}
                    className="text-xs font-medium text-[#1D4ED8] hover:underline"
                  >
                    Lihat Semua
                  </button>
                </div>
                <div className="divide-y divide-slate-100">
                  {auditLogs.slice(0, 6).length === 0 ? (
                    <p className="px-5 py-8 text-center text-xs text-slate-500">
                      Belum ada aktivitas audit tercatat.
                    </p>
                  ) : (
                    auditLogs.slice(0, 6).map((log) => (
                      <div key={log.id} className="px-5 py-3">
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <span className="font-medium text-slate-900">
                            {ACTION_LABEL[log.action] || log.action}
                          </span>
                          <span className="text-[11px] text-slate-500">
                            {formatDateTimeWIB(log.timestamp)}
                          </span>
                        </div>
                        {log.notes && (
                          <p className="mt-0.5 truncate text-[11px] text-slate-600">{log.notes}</p>
                        )}
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          </div>
        )}

        {activeTab === 'income' && (
          <TransactionForm type="income" onSubmit={onCreateTransaction} disabled={!fbStatus.connected} />
        )}

        {activeTab === 'expense' && (
          <TransactionForm type="expense" onSubmit={onCreateTransaction} disabled={!fbStatus.connected} />
        )}

        {activeTab === 'manage' && (
          <div className="space-y-4">
            <div>
              <h1 className="text-xl font-bold text-slate-900">Kelola Transaksi</h1>
              <p className="text-xs text-slate-500">
                Tidak ada tombol hapus permanen. Gunakan edit keterangan, publikasikan/sembunyikan, arsipkan, koreksi, atau batalkan dengan jejak audit.
              </p>
            </div>

            <div className="glass-card overflow-hidden rounded-3xl">
              <div className="overflow-x-auto">
                <table className="w-full min-w-[840px] text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 font-semibold text-slate-600">
                      <th className="px-4 py-3">Nomor & Tanggal</th>
                      <th className="px-3 py-3">Keterangan & Kategori</th>
                      <th className="px-3 py-3 text-right">Nominal</th>
                      <th className="px-3 py-3">Status</th>
                      <th className="px-3 py-3 text-center">Bukti</th>
                      <th className="px-4 py-3 text-right">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {adminDisplay.newestFirst.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="px-4 py-10 text-center text-slate-500">
                          Belum ada transaksi tercatat.
                        </td>
                      </tr>
                    ) : (
                      adminDisplay.newestFirst.map((tx) => {
                        const isCancelled = tx.recordStatus === 'cancelled';
                        return (
                          <tr key={tx.id} className={isCancelled ? 'bg-slate-50/70' : 'hover:bg-slate-50'}>
                            <td className="px-4 py-3 whitespace-nowrap">
                              <div className="font-mono font-medium text-slate-800">{tx.transactionNumber}</div>
                              <div className="text-[11px] text-slate-500">{formatDateID(tx.transactionDate)}</div>
                            </td>
                            <td className="max-w-xs px-3 py-3">
                              <div className="font-medium text-slate-900">{tx.description}</div>
                              <div className="text-[11px] text-slate-500">
                                {tx.category} · {tx.paymentMethod}
                                {tx.correctionReference ? ' · Koreksi' : ''}
                              </div>
                              {tx.cancellationReason && (
                                <div className="mt-1 text-[11px] text-red-700">
                                  Alasan: {tx.cancellationReason}
                                </div>
                              )}
                            </td>
                            <td
                              className={`px-3 py-3 text-right font-mono font-semibold whitespace-nowrap tabular-nums ${
                                isCancelled
                                  ? 'text-slate-400 line-through'
                                  : tx.transactionType === 'income'
                                    ? 'text-[#B45309]'
                                    : 'text-[#B91C1C]'
                              }`}
                            >
                              {formatSignedIDR(tx.transactionType, tx.amount)}
                            </td>
                            <td className="px-3 py-3 whitespace-nowrap text-[11px] font-medium">
                              {isCancelled ? (
                                <span className="text-red-700">Dibatalkan</span>
                              ) : tx.publicationStatus === 'published' ? (
                                <span className="text-[#B45309]">Dipublikasikan</span>
                              ) : tx.publicationStatus === 'archived' ? (
                                <span className="text-slate-500">Diarsipkan</span>
                              ) : (
                                <span className="text-amber-700">Disembunyikan (Draf)</span>
                              )}
                            </td>
                            <td className="px-3 py-3 text-center">
                              {tx.evidenceUrl ? (
                                <button
                                  type="button"
                                  onClick={() => setEvidenceTarget(tx)}
                                  className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2 py-1 text-[11px] font-medium text-[#1D4ED8] hover:bg-blue-50"
                                >
                                  <Eye className="h-3 w-3" />
                                  Lihat
                                </button>
                              ) : (
                                <span className="text-slate-400">—</span>
                              )}
                            </td>
                            <td className="px-4 py-3 text-right whitespace-nowrap">
                              {!isCancelled && (
                                <div className="inline-flex items-center gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() => openEditModal(tx)}
                                    className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100"
                                  >
                                    <Edit3 className="h-3 w-3" />
                                    Edit
                                  </button>
                                  {tx.publicationStatus !== 'published' ? (
                                    <button
                                      type="button"
                                      onClick={async () => {
                                        try {
                                          await onUpdatePublication(tx.id, 'published');
                                          setActionNotice(`${tx.transactionNumber} dipublikasikan.`);
                                        } catch (err) {
                                          setActionError(err instanceof Error ? err.message : 'Gagal.');
                                        }
                                      }}
                                      className="rounded border border-amber-300 bg-amber-50 px-2 py-1 text-[11px] font-medium text-[#7C2D12] hover:bg-amber-100"
                                    >
                                      Publikasikan
                                    </button>
                                  ) : (
                                    <>
                                      <button
                                        type="button"
                                        onClick={async () => {
                                          try {
                                            await onUpdatePublication(tx.id, 'draft');
                                            setActionNotice(`${tx.transactionNumber} disembunyikan sementara.`);
                                          } catch (err) {
                                            setActionError(err instanceof Error ? err.message : 'Gagal.');
                                          }
                                        }}
                                        className="rounded border border-amber-300 bg-amber-50 px-2 py-1 text-[11px] font-medium text-amber-900 hover:bg-amber-100"
                                      >
                                        Sembunyikan
                                      </button>
                                      <button
                                        type="button"
                                        onClick={async () => {
                                          try {
                                            await onUpdatePublication(tx.id, 'archived');
                                            setActionNotice(`${tx.transactionNumber} diarsipkan.`);
                                          } catch (err) {
                                            setActionError(err instanceof Error ? err.message : 'Gagal.');
                                          }
                                        }}
                                        title="Arsipkan transaksi"
                                        aria-label="Arsipkan transaksi"
                                        className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100"
                                      >
                                        <Archive className="h-3 w-3" />
                                        Arsipkan
                                      </button>
                                    </>
                                  )}
                                  <button
                                    type="button"
                                    onClick={() => openCorrectionModal(tx)}
                                    className="inline-flex items-center gap-1 rounded border border-blue-200 bg-blue-50 px-2 py-1 text-[11px] font-medium text-[#1D4ED8] hover:bg-blue-100"
                                  >
                                    <PencilLine className="h-3 w-3" />
                                    Koreksi
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setCancelTarget(tx);
                                      setCancelReason('');
                                      setActionError(null);
                                    }}
                                    className="inline-flex items-center gap-1 rounded border border-red-200 bg-red-50 px-2 py-1 text-[11px] font-medium text-[#B91C1C] hover:bg-red-100"
                                  >
                                    <Ban className="h-3 w-3" />
                                    Batalkan
                                  </button>
                                </div>
                              )}
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {activeTab === 'reports' && (
          <ReportsSection
            chronological={adminDisplay.chronological}
            newestFirst={adminDisplay.newestFirst}
            summary={adminSummary}
            settings={settings}
            title="Laporan Keuangan Administrator"
          />
        )}

        {activeTab === 'audit' && (
          <div className="space-y-4">
            <div>
              <h1 className="text-xl font-bold text-slate-900">Riwayat Aktivitas (Audit Log)</h1>
              <p className="text-xs text-slate-500">
                Koleksi Firestore <code className="font-mono">transparansi_audit_logs</code> bersifat append-only (tidak dapat diubah atau dihapus).
              </p>
            </div>
            <div className="glass-card overflow-hidden rounded-3xl">
              <div className="overflow-x-auto">
                <table className="w-full min-w-[700px] text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 font-semibold text-slate-600">
                      <th className="px-4 py-3">Waktu (WIB)</th>
                      <th className="px-3 py-3">Administrator</th>
                      <th className="px-3 py-3">Aksi</th>
                      <th className="px-4 py-3">Catatan</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {auditLogs.length === 0 ? (
                      <tr>
                        <td colSpan={4} className="px-4 py-10 text-center text-slate-500">
                          Belum ada aktivitas tercatat.
                        </td>
                      </tr>
                    ) : (
                      auditLogs.map((log) => (
                        <tr key={log.id} className="hover:bg-slate-50">
                          <td className="px-4 py-3 font-mono text-[11px] text-slate-600 whitespace-nowrap">
                            {formatDateTimeWIB(log.timestamp)}
                          </td>
                          <td className="px-3 py-3 text-slate-800 whitespace-nowrap">{log.adminEmail}</td>
                          <td className="px-3 py-3 font-medium text-[#7C2D12] whitespace-nowrap">
                            {ACTION_LABEL[log.action] || log.action}
                          </td>
                          <td className="px-4 py-3 text-slate-700">{log.notes || '-'}</td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {activeTab === 'settings' && (
          <form
            onSubmit={handleSettingsSave}
            className="glass-card rounded-3xl p-6 space-y-5"
          >
            <div className="border-b border-slate-100 pb-4">
              <h1 className="text-lg font-semibold text-slate-900">Informasi Kegiatan</h1>
              <p className="text-xs text-slate-500">Ditampilkan pada halaman publik tanpa login.</p>
            </div>

            {settingsMsg && (
              <div className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs font-medium text-[#7C2D12]">
                {settingsMsg}
              </div>
            )}

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <label className="block space-y-1.5 sm:col-span-2">
                <span className="text-xs font-medium text-slate-700">Nama Kegiatan *</span>
                <input
                  type="text"
                  required
                  value={evName}
                  onChange={(e) => setEvName(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </label>

              <label className="block space-y-1.5">
                <span className="text-xs font-medium text-slate-700">Nama Panitia *</span>
                <input
                  type="text"
                  required
                  value={evCommittee}
                  onChange={(e) => setEvCommittee(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </label>

              <label className="block space-y-1.5">
                <span className="text-xs font-medium text-slate-700">Target Dana (IDR, Opsional)</span>
                <input
                  type="text"
                  inputMode="numeric"
                  value={evTarget}
                  onChange={(e) => setEvTarget(e.target.value.replace(/[^\d.,]/g, ''))}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm"
                />
              </label>

              <label className="block space-y-1.5">
                <span className="text-xs font-medium text-slate-700">Tanggal Mulai</span>
                <input
                  type="date"
                  value={evStart}
                  onChange={(e) => setEvStart(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </label>

              <label className="block space-y-1.5">
                <span className="text-xs font-medium text-slate-700">Tanggal Selesai</span>
                <input
                  type="date"
                  value={evEnd}
                  onChange={(e) => setEvEnd(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </label>

              <label className="block space-y-1.5 sm:col-span-2">
                <span className="text-xs font-medium text-slate-700">Deskripsi Kegiatan</span>
                <textarea
                  rows={3}
                  value={evDesc}
                  onChange={(e) => setEvDesc(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </label>

              <label className="block space-y-1.5 sm:col-span-2">
                <span className="text-xs font-medium text-slate-700">Informasi Tambahan</span>
                <textarea
                  rows={2}
                  value={evExtra}
                  onChange={(e) => setEvExtra(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </label>
            </div>

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={busyAction}
                className="rounded-lg bg-[#7C2D12] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#9A3412] disabled:opacity-50"
              >
                {busyAction ? 'Menyimpan...' : 'Simpan Pengaturan'}
              </button>
            </div>
          </form>
        )}
      </div>

      {/* Modal Edit Keterangan */}
      {editTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4" role="dialog" aria-modal="true">
          <form
            onSubmit={handleConfirmEdit}
            className="w-full max-w-md glass-card rounded-3xl p-6 shadow-xl space-y-4"
          >
            <div className="flex items-start justify-between">
              <h2 className="text-base font-semibold text-slate-900">
                Edit Keterangan · {editTarget.transactionNumber}
              </h2>
              <button type="button" onClick={() => setEditTarget(null)} className="text-slate-400 hover:text-slate-700">
                <X className="h-5 w-5" />
              </button>
            </div>
            <p className="text-[11px] text-slate-500">
              Perubahan nominal harus melalui fitur <strong>Koreksi</strong> agar jejak audit tetap lengkap.
            </p>
            <label className="block space-y-1">
              <span className="text-xs font-medium text-slate-700">Tanggal</span>
              <input type="date" required value={editDate} onChange={(e) => setEditDate(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
            </label>
            <label className="block space-y-1">
              <span className="text-xs font-medium text-slate-700">Kategori</span>
              <select value={editCat} onChange={(e) => setEditCat(e.target.value)} className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm">
                {(editTarget.transactionType === 'income' ? INCOME_CATEGORIES : EXPENSE_CATEGORIES).map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </label>
            <label className="block space-y-1">
              <span className="text-xs font-medium text-slate-700">Sumber / Penerima</span>
              <input type="text" value={editParty} onChange={(e) => setEditParty(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
            </label>
            <label className="block space-y-1">
              <span className="text-xs font-medium text-slate-700">Metode Pembayaran</span>
              <select value={editMethod} onChange={(e) => setEditMethod(e.target.value)} className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm">
                {PAYMENT_METHODS.map((m) => (
                  <option key={m} value={m}>{m}</option>
                ))}
              </select>
            </label>
            <label className="block space-y-1">
              <span className="text-xs font-medium text-slate-700">Keterangan *</span>
              <textarea required minLength={3} rows={3} value={editDesc} onChange={(e) => setEditDesc(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
            </label>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setEditTarget(null)} className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-medium text-slate-700">
                Batal
              </button>
              <button type="submit" disabled={busyAction} className="rounded-lg bg-[#7C2D12] px-4 py-2 text-xs font-medium text-white">
                {busyAction ? 'Menyimpan...' : 'Simpan Perubahan'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal Pembatalan */}
      {cancelTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4" role="dialog" aria-modal="true">
          <form onSubmit={handleConfirmCancel} className="w-full max-w-md glass-card rounded-3xl p-6 shadow-xl space-y-4">
            <div className="flex items-start justify-between">
              <h2 className="text-base font-semibold text-slate-900">
                Batalkan {cancelTarget.transactionNumber}
              </h2>
              <button type="button" onClick={() => setCancelTarget(null)} className="text-slate-400 hover:text-slate-700">
                <X className="h-5 w-5" />
              </button>
            </div>
            <p className="text-xs text-slate-600">
              Transaksi tidak dihapus permanen. Status diubah menjadi dibatalkan dan saldo disesuaikan atomik di Firestore.
            </p>
            <label className="block space-y-1">
              <span className="text-xs font-medium text-slate-700">Alasan Pembatalan *</span>
              <textarea required minLength={5} rows={3} value={cancelReason} onChange={(e) => setCancelReason(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
            </label>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setCancelTarget(null)} className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-medium text-slate-700">
                Kembali
              </button>
              <button type="submit" disabled={busyAction} className="rounded-lg bg-[#B91C1C] px-4 py-2 text-xs font-medium text-white">
                {busyAction ? 'Memproses...' : 'Konfirmasi Batalkan'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal Koreksi */}
      {correctTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4" role="dialog" aria-modal="true">
          <form onSubmit={handleConfirmCorrect} className="w-full max-w-lg glass-card rounded-3xl p-6 shadow-xl space-y-4 max-h-[92vh] overflow-y-auto">
            <div className="flex items-start justify-between">
              <h2 className="text-base font-semibold text-slate-900">
                Koreksi {correctTarget.transactionNumber}
              </h2>
              <button type="button" onClick={() => setCorrectTarget(null)} className="text-slate-400 hover:text-slate-700">
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="block space-y-1">
                <span className="text-xs font-medium text-slate-700">Tanggal</span>
                <input type="date" required value={correctDate} onChange={(e) => setCorrectDate(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
              </label>
              <label className="block space-y-1">
                <span className="text-xs font-medium text-slate-700">Nominal Baru (IDR)</span>
                <input type="text" inputMode="numeric" required value={correctAmount} onChange={(e) => setCorrectAmount(e.target.value.replace(/[^\d.,]/g, ''))} className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm" />
              </label>
              <label className="block space-y-1">
                <span className="text-xs font-medium text-slate-700">Kategori</span>
                <select value={correctCat} onChange={(e) => setCorrectCat(e.target.value)} className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm">
                  {(correctTarget.transactionType === 'income' ? INCOME_CATEGORIES : EXPENSE_CATEGORIES).map((c) => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </select>
              </label>
              <label className="block space-y-1">
                <span className="text-xs font-medium text-slate-700">Metode</span>
                <select value={correctMethod} onChange={(e) => setCorrectMethod(e.target.value)} className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm">
                  {PAYMENT_METHODS.map((m) => (
                    <option key={m} value={m}>{m}</option>
                  ))}
                </select>
              </label>
              <label className="block space-y-1 sm:col-span-2">
                <span className="text-xs font-medium text-slate-700">Keterangan Baru</span>
                <input type="text" required value={correctDesc} onChange={(e) => setCorrectDesc(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
              </label>
              <label className="block space-y-1 sm:col-span-2">
                <span className="text-xs font-medium text-slate-700">Status Publikasi</span>
                <select value={correctPub} onChange={(e) => setCorrectPub(e.target.value as 'draft' | 'published')} className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm">
                  <option value="published">Publikasikan</option>
                  <option value="draft">Sembunyikan (Draf)</option>
                </select>
              </label>
              <label className="block space-y-1 sm:col-span-2">
                <span className="text-xs font-medium text-slate-700">Alasan Koreksi *</span>
                <textarea required minLength={5} rows={2} value={correctReason} onChange={(e) => setCorrectReason(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
              </label>
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setCorrectTarget(null)} className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-medium text-slate-700">
                Batal
              </button>
              <button type="submit" disabled={busyAction} className="rounded-lg bg-[#7C2D12] px-4 py-2 text-xs font-medium text-white">
                {busyAction ? 'Menyimpan...' : 'Simpan Koreksi'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal Ganti Kata Sandi */}
      {pwModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4" role="dialog" aria-modal="true">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              setActionError(null);
              if (pwNew !== pwConfirm) { setActionError('Kata sandi baru dan konfirmasi tidak sama.'); return; }
              setBusyAction(true);
              try {
                await onChangePassword(pwCurrent, pwNew);
                setPwModalOpen(false);
                setActionNotice('Kata sandi berhasil diganti. Gunakan kata sandi baru pada login berikutnya.');
              } catch (err) {
                setActionError(err instanceof Error ? err.message : 'Gagal mengganti kata sandi.');
              } finally { setBusyAction(false); }
            }}
            className="w-full max-w-md glass-card rounded-3xl p-6 shadow-xl space-y-4"
          >
            <div className="flex items-start justify-between">
              <h2 className="text-base font-bold text-slate-900">Ganti Kata Sandi</h2>
              <button type="button" onClick={() => setPwModalOpen(false)} className="text-slate-400 hover:text-slate-700" aria-label="Tutup">
                <X className="h-5 w-5" />
              </button>
            </div>
            <label className="block space-y-1">
              <span className="text-xs font-medium text-slate-700">Kata Sandi Saat Ini</span>
              <input type="password" required autoComplete="current-password" value={pwCurrent} onChange={(e) => setPwCurrent(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
            </label>
            <label className="block space-y-1">
              <span className="text-xs font-medium text-slate-700">Kata Sandi Baru</span>
              <input type="password" required minLength={6} autoComplete="new-password" value={pwNew} onChange={(e) => setPwNew(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
            </label>
            <label className="block space-y-1">
              <span className="text-xs font-medium text-slate-700">Ulangi Kata Sandi Baru</span>
              <input type="password" required minLength={6} autoComplete="new-password" value={pwConfirm} onChange={(e) => setPwConfirm(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
            </label>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setPwModalOpen(false)} className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-medium text-slate-700">Batal</button>
              <button type="submit" disabled={busyAction} className="rounded-lg bg-[#7C2D12] px-4 py-2 text-xs font-bold text-white">
                {busyAction ? 'Menyimpan...' : 'Simpan Kata Sandi Baru'}
              </button>
            </div>
          </form>
        </div>
      )}

      <EvidenceViewerModal transaction={evidenceTarget} onClose={() => setEvidenceTarget(null)} />
    </div>
  );
}
