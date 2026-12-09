import React, { useEffect } from 'react';
import { BookOpen, Smartphone, Wrench, X } from 'lucide-react';

interface PaperAboutModalProps {
  open: boolean;
  onClose: () => void;
}

export const PaperAboutModal: React.FC<PaperAboutModalProps> = ({ open, onClose }) => {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="About Grandad Timesh*t"
      className="fixed inset-0 z-[68] flex items-end sm:items-center justify-center p-0 sm:p-4 bg-slate-950/65 backdrop-blur-xs"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full sm:max-w-md max-h-[88dvh] rounded-t-3xl sm:rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl flex flex-col overflow-hidden pb-safe">
        <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <h2 className="text-base font-extrabold text-slate-900 dark:text-slate-50 truncate">
              About · Grandad Timesh*t
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
              Quick guide, features & phone home-screen setup
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close about dialog"
            className="min-h-[40px] min-w-[40px] rounded-xl flex items-center justify-center text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-3 text-xs leading-relaxed text-slate-700 dark:text-slate-200">
          {/* How to use */}
          <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 p-3 space-y-1.5">
            <h3 className="text-xs font-extrabold text-slate-900 dark:text-white flex items-center gap-1.5">
              <BookOpen className="w-3.5 h-3.5 text-[#162d4b] dark:text-amber-400 shrink-0" />
              <span>How to use</span>
            </h3>
            <ul className="space-y-1 list-disc pl-4">
              <li>
                <strong>Fill boxes:</strong> Tap any box on the sheet to type times, site or work
                (e.g. <span className="font-semibold">730</span> becomes{' '}
                <span className="font-semibold">07:30</span>; hours calculate as{' '}
                <span className="font-semibold">8.5h</span> for half-hours,{' '}
                <span className="font-semibold">8h</span> for whole hours, or{' '}
                <span className="font-semibold">8h 45m</span> otherwise after 1h break).
              </li>
              <li>
                <strong>Copy across days:</strong> Hold a filled box briefly and slide over other days
                to copy.
              </li>
              <li>
                <strong>Clear a box:</strong> Hold a filled morning or afternoon work box steady for
                ~1.6 seconds to clear it. For time, lodge or site boxes, tapping places the cursor at
                the end so Backspace clears it quickly.
              </li>
              <li>
                <strong>Check & Share:</strong> Tap the signature box to sign, then tap{' '}
                <strong>Check</strong> (yellow) to see missing fields or <strong>Share</strong>{' '}
                (green) when complete to share the A4 PDF.
              </li>
            </ul>
          </section>

          {/* Features */}
          <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 p-3 space-y-1.5">
            <h3 className="text-xs font-extrabold text-slate-900 dark:text-white flex items-center gap-1.5">
              <Wrench className="w-3.5 h-3.5 text-[#162d4b] dark:text-amber-400 shrink-0" />
              <span>Buttons & Tools</span>
            </h3>
            <ul className="space-y-1">
              <li>
                <strong>Week:</strong> Tap to pick Monday date, names, or one-tap Mon–Fri / Mon–Sun
                fill (with £50 lodge); hold for quick back-and-forth week switching.
              </li>
              <li>
                <strong>Undo / Clear:</strong> Tap to undo last edit; hold to redo or clear days,
                signature or sheet.
              </li>
              <li>
                <strong>Check / Share:</strong> Tap <strong>Check</strong> (yellow) to see missing
                boxes, tap <strong>Share</strong> (green) to share immediately, or hold for Share,
                Save, Print & Preview.
              </li>
              <li>
                <strong>Zoom:</strong> Pinch with two fingers on the sheet, double-tap any box, tap{' '}
                <strong>Zoom</strong> (220% ↔ 100%), or hold <strong>Zoom</strong> for 300%
                full-screen view.
              </li>
              <li>
                <strong>Tools:</strong> Tap for saved <strong>Work & Sites</strong> lists; hold for{' '}
                <strong>Pay</strong>, <strong>Theme</strong>, <strong>Copy</strong> &{' '}
                <strong>History</strong>.
              </li>
            </ul>
          </section>

          {/* Add to Home Screen */}
          <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 p-3 space-y-1.5">
            <h3 className="text-xs font-extrabold text-slate-900 dark:text-white flex items-center gap-1.5">
              <Smartphone className="w-3.5 h-3.5 text-[#162d4b] dark:text-amber-400 shrink-0" />
              <span>Add to Phone Home Screen</span>
            </h3>
            <ul className="space-y-1">
              <li>
                <strong>iPhone (Safari):</strong> Tap the <strong>Share</strong> icon (square with
                up arrow) at the bottom → <strong>Add to Home Screen</strong> → <strong>Add</strong>.
              </li>
              <li>
                <strong>Android (Chrome):</strong> Tap the <strong>⋮ menu</strong> at the top right
                → <strong>Add to Home screen</strong> or <strong>Install app</strong>.
              </li>
            </ul>
          </section>
        </div>

        <div className="px-4 py-2.5 border-t border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900 shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="w-full min-h-[42px] rounded-xl bg-[#162d4b] hover:bg-[#1e3d66] text-white text-sm font-bold cursor-pointer"
          >
            Got it
          </button>
        </div>
      </div>
    </div>
  );
};
