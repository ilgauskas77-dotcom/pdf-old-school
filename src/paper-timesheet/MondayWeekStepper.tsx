import React from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import {
  MONDAY_MAX_OFFSET,
  MONDAY_MIN_OFFSET,
  formatLongDate,
  getMatchedMondayOffset,
  getMondayIso,
} from './storage';

interface MondayWeekStepperProps {
  weekCommencing: string;
  onSelectMonday: (formattedDate: string) => void;
  onConfirmCenter?: () => void;
}

function getWeekOffsetLabel(offset: number): string {
  if (offset === 0) return 'Current week · Mon';
  if (offset === -1) return 'Last week · Mon';
  return `${Math.abs(offset)} weeks ago · Mon`;
}

export const MondayWeekStepper: React.FC<MondayWeekStepperProps> = ({
  weekCommencing,
  onSelectMonday,
  onConfirmCenter,
}) => {
  const matchedOffset = getMatchedMondayOffset(weekCommencing);
  const displayedOffset = matchedOffset ?? MONDAY_MAX_OFFSET;
  const displayedDate = formatLongDate(getMondayIso(displayedOffset));
  const isApplied = matchedOffset === displayedOffset;

  const canGoBack = displayedOffset > MONDAY_MIN_OFFSET;
  const canGoForward = displayedOffset < MONDAY_MAX_OFFSET;

  const handleStep = (delta: -1 | 1) => {
    const nextOffset = Math.max(
      MONDAY_MIN_OFFSET,
      Math.min(MONDAY_MAX_OFFSET, displayedOffset + delta)
    );
    if (nextOffset === displayedOffset) return;
    onSelectMonday(formatLongDate(getMondayIso(nextOffset)));
  };

  const handleCenterClick = () => {
    if (!isApplied) {
      onSelectMonday(displayedDate);
    }
    onConfirmCenter?.();
  };

  return (
    <div className="flex items-center gap-1.5" role="group" aria-label="Select Monday week commencing">
      <button
        type="button"
        onClick={() => handleStep(-1)}
        disabled={!canGoBack}
        aria-label="Previous Monday"
        title="Previous Monday (up to 3 weeks back)"
        className="min-h-[44px] min-w-[44px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 disabled:opacity-35 disabled:pointer-events-none flex items-center justify-center text-slate-800 dark:text-slate-100 cursor-pointer shrink-0 transition-colors"
      >
        <ChevronLeft className="w-5 h-5" />
      </button>

      <button
        type="button"
        onClick={handleCenterClick}
        aria-label={`Set Monday ${displayedDate}`}
        className={`flex-1 min-h-[44px] px-3 py-1 rounded-xl flex flex-col items-center justify-center text-center cursor-pointer transition-colors ${
          isApplied
            ? 'bg-[#162d4b] hover:bg-[#1e3d66] text-white'
            : 'border border-[#162d4b]/35 dark:border-amber-400/40 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-900 dark:text-slate-100'
        }`}
      >
        <span className="text-xs sm:text-sm font-extrabold leading-tight">
          {displayedDate}
        </span>
        <span
          className={`text-[10px] font-semibold leading-tight mt-0.5 ${
            isApplied ? 'text-slate-200' : 'text-slate-500 dark:text-slate-400'
          }`}
        >
          {isApplied ? getWeekOffsetLabel(displayedOffset) : `Tap to set · ${getWeekOffsetLabel(displayedOffset)}`}
        </span>
      </button>

      <button
        type="button"
        onClick={() => handleStep(1)}
        disabled={!canGoForward}
        aria-label="Next Monday"
        title="Next Monday (up to current week)"
        className="min-h-[44px] min-w-[44px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 disabled:opacity-35 disabled:pointer-events-none flex items-center justify-center text-slate-800 dark:text-slate-100 cursor-pointer shrink-0 transition-colors"
      >
        <ChevronRight className="w-5 h-5" />
      </button>
    </div>
  );
};
