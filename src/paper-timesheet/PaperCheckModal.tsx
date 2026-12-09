import React, { useEffect } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronRight,
  Eye,
  FileCheck2,
  Highlighter,
  X,
} from 'lucide-react';
import type { PaperMissingItem } from './types';

interface PaperCheckModalProps {
  open: boolean;
  missing: PaperMissingItem[];
  highlightsVisible: boolean;
  onClose: () => void;
  onJumpToMissing: (item: PaperMissingItem) => void;
  onToggleHighlights: () => void;
  onOpenPreview: () => void;
}

export const PaperCheckModal: React.FC<PaperCheckModalProps> = ({
  open,
  missing,
  highlightsVisible,
  onClose,
  onJumpToMissing,
  onToggleHighlights,
  onOpenPreview,
}) => {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const ready = missing.length === 0;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Check paper timesheet"
      className="fixed inset-x-0 top-0 bottom-[calc(58px+env(safe-area-inset-bottom,0px))] z-40 flex items-end sm:items-center justify-center p-2 sm:p-4 bg-slate-950/35 backdrop-blur-[1px]"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full sm:max-w-md max-h-[calc(100dvh-5.5rem-env(safe-area-inset-bottom,0px))] rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl flex flex-col overflow-hidden">
        <div className="px-4 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div
              className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                ready
                  ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-400'
                  : 'bg-amber-100 text-amber-700 dark:bg-amber-950/60 dark:text-amber-400'
              }`}
            >
              {ready ? (
                <FileCheck2 className="w-4.5 h-4.5" />
              ) : (
                <AlertTriangle className="w-4.5 h-4.5" />
              )}
            </div>
            <div className="min-w-0">
              <h2 className="text-base font-extrabold text-slate-900 dark:text-slate-50 truncate">
                {ready ? 'Timesheet ready' : 'Check timesheet'}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                {ready
                  ? 'Every required field, row & signature is complete.'
                  : `${missing.length} missing ${missing.length === 1 ? 'item' : 'items'}. Tap any row to jump straight to it.`}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close check dialog"
            className="min-h-[44px] min-w-[44px] rounded-xl flex items-center justify-center text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-2.5">
          {ready ? (
            <div className="rounded-2xl border border-emerald-200 dark:border-emerald-800/70 bg-emerald-50 dark:bg-emerald-950/30 p-5 text-center space-y-2">
              <CheckCircle2 className="w-10 h-10 text-emerald-600 dark:text-emerald-400 mx-auto" />
              <p className="text-base font-extrabold text-emerald-950 dark:text-emerald-100">
                ALL DONE
              </p>
              <p className="text-xs text-emerald-800 dark:text-emerald-300">
                Your SPV Paper Timesheet is complete and ready to preview or send.
              </p>
            </div>
          ) : (
            <div className="space-y-1.5">
              {missing.map((item) => (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => {
                    onClose();
                    onJumpToMissing(item);
                  }}
                  className="w-full min-h-[46px] px-3.5 py-2 rounded-xl border border-amber-200 dark:border-amber-800/60 bg-amber-50/85 dark:bg-amber-950/25 hover:bg-amber-100/80 dark:hover:bg-amber-950/45 text-left flex items-center justify-between gap-2 transition-colors cursor-pointer"
                >
                  <div className="min-w-0 flex items-center gap-2">
                    <span
                      className={`w-2 h-2 rounded-full shrink-0 ${
                        item.isEmptyRow ? 'bg-rose-500' : 'bg-amber-500'
                      }`}
                    />
                    <span className="text-sm font-semibold text-amber-950 dark:text-amber-100 truncate">
                      {item.label}
                    </span>
                  </div>
                  <ChevronRight className="w-4 h-4 text-amber-700 dark:text-amber-400 shrink-0" />
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="px-4 py-3 border-t border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900 flex flex-wrap items-center justify-between gap-2 shrink-0">
          {!ready ? (
            <button
              type="button"
              onClick={() => {
                onToggleHighlights();
                onClose();
              }}
              className={`min-h-[44px] px-3.5 rounded-xl border text-xs sm:text-sm font-bold flex items-center gap-1.5 cursor-pointer ${
                highlightsVisible
                  ? 'border-rose-300 bg-rose-50 text-rose-700 dark:border-rose-800 dark:bg-rose-950/40 dark:text-rose-300'
                  : 'border-slate-300 bg-white text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100'
              }`}
            >
              <Highlighter className="w-4 h-4" />
              {highlightsVisible ? 'Hide marks' : 'Highlight on sheet'}
            </button>
          ) : (
            <button
              type="button"
              onClick={onClose}
              className="min-h-[44px] px-4 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
            >
              Close
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              onClose();
              onOpenPreview();
            }}
            className="min-h-[44px] px-4 rounded-xl bg-[#162d4b] hover:bg-[#1e3d66] text-white text-xs sm:text-sm font-bold flex items-center gap-1.5 cursor-pointer ml-auto"
          >
            <Eye className="w-4 h-4" />
            {ready ? 'Open PDF preview' : 'Preview PDF anyway'}
          </button>
        </div>
      </div>
    </div>
  );
};
