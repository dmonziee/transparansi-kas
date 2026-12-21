import { useEffect, useState } from 'react';
import { CheckCircle2, FileUp, ShieldAlert, X } from 'lucide-react';
import type { CreateTransactionInput } from '../lib/firestoreService.ts';
import { formatIDR, getJakartaToday, parseStrictIDR } from '../shared/ledger.ts';
import {
  EXPENSE_CATEGORIES,
  INCOME_CATEGORIES,
  PAYMENT_METHODS,
  type TransactionType,
} from '../shared/types.ts';
import { EvidenceRedactorModal } from './EvidenceRedactorModal.tsx';

interface TransactionFormProps {
  type: TransactionType;
  onSubmit: (values: CreateTransactionInput) => Promise<void>;
  disabled?: boolean;
}

function makeKey(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `key-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export function TransactionForm({ type, onSubmit, disabled = false }: TransactionFormProps) {
  const categories = type === 'income' ? INCOME_CATEGORIES : EXPENSE_CATEGORIES;

  const [date, setDate] = useState(getJakartaToday());
  const [party, setParty] = useState('');
  const [category, setCategory] = useState<string>(categories[0]);
  const [description, setDescription] = useState('');
  const [amountInput, setAmountInput] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<string>(PAYMENT_METHODS[0]);
  const [pubStatus, setPubStatus] = useState<'draft' | 'published'>('published');
  const [idempotencyKey, setIdempotencyKey] = useState<string>(makeKey);
  const [evidenceFile, setEvidenceFile] = useState<File | null>(null);
  const [evidenceRedacted, setEvidenceRedacted] = useState(false);
  const [evidenceApproved, setEvidenceApproved] = useState(false);
  const [redactorTarget, setRedactorTarget] = useState<File | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  useEffect(() => {
    setCategory(categories[0]);
    setError(null);
    setSuccessMsg(null);
  }, [type, categories]);

  const parsedAmount = parseStrictIDR(amountInput);
  const isImageEvidence =
    evidenceFile && ['image/jpeg', 'image/png', 'image/webp'].includes(evidenceFile.type);

  const handleFilePick = (e: React.ChangeEvent<HTMLInputElement>) => {
    const picked = e.target.files?.[0];
    if (!picked) return;
    if (picked.size > 5 * 1024 * 1024) {
      setError('Ukuran berkas bukti maksimal 5 MB.');
      e.target.value = '';
      return;
    }
    const allowed = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'];
    if (!allowed.includes(picked.type)) {
      setError('Format bukti harus JPG, PNG, WebP, atau PDF.');
      e.target.value = '';
      return;
    }
    setError(null);
    setEvidenceFile(picked);
    setEvidenceRedacted(false);
    setEvidenceApproved(false);
    e.target.value = '';
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting || disabled) return;

    setError(null);
    setSuccessMsg(null);

    if (!parsedAmount) {
      setError('Masukkan nominal rupiah bulat yang valid (lebih dari Rp0).');
      return;
    }
    if (description.trim().length < 3) {
      setError('Keterangan transaksi minimal 3 karakter.');
      return;
    }

    setSubmitting(true);
    try {
      await onSubmit({
        transactionDate: date,
        transactionType: type,
        category,
        description: description.trim(),
        sourceOrRecipient: party.trim(),
        amount: parsedAmount,
        paymentMethod,
        publicationStatus: pubStatus,
        idempotencyKey,
        evidenceFile,
        evidenceRedacted,
        evidenceApproved: Boolean(evidenceFile && evidenceApproved),
      });

      setParty('');
      setDescription('');
      setAmountInput('');
      setEvidenceFile(null);
      setEvidenceRedacted(false);
      setEvidenceApproved(false);
      setIdempotencyKey(makeKey());
      setSuccessMsg(
        type === 'income'
          ? `Pemasukan ${formatIDR(parsedAmount, true)} tersimpan atomik ke Firestore.`
          : `Pengeluaran -${formatIDR(parsedAmount)} tersimpan atomik ke Firestore.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menyimpan transaksi ke Firestore.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <form
      onSubmit={handleSubmit}
      className="rounded-xl border border-slate-200 bg-white p-6 space-y-5"
    >
      <div className="border-b border-slate-100 pb-4">
        <h2 className="text-lg font-semibold text-slate-900">
          {type === 'income' ? 'Tambah Pemasukan' : 'Tambah Pengeluaran'}
        </h2>
        <p className="mt-1 text-xs text-slate-500">
          {type === 'income'
            ? 'Diproses melalui transaksi atomik Cloud Firestore untuk menambah saldo secara konsisten.'
            : 'Diproses melalui transaksi atomik Cloud Firestore untuk mengurangi saldo secara konsisten.'}
        </p>
      </div>

      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-2.5 text-xs font-medium text-red-800">
          {error}
        </div>
      )}
      {successMsg && (
        <div className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-medium text-[#14532D]">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{successMsg}</span>
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <label className="block space-y-1.5">
          <span className="text-xs font-medium text-slate-700">
            Tanggal {type === 'income' ? 'Pemasukan' : 'Pengeluaran'} *
          </span>
          <input
            type="date"
            required
            value={date}
            onChange={(e) => setDate(e.target.value)}
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-[#14532D] focus:outline-none focus:ring-2 focus:ring-[#14532D]/15"
          />
        </label>

        <label className="block space-y-1.5">
          <span className="text-xs font-medium text-slate-700">
            {type === 'income' ? 'Kategori Pemasukan' : 'Kategori Pengeluaran'} *
          </span>
          <select
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-[#14532D] focus:outline-none focus:ring-2 focus:ring-[#14532D]/15"
          >
            {categories.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </label>

        <label className="block space-y-1.5">
          <span className="text-xs font-medium text-slate-700">Nominal (Rupiah bulat) *</span>
          <input
            type="text"
            inputMode="numeric"
            required
            placeholder="Contoh: 1000000"
            value={amountInput}
            onChange={(e) => setAmountInput(e.target.value.replace(/[^\d.,]/g, ''))}
            className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm text-slate-900 focus:border-[#14532D] focus:outline-none focus:ring-2 focus:ring-[#14532D]/15"
          />
          {parsedAmount !== null && (
            <p
              className={`font-mono text-xs font-semibold tabular-nums ${
                type === 'income' ? 'text-[#15803D]' : 'text-[#B91C1C]'
              }`}
            >
              Terbaca: {type === 'income' ? formatIDR(parsedAmount, true) : `-${formatIDR(parsedAmount)}`}
            </p>
          )}
        </label>

        <label className="block space-y-1.5">
          <span className="text-xs font-medium text-slate-700">
            Metode {type === 'income' ? 'Penerimaan' : 'Pembayaran'} *
          </span>
          <select
            value={paymentMethod}
            onChange={(e) => setPaymentMethod(e.target.value)}
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-[#14532D] focus:outline-none focus:ring-2 focus:ring-[#14532D]/15"
          >
            {PAYMENT_METHODS.map((m) => (
              <option key={m} value={m}>
                {m}
              </option>
            ))}
          </select>
        </label>

        <label className="block space-y-1.5 sm:col-span-2">
          <span className="text-xs font-medium text-slate-700">
            {type === 'income'
              ? 'Sumber Dana / Penyumbang (Opsional)'
              : 'Penerima / Penyedia (Opsional)'}
          </span>
          <input
            type="text"
            maxLength={160}
            value={party}
            onChange={(e) => setParty(e.target.value)}
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-[#14532D] focus:outline-none focus:ring-2 focus:ring-[#14532D]/15"
          />
        </label>

        <label className="block space-y-1.5 sm:col-span-2">
          <span className="text-xs font-medium text-slate-700">Keterangan Transaksi *</span>
          <textarea
            required
            rows={3}
            maxLength={500}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-[#14532D] focus:outline-none focus:ring-2 focus:ring-[#14532D]/15"
          />
        </label>
      </div>

      {/* Upload Bukti ke Firebase Storage + Penyamaran */}
      <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="text-xs font-semibold text-slate-900">
              Bukti Transaksi (Firebase Storage — JPG, PNG, WebP, PDF maks. 5 MB)
            </p>
            <p className="text-[11px] text-slate-500">
              Periksa dan samarkan nomor rekening lengkap, nomor telepon, atau alamat pribadi sebelum menyetujui publikasi.
            </p>
          </div>
          <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-800 hover:bg-slate-100 whitespace-nowrap">
            <FileUp className="h-3.5 w-3.5 text-[#14532D]" />
            Pilih Berkas
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp,application/pdf"
              onChange={handleFilePick}
              className="hidden"
            />
          </label>
        </div>

        {evidenceFile && (
          <div className="space-y-3 rounded-lg border border-slate-200 bg-white p-3 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="truncate font-medium text-slate-900">{evidenceFile.name}</p>
                <p className="text-[11px] text-slate-500">
                  {(evidenceFile.size / 1024).toFixed(1)} KB
                  {evidenceRedacted ? ' · Sudah disamarkan' : ' · Belum disamarkan'}
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {isImageEvidence && (
                  <button
                    type="button"
                    onClick={() => setRedactorTarget(evidenceFile)}
                    className="inline-flex items-center gap-1 rounded-md border border-amber-300 bg-amber-50 px-2.5 py-1 text-xs font-medium text-amber-900 hover:bg-amber-100"
                  >
                    <ShieldAlert className="h-3.5 w-3.5" />
                    Samarkan Data Sensitif
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setEvidenceFile(null);
                    setEvidenceRedacted(false);
                    setEvidenceApproved(false);
                  }}
                  className="rounded-md p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                  aria-label="Hapus lampiran"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            <label className="flex items-start gap-2 border-t border-slate-100 pt-2.5 text-[11px] text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={evidenceApproved}
                onChange={(e) => setEvidenceApproved(e.target.checked)}
                className="mt-0.5 rounded border-slate-300 accent-[#14532D]"
              />
              <span>
                Saya sudah memeriksa bukti ini, memastikan data pribadi (nomor rekening lengkap, telepon, alamat) aman/disamarkan, dan <strong>menyetujui bukti ditampilkan ke publik</strong>.
              </span>
            </label>
          </div>
        )}
      </div>

      <div className="flex flex-col gap-4 border-t border-slate-100 pt-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-1">
          <span className="text-xs font-medium text-slate-700">Status Publikasi</span>
          <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1">
            <button
              type="button"
              onClick={() => setPubStatus('published')}
              className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                pubStatus === 'published'
                  ? 'bg-white text-[#14532D] shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Publikasikan
            </button>
            <button
              type="button"
              onClick={() => setPubStatus('draft')}
              className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                pubStatus === 'draft'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Sembunyikan (Draf)
            </button>
          </div>
        </div>

        <button
          type="submit"
          disabled={submitting || disabled}
          className={`rounded-lg px-5 py-2.5 text-sm font-semibold text-white transition-colors disabled:opacity-50 whitespace-nowrap ${
            type === 'income'
              ? 'bg-[#14532D] hover:bg-[#166534]'
              : 'bg-[#B91C1C] hover:bg-red-800'
          }`}
        >
          {submitting
            ? 'Menyimpan...'
            : type === 'income'
              ? 'Simpan Pemasukan'
              : 'Simpan Pengeluaran'}
        </button>
      </div>

      <EvidenceRedactorModal
        file={redactorTarget}
        onCancel={() => setRedactorTarget(null)}
        onSaveRedacted={(cleanFile) => {
          setEvidenceFile(cleanFile);
          setEvidenceRedacted(true);
          setRedactorTarget(null);
        }}
      />
    </form>
  );
}
