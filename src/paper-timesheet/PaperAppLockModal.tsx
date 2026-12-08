import React, { useEffect, useRef, useState } from 'react';
import { Delete, KeyRound, Lock, Unlock, X } from 'lucide-react';

export const PAPER_APP_PASSCODE = '12369';

interface PaperAppLockModalProps {
  open: boolean;
  hideClose?: boolean;
  onClose: () => void;
  onUnlock: () => void;
}

export const PaperAppLockModal: React.FC<PaperAppLockModalProps> = ({
  open,
  hideClose = false,
  onClose,
  onUnlock,
}) => {
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const codeRef = useRef(code);
  codeRef.current = code;

  useEffect(() => {
    if (open) {
      setCode('');
      setError('');
    }
  }, [open]);

  const tryUnlock = (candidate: string) => {
    if (candidate === PAPER_APP_PASSCODE) {
      setError('');
      setCode('');
      onUnlock();
      return;
    }
    setError('Incorrect passcode. Please try again.');
    setCode('');
  };

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (!hideClose) onClose();
        return;
      }
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) {
        return;
      }
      if (e.key >= '0' && e.key <= '9') {
        setError('');
        setCode((prev) => (prev.length < 12 ? prev + e.key : prev));
      } else if (e.key === 'Backspace') {
        setError('');
        setCode((prev) => prev.slice(0, -1));
      } else if (e.key === 'Enter') {
        e.preventDefault();
        tryUnlock(codeRef.current);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, hideClose, onClose]);

  if (!open) return null;

  const appendDigit = (digit: string) => {
    setError('');
    const next = code.length < 12 ? code + digit : code;
    setCode(next);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    tryUnlock(code);
  };

  const digits = ['1', '2', '3', '4', '5', '6', '7', '8', '9'];

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Unlock Paper Timesheet App"
      className="fixed inset-0 z-[65] flex items-end sm:items-center justify-center p-0 sm:p-4 bg-slate-950/65 backdrop-blur-sm"
      onClick={(e) => {
        if (!hideClose && e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full sm:max-w-sm rounded-t-3xl sm:rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden pb-safe">
        <div className="px-5 pt-4 pb-3 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-[#162d4b]/10 dark:bg-amber-500/15 flex items-center justify-center shrink-0">
              <Lock className="w-4.5 h-4.5 text-[#162d4b] dark:text-amber-400" />
            </div>
            <div>
              <h2 className="text-base font-extrabold text-slate-900 dark:text-slate-50 leading-tight">
                Grandad Timesh*t
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Enter passcode to open
              </p>
            </div>
          </div>
          {!hideClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Cancel unlock"
              className="min-h-[44px] min-w-[44px] rounded-xl flex items-center justify-center text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          )}
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          <div className="space-y-2">
            <div className="relative">
              <KeyRound className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="password"
                inputMode="numeric"
                autoComplete="off"
                aria-label="Passcode"
                value={code}
                onChange={(e) => {
                  setError('');
                  setCode(e.target.value);
                }}
                placeholder="Enter passcode"
                className="w-full min-h-[48px] pl-10 pr-4 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-center text-lg font-bold tracking-[0.35em] text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#162d4b] dark:focus:ring-amber-400"
              />
            </div>

            {error && (
              <p role="alert" className="text-xs font-semibold text-rose-600 dark:text-rose-400 text-center">
                {error}
              </p>
            )}
          </div>

          <div className="grid grid-cols-3 gap-2">
            {digits.map((d) => (
              <button
                key={d}
                type="button"
                onClick={() => appendDigit(d)}
                className="min-h-[50px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/80 hover:bg-slate-100 dark:hover:bg-slate-700 active:scale-[0.97] text-lg font-bold tabular-nums text-slate-900 dark:text-slate-100 transition-transform cursor-pointer"
              >
                {d}
              </button>
            ))}
            <button
              type="button"
              onClick={() => {
                setError('');
                setCode((prev) => prev.slice(0, -1));
              }}
              aria-label="Backspace"
              className="min-h-[50px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 active:scale-[0.97] flex items-center justify-center text-slate-600 dark:text-slate-300 transition-transform cursor-pointer"
            >
              <Delete className="w-5 h-5" />
            </button>
            <button
              type="button"
              onClick={() => appendDigit('0')}
              className="min-h-[50px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/80 hover:bg-slate-100 dark:hover:bg-slate-700 active:scale-[0.97] text-lg font-bold tabular-nums text-slate-900 dark:text-slate-100 transition-transform cursor-pointer"
            >
              0
            </button>
            <button
              type="submit"
              className="min-h-[50px] rounded-xl bg-[#162d4b] hover:bg-[#1e3d66] dark:bg-amber-500 dark:hover:bg-amber-400 dark:text-slate-950 text-white font-bold text-sm flex items-center justify-center gap-1.5 active:scale-[0.97] transition-transform cursor-pointer"
            >
              <Unlock className="w-4 h-4" />
              Open
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
