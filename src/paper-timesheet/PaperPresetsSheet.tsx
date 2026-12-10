import React, { useEffect, useState } from 'react';
import { Briefcase, MapPin, X } from 'lucide-react';
import {
  PaperWorkSitesContent,
  type WorkSitesTab,
  type WorkSlot,
} from './PaperWorkSitesContent';
import { PAPER_SHORT_DAYS, loadPaperSitePresets, loadPaperWorkCategories } from './storage';
import type { PaperDayRow, PaperSheetData } from './types';

interface PaperPresetsSheetProps {
  open: boolean;
  sheet: PaperSheetData;
  initialFocus: { dayIndex: number; field: keyof PaperDayRow } | null;
  onClose: () => void;
  onUpdateSheet: (next: PaperSheetData, notice?: string) => void;
  onToast: (msg: string) => void;
}

export const PaperPresetsSheet: React.FC<PaperPresetsSheetProps> = ({
  open,
  sheet,
  initialFocus,
  onClose,
  onUpdateSheet,
  onToast,
}) => {
  const [tab, setTab] = useState<WorkSitesTab>('work');
  const [selectedDay, setSelectedDay] = useState<number>(0);
  const [workSlot, setWorkSlot] = useState<WorkSlot>('amWork');

  useEffect(() => {
    if (!open) return;
    if (initialFocus) {
      setSelectedDay(initialFocus.dayIndex);
      if (initialFocus.field === 'location') {
        setTab('sites');
      } else {
        setTab('work');
        setWorkSlot(initialFocus.field === 'pmWork' ? 'pmWork' : 'amWork');
      }
      return;
    }

    setTab('work');
    const firstOpenWorkIdx = sheet.days.findIndex(
      (d, idx) => idx < 5 && (!d.amWork.trim() || !d.pmWork.trim())
    );
    const dayIdx = firstOpenWorkIdx >= 0 ? firstOpenWorkIdx : 0;
    setSelectedDay(dayIdx);
    const row = sheet.days[dayIdx];
    setWorkSlot(row && row.amWork.trim() && !row.pmWork.trim() ? 'pmWork' : 'amWork');
  }, [open, initialFocus]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const workCount = loadPaperWorkCategories().reduce((acc, c) => acc + c.items.length, 0);
  const sitesCount = loadPaperSitePresets().length;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Work list & Sites"
      className="fixed inset-x-0 top-0 bottom-[calc(58px+env(safe-area-inset-bottom,0px))] z-40 flex items-end sm:items-center justify-center p-2 sm:p-4 bg-slate-950/35 backdrop-blur-[1px]"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full sm:max-w-md max-h-[calc(100dvh-5.5rem-env(safe-area-inset-bottom,0px))] rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl flex flex-col overflow-hidden">
        <div className="px-4 py-2.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2 shrink-0">
          <div className="min-w-0">
            <h2 className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-slate-50 truncate">
              Work list & Sites
            </h2>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
              Tap an item to fill {PAPER_SHORT_DAYS[selectedDay]}
              {tab === 'work' ? (workSlot === 'amWork' ? ' AM' : ' PM') : ' Site'} · or save new
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close work list and sites"
            className="min-h-[38px] min-w-[38px] rounded-xl flex items-center justify-center text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="px-3.5 py-2 border-b border-slate-100 dark:border-slate-800 grid grid-cols-2 gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => setTab('work')}
            className={`min-h-[36px] px-3 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
              tab === 'work'
                ? 'bg-[#162d4b] text-white dark:bg-amber-500 dark:text-slate-950'
                : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
            }`}
          >
            <Briefcase className="w-3.5 h-3.5 shrink-0" />
            <span>Work list ({workCount})</span>
          </button>
          <button
            type="button"
            onClick={() => setTab('sites')}
            className={`min-h-[36px] px-3 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
              tab === 'sites'
                ? 'bg-[#162d4b] text-white dark:bg-amber-500 dark:text-slate-950'
                : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
            }`}
          >
            <MapPin className="w-3.5 h-3.5 shrink-0" />
            <span>Sites ({sitesCount})</span>
          </button>
        </div>

        <PaperWorkSitesContent
          open={open}
          tab={tab}
          sheet={sheet}
          selectedDay={selectedDay}
          onSelectDay={setSelectedDay}
          workSlot={workSlot}
          onSelectWorkSlot={setWorkSlot}
          onUpdateSheet={onUpdateSheet}
          onToast={onToast}
          onClose={onClose}
        />
      </div>
    </div>
  );
};
