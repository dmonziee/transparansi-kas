import { onAuthStateChanged } from 'firebase/auth';
import { useCallback, useEffect, useState } from 'react';
import { AdminPanel } from './components/AdminPanel.tsx';
import { FirebaseSetupModal } from './components/FirebaseSetupModal.tsx';
import { PublicDashboard } from './components/PublicDashboard.tsx';
import {
  auth,
  firebaseProjectId,
  isFirebaseConfigured,
  missingFirebaseEnvVars,
  testFirestoreConnection,
} from './lib/firebase.ts';
import {
  callCloudRecomputeBalances,
  cancelTransactionAtomic,
  correctTransactionAtomic,
  createTransactionAtomic,
  fetchAdminFirestoreData,
  fetchPublicFirestoreData,
  loginAdminWithFirebase,
  logoutAdminFirebase,
  saveEventSettingsToFirestore,
  updateTransactionDetailsAtomic,
  updateTransactionPublicationAtomic,
  verifyAdminDocument,
  type CreateTransactionInput,
} from './lib/firestoreService.ts';
import { EMPTY_SUMMARY } from './shared/ledger.ts';
import type {
  AdminSession,
  AuditLogRecord,
  EventSettings,
  FirebaseConnectionStatus,
  LedgerSummary,
  PublicationStatus,
  TransactionRecord,
} from './shared/types.ts';

export default function App() {
  const [view, setView] = useState<'public' | 'admin'>('public');
  const [setupOpen, setSetupOpen] = useState(false);

  const [fbStatus, setFbStatus] = useState<FirebaseConnectionStatus>({
    configured: isFirebaseConfigured,
    connected: false,
    missingEnv: missingFirebaseEnvVars,
    projectId: firebaseProjectId,
    message: isFirebaseConfigured
      ? 'Memeriksa koneksi ke Cloud Firestore...'
      : 'Konfigurasi Firebase belum tersedia. Isi environment variables VITE_FIREBASE_* terlebih dahulu.',
  });

  const [publicSummary, setPublicSummary] = useState<LedgerSummary>({ ...EMPTY_SUMMARY });
  const [publicTx, setPublicTx] = useState<TransactionRecord[]>([]);
  const [publicSettings, setPublicSettings] = useState<EventSettings | null>(null);

  const [adminSummary, setAdminSummary] = useState<LedgerSummary>({ ...EMPTY_SUMMARY });
  const [adminTx, setAdminTx] = useState<TransactionRecord[]>([]);
  const [adminAudit, setAdminAudit] = useState<AuditLogRecord[]>([]);
  const [adminSettings, setAdminSettings] = useState<EventSettings | null>(null);

  const [session, setSession] = useState<AdminSession | null>(null);
  const [loading, setLoading] = useState(isFirebaseConfigured);
  const [error, setError] = useState<string | null>(null);

  const loadPublic = useCallback(async () => {
    if (!isFirebaseConfigured) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const conn = await testFirestoreConnection();
      setFbStatus({
        configured: true,
        connected: conn.connected,
        missingEnv: [],
        projectId: firebaseProjectId,
        message: conn.message,
      });

      if (!conn.connected) {
        setLoading(false);
        return;
      }

      const data = await fetchPublicFirestoreData();
      setPublicSummary(data.summary);
      setPublicTx(data.transactions);
      setPublicSettings(data.settings);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memuat data transparansi dari Firestore.');
    } finally {
      setLoading(false);
    }
  }, []);

  const loadAdmin = useCallback(async () => {
    if (!isFirebaseConfigured) return;
    const data = await fetchAdminFirestoreData();
    setAdminSummary(data.adminSummary);
    setPublicSummary(data.publicSummary);
    setAdminTx(data.transactions);
    setAdminAudit(data.auditLogs);
    setAdminSettings(data.settings);
    setPublicSettings(data.settings);
  }, []);

  useEffect(() => {
    void loadPublic();
  }, [loadPublic]);

  useEffect(() => {
    if (!auth) return;
    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      if (!user) {
        setSession(null);
        return;
      }
      try {
        const verified = await verifyAdminDocument(user.uid);
        if (verified) {
          setSession(verified);
          await loadAdmin();
        } else {
          setSession(null);
        }
      } catch {
        setSession(null);
      }
    });
    return unsubscribe;
  }, [loadAdmin]);

  const handleLogin = async (email: string, password: string) => {
    const adminSess = await loginAdminWithFirebase(email, password);
    setSession(adminSess);
    await loadAdmin();
  };

  const handleLogout = async () => {
    await logoutAdminFirebase();
    setSession(null);
    setAdminTx([]);
    setAdminAudit([]);
    setView('public');
  };

  const handleCreateTransaction = async (input: CreateTransactionInput) => {
    if (!session) throw new Error('Login administrator diperlukan.');
    await createTransactionAtomic(session, input);
    await Promise.all([loadAdmin(), loadPublic()]);
  };

  const handleEditDetails = async (
    txId: string,
    updates: {
      description: string;
      category: string;
      sourceOrRecipient: string;
      paymentMethod: string;
      transactionDate: string;
    }
  ) => {
    if (!session) throw new Error('Login administrator diperlukan.');
    await updateTransactionDetailsAtomic(session, txId, updates);
    await Promise.all([loadAdmin(), loadPublic()]);
  };

  const handleUpdatePublication = async (
    txId: string,
    status: PublicationStatus,
    evidenceApproved?: boolean
  ) => {
    if (!session) throw new Error('Login administrator diperlukan.');
    await updateTransactionPublicationAtomic(session, txId, status, evidenceApproved);
    await Promise.all([loadAdmin(), loadPublic()]);
  };

  const handleCancelTransaction = async (txId: string, reason: string) => {
    if (!session) throw new Error('Login administrator diperlukan.');
    await cancelTransactionAtomic(session, txId, reason);
    await Promise.all([loadAdmin(), loadPublic()]);
  };

  const handleCorrectTransaction = async (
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
  ) => {
    if (!session) throw new Error('Login administrator diperlukan.');
    await correctTransactionAtomic(session, txId, reason, replacement);
    await Promise.all([loadAdmin(), loadPublic()]);
  };

  const handleSaveSettings = async (payload: {
    eventName: string;
    eventDescription: string;
    committeeName: string;
    eventStartDate: string | null;
    eventEndDate: string | null;
    fundraisingTarget: number | null;
    additionalInfo: string;
  }) => {
    if (!session) throw new Error('Login administrator diperlukan.');
    await saveEventSettingsToFirestore(session, payload);
    await Promise.all([loadAdmin(), loadPublic()]);
  };

  const handleRecomputeBalances = async () => {
    await callCloudRecomputeBalances();
    await Promise.all([loadAdmin(), loadPublic()]);
  };

  const navigateSection = (sectionId: string) => {
    setView('public');
    setTimeout(() => {
      document.getElementById(sectionId)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 50);
  };

  return (
    <div className="flex min-h-screen flex-col bg-[#F8FAF8] text-slate-900">
      <header className="no-print sticky top-0 z-40 border-b border-slate-200 bg-white/95 backdrop-blur-sm">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-8 px-4 sm:px-6 lg:px-8">
          <button
            type="button"
            onClick={() => {
              setView('public');
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            className="text-base font-bold tracking-tight text-[#14532D] whitespace-nowrap shrink-0 sm:text-lg"
          >
            TRANSPARANSI KAS
          </button>

          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600">
            <button
              type="button"
              onClick={() => navigateSection('ringkasan')}
              className="hover:text-[#14532D] transition-colors whitespace-nowrap shrink-0"
            >
              Ringkasan
            </button>
            <button
              type="button"
              onClick={() => navigateSection('transaksi')}
              className="hover:text-[#14532D] transition-colors whitespace-nowrap shrink-0"
            >
              Transaksi
            </button>
            <button
              type="button"
              onClick={() => navigateSection('laporan')}
              className="hover:text-[#14532D] transition-colors whitespace-nowrap shrink-0"
            >
              Laporan
            </button>
            <button
              type="button"
              onClick={() => navigateSection('kegiatan')}
              className="hover:text-[#14532D] transition-colors whitespace-nowrap shrink-0"
            >
              Kegiatan
            </button>
          </nav>

          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => setView((v) => (v === 'public' ? 'admin' : 'public'))}
              className="rounded-lg bg-[#14532D] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#166534] whitespace-nowrap shrink-0"
            >
              {view === 'admin' ? 'Halaman Publik' : 'Panel Admin'}
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1">
        {view === 'public' ? (
          <PublicDashboard
            fbStatus={fbStatus}
            summary={publicSummary}
            transactions={publicTx}
            settings={publicSettings}
            loading={loading}
            error={error}
            onOpenSetup={() => setSetupOpen(true)}
          />
        ) : (
          <AdminPanel
            fbStatus={fbStatus}
            session={session}
            publicSummary={publicSummary}
            adminSummary={adminSummary}
            transactions={adminTx}
            auditLogs={adminAudit}
            settings={adminSettings}
            onLogin={handleLogin}
            onLogout={handleLogout}
            onCreateTransaction={handleCreateTransaction}
            onEditDetails={handleEditDetails}
            onUpdatePublication={handleUpdatePublication}
            onCancelTransaction={handleCancelTransaction}
            onCorrectTransaction={handleCorrectTransaction}
            onSaveSettings={handleSaveSettings}
            onRecomputeBalances={handleRecomputeBalances}
            onOpenSetup={() => setSetupOpen(true)}
          />
        )}
      </main>

      <footer className="no-print border-t border-slate-200 bg-white">
        <div className="mx-auto flex max-w-7xl flex-col items-center justify-between gap-2 px-4 py-5 text-xs text-slate-500 sm:flex-row sm:px-6 lg:px-8">
          <p>TRANSPARANSI KAS · transparansi-kas.vercel.app</p>
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setSetupOpen(true)}
              className="hover:text-[#14532D] transition-colors"
            >
              Konfigurasi Firebase & Vercel
            </button>
            <span aria-hidden="true">·</span>
            <span>Zona Waktu Asia/Jakarta (WIB)</span>
          </div>
        </div>
      </footer>

      <FirebaseSetupModal
        open={setupOpen}
        status={fbStatus}
        onClose={() => setSetupOpen(false)}
      />
    </div>
  );
}
