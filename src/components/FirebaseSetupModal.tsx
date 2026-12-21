import { useState } from 'react';
import { Check, Copy, Flame, X } from 'lucide-react';
import type { FirebaseConnectionStatus } from '../shared/types.ts';

interface FirebaseSetupModalProps {
  open: boolean;
  status: FirebaseConnectionStatus;
  onClose: () => void;
}

const ENV_TEMPLATE = `VITE_FIREBASE_API_KEY=isi_dari_firebase_config
VITE_FIREBASE_AUTH_DOMAIN=nama-proyek.firebaseapp.com
VITE_FIREBASE_PROJECT_ID=nama-proyek
VITE_FIREBASE_STORAGE_BUCKET=nama-proyek.firebasestorage.app
VITE_FIREBASE_MESSAGING_SENDER_ID=1234567890
VITE_FIREBASE_APP_ID=1:1234567890:web:abcdef
VITE_FIREBASE_DATABASE_ID=
VITE_ADMIN_EMAIL=admin@organisasi.id`;

export function FirebaseSetupModal({ open, status, onClose }: FirebaseSetupModalProps) {
  const [copied, setCopied] = useState(false);

  if (!open) return null;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(ENV_TEMPLATE);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // ignore clipboard restriction
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="fb-setup-title"
    >
      <div className="flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl">
        <div className="flex items-start justify-between gap-4 border-b border-slate-200 px-6 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-[#F0F7F2] text-[#14532D]">
              <Flame className="h-5 w-5" />
            </div>
            <div>
              <h2 id="fb-setup-title" className="text-lg font-semibold text-slate-900">
                Panduan Konfigurasi Firebase & Vercel
              </h2>
              <p className="text-xs text-slate-500">
                {status.connected
                  ? `Terhubung ke Cloud Firestore (${status.projectId}).`
                  : 'Aplikasi belum menganggap Firebase terhubung sebelum variabel lingkungan & pengujian berhasil.'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-2 text-slate-500 hover:bg-slate-100"
            aria-label="Tutup panduan"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="overflow-y-auto px-6 py-5 space-y-5 text-sm text-slate-700">
          {!status.configured && status.missingEnv.length > 0 && (
            <div className="rounded-lg border border-amber-300 bg-amber-50 p-3.5 text-xs text-amber-950">
              <p className="font-semibold">Variabel lingkungan yang belum diisi:</p>
              <p className="mt-1 font-mono">{status.missingEnv.join(', ')}</p>
            </div>
          )}

          <ol className="list-decimal space-y-2.5 pl-5 text-xs leading-relaxed">
            <li>
              Buat proyek di <strong className="text-slate-900">Firebase Console</strong> lalu aktifkan{' '}
              <strong>Cloud Firestore</strong>, <strong>Firebase Authentication (Email/Password)</strong>, dan{' '}
              <strong>Firebase Storage</strong>.
            </li>
            <li>
              Buat <strong>satu akun admin</strong> di <em>Authentication → Users</em>, salin <strong>UID</strong>-nya, lalu buat dokumen Firestore di{' '}
              <code className="font-mono text-[#14532D]">/transparansi_admins/&#123;UID&#125;</code> dengan field{' '}
              <code className="font-mono">uid, email, fullName, role: &quot;admin&quot;, createdAt</code>.
              Seluruh koleksi aplikasi ini memakai prefiks <code className="font-mono text-[#14532D]">transparansi_</code> (<code className="font-mono">transparansi_transactions</code>, <code className="font-mono">transparansi_admins</code>, <code className="font-mono">transparansi_audit_logs</code>, <code className="font-mono">transparansi_event_settings</code>, <code className="font-mono">transparansi_summary</code>, <code className="font-mono">transparansi_idempotency_keys</code>).
            </li>
            <li>
              Deploy aturan keamanan yang sudah tersedia di proyek:
              <code className="mt-1 block rounded bg-slate-900 px-3 py-2 font-mono text-[11px] text-slate-100">
                firebase deploy --only firestore:rules,firestore:indexes,storage
              </code>
            </li>
            <li>
              Tambahkan variabel berikut ke file <code className="font-mono">.env</code> lokal dan ke{' '}
              <strong>Vercel Project Settings → Environment Variables</strong> untuk domain{' '}
              <strong className="text-slate-900">transparansi-kas.vercel.app</strong>.
            </li>
            <li>
              Tambahkan <code className="font-mono text-[#14532D]">transparansi-kas.vercel.app</code> ke{' '}
              <strong>Firebase Console → Authentication → Settings → Authorized domains</strong>.
            </li>
          </ol>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-900">
                Template Environment Variables (.env / Vercel)
              </span>
              <button
                type="button"
                onClick={handleCopy}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                {copied ? <Check className="h-3.5 w-3.5 text-[#15803D]" /> : <Copy className="h-3.5 w-3.5" />}
                {copied ? 'Tersalin' : 'Salin'}
              </button>
            </div>
            <pre className="overflow-x-auto rounded-lg bg-slate-950 p-4 font-mono text-[11px] leading-relaxed text-slate-100">
              {ENV_TEMPLATE}
            </pre>
            <p className="text-[11px] text-slate-500">
              Penting: Jangan pernah menaruh password admin, service account key, atau private key pada variabel <code className="font-mono">VITE_*</code>.
            </p>
          </div>
        </div>

        <div className="flex items-center justify-between border-t border-slate-200 bg-slate-50 px-6 py-3.5">
          <span className="text-xs text-slate-500">
            Panduan lengkap tersedia di berkas <code className="font-mono">DEPLOYMENT.md</code>
          </span>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg bg-[#14532D] px-4 py-2 text-xs font-medium text-white hover:bg-[#166534]"
          >
            Tutup
          </button>
        </div>
      </div>
    </div>
  );
}
