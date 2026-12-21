import { useEffect, useRef, useState } from 'react';
import { Check, Eraser, ShieldAlert, Undo2, X } from 'lucide-react';

interface RedactionBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

interface EvidenceRedactorModalProps {
  file: File | null;
  onCancel: () => void;
  onSaveRedacted: (redactedFile: File) => void;
}

export function EvidenceRedactorModal({
  file,
  onCancel,
  onSaveRedacted,
}: EvidenceRedactorModalProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);
  const [boxes, setBoxes] = useState<RedactionBox[]>([]);
  const [draftBox, setDraftBox] = useState<RedactionBox | null>(null);
  const [startPt, setStartPt] = useState<{ x: number; y: number } | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    setBoxes([]);
    setDraftBox(null);
    setReady(false);
    if (!file) return;

    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      imgRef.current = img;
      setReady(true);
    };
    img.src = url;
    return () => {
      URL.revokeObjectURL(url);
    };
  }, [file]);

  useEffect(() => {
    if (!ready || !canvasRef.current || !imgRef.current) return;
    const canvas = canvasRef.current;
    const img = imgRef.current;

    // Skala maksimum agar nyaman diedit namun resolusi tetap tajam
    const maxW = 1200;
    const scale = img.naturalWidth > maxW ? maxW / img.naturalWidth : 1;
    const cw = Math.round(img.naturalWidth * scale);
    const ch = Math.round(img.naturalHeight * scale);
    if (canvas.width !== cw || canvas.height !== ch) {
      canvas.width = cw;
      canvas.height = ch;
    }

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.clearRect(0, 0, cw, ch);
    ctx.drawImage(img, 0, 0, cw, ch);

    // Gambar kotak penyamaran permanen
    ctx.fillStyle = '#0F172A';
    for (const b of boxes) {
      ctx.fillRect(b.x, b.y, b.w, b.h);
    }

    if (draftBox) {
      ctx.fillStyle = 'rgba(15, 23, 42, 0.72)';
      ctx.fillRect(draftBox.x, draftBox.y, draftBox.w, draftBox.h);
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = 2;
      ctx.strokeRect(draftBox.x, draftBox.y, draftBox.w, draftBox.h);
    }
  }, [ready, boxes, draftBox]);

  if (!file) return null;

  const getCanvasPoint = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current!;
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / rect.width;
    const scaleY = canvas.height / rect.height;
    return {
      x: (e.clientX - rect.left) * scaleX,
      y: (e.clientY - rect.top) * scaleY,
    };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    const pt = getCanvasPoint(e);
    setStartPt(pt);
    setDraftBox({ x: pt.x, y: pt.y, w: 0, h: 0 });
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!startPt) return;
    const pt = getCanvasPoint(e);
    setDraftBox({
      x: Math.min(startPt.x, pt.x),
      y: Math.min(startPt.y, pt.y),
      w: Math.abs(pt.x - startPt.x),
      h: Math.abs(pt.y - startPt.y),
    });
  };

  const handlePointerUp = () => {
    if (draftBox && draftBox.w > 6 && draftBox.h > 6) {
      setBoxes((prev) => [...prev, draftBox]);
    }
    setStartPt(null);
    setDraftBox(null);
  };

  const handleApply = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const outputMime = file.type === 'image/png' ? 'image/png' : 'image/jpeg';
    canvas.toBlob(
      (blob) => {
        if (!blob) return;
        const baseName = file.name.replace(/\.[^.]+$/, '');
        const ext = outputMime === 'image/png' ? 'png' : 'jpg';
        const redactedFile = new File([blob], `${baseName}-disamarkan.${ext}`, {
          type: outputMime,
        });
        onSaveRedacted(redactedFile);
      },
      outputMime,
      0.92
    );
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-3 sm:p-6 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="redactor-title"
    >
      <div className="flex max-h-[94vh] w-full max-w-4xl flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xl">
        <div className="flex items-start justify-between gap-4 border-b border-slate-200 px-5 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-amber-50 text-amber-800">
              <ShieldAlert className="h-5 w-5" />
            </div>
            <div>
              <h2 id="redactor-title" className="text-base font-semibold text-slate-900">
                Samarkan Informasi Sensitif Sebelum Publikasi
              </h2>
              <p className="text-xs text-slate-500">
                Seret kotak pada gambar untuk menutup nomor rekening lengkap, nomor telepon, atau alamat pribadi secara permanen.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onCancel}
            className="rounded-lg p-2 text-slate-500 hover:bg-slate-100"
            aria-label="Tutup penyamaran"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 px-5 py-2.5 text-xs">
          <span className="font-medium text-slate-700">
            Area disamarkan: <span className="font-mono">{boxes.length}</span> kotak
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setBoxes((prev) => prev.slice(0, -1))}
              disabled={boxes.length === 0}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-40"
            >
              <Undo2 className="h-3.5 w-3.5" />
              Urungkan
            </button>
            <button
              type="button"
              onClick={() => setBoxes([])}
              disabled={boxes.length === 0}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-40"
            >
              <Eraser className="h-3.5 w-3.5" />
              Hapus Semua
            </button>
          </div>
        </div>

        <div className="flex flex-1 items-center justify-center overflow-auto bg-slate-200 p-4">
          {!ready ? (
            <p className="text-sm text-slate-600">Memuat gambar nota...</p>
          ) : (
            <canvas
              ref={canvasRef}
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              onPointerCancel={handlePointerUp}
              className="max-h-[62vh] max-w-full cursor-crosshair touch-none rounded border border-slate-400 bg-white shadow-sm"
            />
          )}
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2.5 border-t border-slate-200 bg-white px-5 py-3.5">
          <button
            type="button"
            onClick={onCancel}
            className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            Batal
          </button>
          <button
            type="button"
            onClick={handleApply}
            disabled={!ready}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#7C2D12] px-4 py-2 text-xs font-medium text-white hover:bg-[#9A3412] disabled:opacity-50"
          >
            <Check className="h-4 w-4" />
            Terapkan Penyamaran
          </button>
        </div>
      </div>
    </div>
  );
}
