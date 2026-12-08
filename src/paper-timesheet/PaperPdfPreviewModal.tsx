import React, { useEffect, useState } from 'react';
import { Download, Loader2, Printer, Share2, X } from 'lucide-react';
import { renderPdfBlobToPages } from './pdfExport';
import type { RenderedPaperPdfPage } from './types';

interface PaperPdfPreviewModalProps {
  open: boolean;
  pdfBlob: Blob | null;
  filename: string;
  onClose: () => void;
  onSend: () => void;
  onSave: () => void;
  onPrint: () => void;
}

export const PaperPdfPreviewModal: React.FC<PaperPdfPreviewModalProps> = ({
  open,
  pdfBlob,
  filename,
  onClose,
  onSend,
  onSave,
  onPrint,
}) => {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [pages, setPages] = useState<RenderedPaperPdfPage[]>([]);

  useEffect(() => {
    if (!open || !pdfBlob) {
      setPages([]);
      setError('');
      return;
    }
    let cancelled = false;
    setLoading(true);
    setError('');
    renderPdfBlobToPages(pdfBlob)
      .then((rendered) => {
        if (!cancelled) {
          setPages(rendered);
          setLoading(false);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Could not render PDF preview.');
          setLoading(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [open, pdfBlob]);

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Paper Timesheet PDF Preview"
      className="fixed inset-0 z-[70] flex items-end sm:items-center justify-center p-0 sm:p-4 bg-slate-950/70 backdrop-blur-xs"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full sm:max-w-2xl max-h-[90dvh] rounded-t-3xl sm:rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl flex flex-col overflow-hidden pb-safe">
        <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <h2 className="text-base font-extrabold text-slate-900 dark:text-slate-50 truncate">
              PDF Preview
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 truncate">{filename}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close preview"
            className="min-h-[44px] min-w-[44px] rounded-xl flex items-center justify-center text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 bg-slate-100 dark:bg-slate-950/60">
          {loading ? (
            <div className="py-16 flex flex-col items-center justify-center gap-3 text-slate-500">
              <Loader2 className="w-7 h-7 animate-spin text-[#162d4b] dark:text-amber-400" />
              <span className="text-sm font-medium">Rendering official A4 PDF…</span>
            </div>
          ) : error ? (
            <div className="rounded-xl border border-rose-300 bg-rose-50 p-4 text-sm text-rose-800">
              {error}
            </div>
          ) : (
            <div className="flex flex-col items-center gap-4">
              {pages.map((p, idx) => (
                <div
                  key={idx}
                  className="w-full max-w-[680px] rounded-lg overflow-hidden border border-slate-300 dark:border-slate-700 shadow-lg bg-white"
                >
                  <img
                    src={p.dataUrl}
                    alt={`SPV Timesheet PDF page ${idx + 1}`}
                    className="w-full h-auto block select-none"
                  />
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="px-4 py-3 border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 grid grid-cols-3 gap-2 shrink-0">
          <button
            type="button"
            onClick={onSave}
            disabled={!pdfBlob}
            className="min-h-[44px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 text-xs sm:text-sm font-bold flex items-center justify-center gap-1.5 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-45 cursor-pointer"
          >
            <Download className="w-4 h-4" />
            Save
          </button>
          <button
            type="button"
            onClick={onPrint}
            disabled={!pdfBlob}
            className="min-h-[44px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 text-xs sm:text-sm font-bold flex items-center justify-center gap-1.5 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-45 cursor-pointer"
          >
            <Printer className="w-4 h-4" />
            Print
          </button>
          <button
            type="button"
            onClick={onSend}
            disabled={!pdfBlob}
            className="min-h-[44px] px-3 rounded-xl bg-[#162d4b] hover:bg-[#1e3d66] text-white text-xs sm:text-sm font-bold flex items-center justify-center gap-1.5 disabled:opacity-45 cursor-pointer"
          >
            <Share2 className="w-4 h-4" />
            Send
          </button>
        </div>
      </div>
    </div>
  );
};
