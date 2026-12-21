import { useEffect, useState } from 'react';
import { ExternalLink, RotateCw, ShieldCheck, X, ZoomIn, ZoomOut } from 'lucide-react';
import { formatDateID, formatSignedIDR } from '../shared/ledger.ts';
import type { TransactionWithBalance } from '../shared/types.ts';

interface EvidenceViewerModalProps {
  transaction: TransactionWithBalance | null;
  onClose: () => void;
}

export function EvidenceViewerModal({ transaction, onClose }: EvidenceViewerModalProps) {
  const [zoom, setZoom] = useState(1);
  const [rotation, setRotation] = useState(0);

  useEffect(() => {
    setZoom(1);
    setRotation(0);
  }, [transaction]);

  if (!transaction) return null;

  const url = transaction.evidenceUrl;
  const isPdf = transaction.evidenceMimeType === 'application/pdf';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-3 sm:p-6 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="evidence-modal-title"
    >
      <div className="flex max-h-[94vh] w-full max-w-4xl flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xl">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 py-3.5">
          <div className="min-w-0">
            <h2 id="evidence-modal-title" className="truncate text-base font-semibold text-slate-900">
              Bukti Transaksi · <span className="font-mono">{transaction.transactionNumber}</span>
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              {formatDateID(transaction.transactionDate)} · {transaction.category} ·{' '}
              <span
                className={`font-mono font-semibold ${
                  transaction.transactionType === 'income' ? 'text-[#B45309]' : 'text-[#B91C1C]'
                }`}
              >
                {formatSignedIDR(transaction.transactionType, transaction.amount)}
              </span>
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
            aria-label="Tutup penampil bukti"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-slate-50 px-5 py-2.5">
          <div className="flex items-center gap-2 text-xs text-slate-600">
            <ShieldCheck className="h-4 w-4 shrink-0 text-[#7C2D12]" />
            <span>
              {transaction.evidenceRedacted
                ? 'Informasi sensitif telah disamarkan sebelum dipublikasikan.'
                : 'Bukti transaksi telah diperiksa panitia sebelum ditampilkan.'}
            </span>
          </div>

          <div className="flex items-center gap-1.5">
            {!isPdf && (
              <>
                <button
                  type="button"
                  onClick={() => setZoom((z) => Math.max(0.5, Number((z - 0.25).toFixed(2))))}
                  className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-300 bg-white text-slate-700 hover:bg-slate-100"
                  aria-label="Perkecil"
                >
                  <ZoomOut className="h-4 w-4" />
                </button>
                <span className="min-w-12 text-center font-mono text-xs font-medium text-slate-700 tabular-nums">
                  {Math.round(zoom * 100)}%
                </span>
                <button
                  type="button"
                  onClick={() => setZoom((z) => Math.min(3, Number((z + 0.25).toFixed(2))))}
                  className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-300 bg-white text-slate-700 hover:bg-slate-100"
                  aria-label="Perbesar"
                >
                  <ZoomIn className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setRotation((r) => (r + 90) % 360)}
                  className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-300 bg-white text-slate-700 hover:bg-slate-100"
                  aria-label="Putar 90 derajat"
                >
                  <RotateCw className="h-4 w-4" />
                </button>
              </>
            )}
            {url && (
              <a
                href={url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-medium text-slate-700 hover:bg-slate-100 whitespace-nowrap"
              >
                <ExternalLink className="h-3.5 w-3.5" />
                Buka File
              </a>
            )}
          </div>
        </div>

        <div className="flex min-h-[360px] flex-1 items-center justify-center overflow-auto bg-slate-100 p-4">
          {!url ? (
            <p className="text-sm text-slate-500">Berkas bukti tidak tersedia untuk transaksi ini.</p>
          ) : isPdf ? (
            <iframe
              src={url}
              title={`PDF Bukti ${transaction.transactionNumber}`}
              className="h-[68vh] w-full rounded-lg border border-slate-300 bg-white"
            />
          ) : (
            <div className="flex items-center justify-center overflow-auto p-2">
              <img
                src={url}
                alt={`Bukti transaksi ${transaction.transactionNumber} - ${transaction.description}`}
                referrerPolicy="no-referrer"
                className="max-h-[65vh] rounded-md shadow-sm transition-transform duration-150"
                style={{
                  transform: `scale(${zoom}) rotate(${rotation}deg)`,
                  transformOrigin: 'center center',
                }}
              />
            </div>
          )}
        </div>

        <div className="border-t border-slate-200 bg-white px-5 py-3 text-xs text-slate-600">
          <span className="font-medium text-slate-900">Keterangan:</span> {transaction.description}
          {transaction.sourceOrRecipient ? ` · Pihak terkait: ${transaction.sourceOrRecipient}` : ''}
        </div>
      </div>
    </div>
  );
}
