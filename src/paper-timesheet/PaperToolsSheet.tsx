import React, { useEffect, useMemo, useState } from 'react';
import {
  Archive,
  Calculator,
  CalendarPlus,
  ChevronDown,
  ChevronUp,
  Copy,
  History,
  MapPin,
  Monitor,
  Moon,
  RotateCcw,
  Save,
  Sun,
  Trash2,
  X,
} from 'lucide-react';
import {
  advanceWeekCommencing,
  blankPaperAppSheet,
  clonePaperSheet,
  computePaperAppTotals,
  createPaperWeekSnapshot,
  hasAnySheetContent,
  loadPaperHourlyRate,
  loadPaperWeeksHistory,
  savePaperHourlyRate,
  savePaperWeeksHistory,
} from './storage';
import type { PaperSavedWeek, PaperSheetData, PaperThemeMode, PenInkColor } from './types';

type ToolTab = 'copy' | 'history' | 'theme' | 'pay';

interface PaperToolsSheetProps {
  open: boolean;
  sheet: PaperSheetData;
  themeMode: PaperThemeMode;
  onChangeThemeMode: (mode: PaperThemeMode) => void;
  onClose: () => void;
  onUpdateSheet: (next: PaperSheetData, notice?: string) => void;
  onToast: (msg: string) => void;
}

function formatSavedTimestamp(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export const PaperToolsSheet: React.FC<PaperToolsSheetProps> = ({
  open,
  sheet,
  themeMode,
  onChangeThemeMode,
  onClose,
  onUpdateSheet,
  onToast,
}) => {
  const [tab, setTab] = useState<ToolTab>('copy');
  const [copyExpanded, setCopyExpanded] = useState(false);
  const [history, setHistory] = useState<PaperSavedWeek[]>(() => loadPaperWeeksHistory());
  const [hourlyRate, setHourlyRate] = useState<number>(() => loadPaperHourlyRate());

  useEffect(() => {
    if (open) {
      setCopyExpanded(false);
      setHistory(loadPaperWeeksHistory());
    }
  }, [open]);

  const totals = useMemo(() => computePaperAppTotals(sheet), [sheet]);

  if (!open) return null;

  const mondayRow = sheet.days[0];
  const mondayHasAnyContent = Boolean(
    mondayRow &&
      (mondayRow.start.trim() ||
        mondayRow.finish.trim() ||
        mondayRow.lodge.trim() ||
        mondayRow.hours.trim() ||
        mondayRow.location.trim() ||
        mondayRow.amWork.trim() ||
        mondayRow.pmWork.trim())
  );

  const handleCopyMondayFull = (includeWeekend: boolean) => {
    if (!mondayHasAnyContent) {
      onToast('Fill Monday first before copying.');
      return;
    }
    const maxIdx = includeWeekend ? 6 : 4;
    const days = sheet.days.map((row, idx) =>
      idx >= 1 && idx <= maxIdx ? { ...mondayRow } : row
    );
    onUpdateSheet(
      { ...sheet, days },
      includeWeekend ? 'Copied Monday across Tue–Sun.' : 'Copied Monday across Tue–Fri.'
    );
    onClose();
  };

  const handleCopyMondaySite = () => {
    if (!mondayRow?.location.trim()) {
      onToast('Enter Job No & Site on Monday first.');
      return;
    }
    const days = sheet.days.map((row, idx) =>
      idx >= 1 && idx <= 4 ? { ...row, location: mondayRow.location } : row
    );
    onUpdateSheet({ ...sheet, days }, 'Copied Monday site across Tue–Fri.');
    onClose();
  };

  const saveCurrentToHistory = (silent = false): boolean => {
    if (!hasAnySheetContent(sheet)) {
      if (!silent) onToast('Sheet is empty — nothing to save.');
      return false;
    }
    const snapshot = createPaperWeekSnapshot(sheet);
    const next = [snapshot, ...history].slice(0, 30);
    savePaperWeeksHistory(next);
    setHistory(next);
    if (!silent) onToast('Current week saved to History.');
    return true;
  };

  const handleStartNextWeek = () => {
    const saved = saveCurrentToHistory(true);
    const nextBase = blankPaperAppSheet(sheet.inkColor);
    const nextSheet: PaperSheetData = {
      ...nextBase,
      employee: sheet.employee,
      foreman: sheet.foreman,
      weekCommencing: advanceWeekCommencing(sheet.weekCommencing),
    };
    onUpdateSheet(
      nextSheet,
      saved
        ? `Started next week (${nextSheet.weekCommencing}) · previous week saved.`
        : `Started next week (${nextSheet.weekCommencing}).`
    );
    onClose();
  };

  const handleLoadWeek = (item: PaperSavedWeek) => {
    onUpdateSheet(
      clonePaperSheet(item.sheet),
      `Loaded ${item.weekCommencing || 'saved week'} from History.`
    );
    onClose();
  };

  const handleRepeatFromHistory = (item: PaperSavedWeek) => {
    const cloned = clonePaperSheet(item.sheet);
    const nextWc = advanceWeekCommencing(cloned.weekCommencing);
    onUpdateSheet(
      {
        ...cloned,
        weekCommencing: nextWc,
        signature: null,
      },
      `Repeated week for ${nextWc}.`
    );
    onClose();
  };

  const handleDeleteWeek = (id: string) => {
    const next = history.filter((item) => item.id !== id);
    savePaperWeeksHistory(next);
    setHistory(next);
    onToast('Removed week from History.');
  };

  const applyInkColor = (color: PenInkColor) => {
    onUpdateSheet({ ...sheet, inkColor: color }, `Pen changed to ${color} biro.`);
  };

  const weekdayPay = totals.weekdayHours * hourlyRate;
  const weekendPay = (totals.saturdayHours + totals.sundayHours) * hourlyRate * 1.5;
  const grossPay = weekdayPay + weekendPay;
  const cisDeduction = grossPay * 0.2;
  const netEstimated = grossPay - cisDeduction + totals.lodgeTotal;

  const tabs: Array<{ id: ToolTab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
    { id: 'copy', label: 'Copy', icon: Copy },
    { id: 'history', label: 'History', icon: History },
    { id: 'theme', label: 'Theme', icon: Moon },
    { id: 'pay', label: 'Pay', icon: Calculator },
  ];

  const themeOptions: Array<{
    id: PaperThemeMode;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    { id: 'light', label: 'Light', icon: Sun },
    { id: 'auto', label: 'Auto', icon: Monitor },
    { id: 'dark', label: 'Dark', icon: Moon },
  ];

  return (
    <>
      {/* Backdrop behind the bottom bar so bottom buttons remain visible and clickable */}
      <div
        aria-hidden="true"
        onClick={onClose}
        className="fixed inset-0 z-40 bg-slate-950/35 backdrop-blur-[1px]"
      />

      {/* Upward Tools Card right above the 5-button bottom bar (compact uniform height across all 5 panels) */}
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Paper Timesheet Tools"
        className="fixed left-2 right-2 sm:left-1/2 sm:-translate-x-1/2 sm:w-full sm:max-w-md z-50 bottom-[calc(4.35rem+env(safe-area-inset-bottom,0px))] h-[238px] max-h-[calc(100dvh-5.5rem-env(safe-area-inset-bottom,0px))] rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl flex flex-col overflow-hidden"
      >
        <div className="px-3.5 py-2 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2 shrink-0">
          <div>
            <h2 className="text-sm font-extrabold text-slate-900 dark:text-slate-50">
              Tools
            </h2>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Copy, history, appearance & pay calculator
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close tools"
            className="min-h-[36px] min-w-[36px] rounded-lg flex items-center justify-center text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* 4 Section Tabs */}
        <div className="px-3.5 pt-2 pb-2 border-b border-slate-100 dark:border-slate-800 grid grid-cols-4 gap-1.5 shrink-0">
          {tabs.map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`min-h-[36px] px-2 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors ${
                  active
                    ? 'bg-[#162d4b] text-white dark:bg-amber-500 dark:text-slate-950'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                }`}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>

        {/* Scrollable Tool Content */}
        <div className="flex-1 overflow-y-auto p-3 space-y-2.5">
          {tab === 'copy' && (
            <div className="space-y-2.5">
              {/* Collapsible Copy table */}
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 overflow-hidden">
                <button
                  type="button"
                  onClick={() => setCopyExpanded((v) => !v)}
                  aria-expanded={copyExpanded}
                  className="w-full min-h-[44px] px-3.5 flex items-center justify-between gap-2 text-xs font-bold text-slate-800 dark:text-slate-100 hover:bg-slate-100/80 dark:hover:bg-slate-800 cursor-pointer transition-colors"
                >
                  <span className="flex items-center gap-2">
                    <Copy className="w-4 h-4 text-[#162d4b] dark:text-amber-400 shrink-0" />
                    <span>Copy Monday to other days</span>
                  </span>
                  <span className="flex items-center gap-1 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                    <span>{copyExpanded ? 'Hide' : 'Open'}</span>
                    {copyExpanded ? (
                      <ChevronUp className="w-4 h-4" />
                    ) : (
                      <ChevronDown className="w-4 h-4" />
                    )}
                  </span>
                </button>

                {copyExpanded && (
                  <div className="p-2.5 pt-2 border-t border-slate-200/80 dark:border-slate-800 space-y-2">
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => handleCopyMondayFull(false)}
                        className="min-h-[42px] px-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                      >
                        <Copy className="w-3.5 h-3.5 text-[#162d4b] dark:text-amber-400 shrink-0" />
                        <span>Mon → Tue–Fri</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleCopyMondayFull(true)}
                        className="min-h-[42px] px-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                      >
                        <Copy className="w-3.5 h-3.5 text-[#162d4b] dark:text-amber-400 shrink-0" />
                        <span>Mon → Tue–Sun</span>
                      </button>
                    </div>
                    <button
                      type="button"
                      onClick={handleCopyMondaySite}
                      className="w-full min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-bold flex items-center justify-between gap-2 cursor-pointer"
                    >
                      <span className="flex items-center gap-1.5">
                        <MapPin className="w-3.5 h-3.5 text-[#162d4b] dark:text-amber-400 shrink-0" />
                        <span>Site only (Mon → Tue–Fri)</span>
                      </span>
                      <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                        Keep work
                      </span>
                    </button>
                  </div>
                )}
              </div>

              <button
                type="button"
                onClick={handleStartNextWeek}
                className="w-full min-h-[46px] px-3.5 rounded-xl bg-[#162d4b] hover:bg-[#1e3d66] dark:bg-amber-500 dark:hover:bg-amber-400 text-white dark:text-slate-950 text-xs sm:text-sm font-bold flex items-center justify-between gap-2 cursor-pointer"
              >
                <span className="flex items-center gap-2">
                  <CalendarPlus className="w-4 h-4 shrink-0" />
                  <span>Start Next Week (+7 days)</span>
                </span>
                <span className="text-[11px] font-semibold opacity-80">
                  Saves & keeps names
                </span>
              </button>
            </div>
          )}

          {tab === 'history' && (
            <div className="space-y-2.5">
              <button
                type="button"
                onClick={() => saveCurrentToHistory(false)}
                className="w-full min-h-[42px] px-3.5 rounded-xl bg-[#162d4b] hover:bg-[#1e3d66] dark:bg-amber-500 dark:hover:bg-amber-400 text-white dark:text-slate-950 text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Save className="w-4 h-4 shrink-0" />
                <span>Save Current Week ({history.length})</span>
              </button>

              {history.length === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-300 dark:border-slate-700 px-3 py-4 text-center text-xs text-slate-500 dark:text-slate-400 flex flex-col items-center gap-1">
                  <Archive className="w-4 h-4 opacity-60" />
                  <span>No saved weeks yet.</span>
                </div>
              ) : (
                <div className="space-y-1.5">
                  {history.map((item) => (
                    <div
                      key={item.id}
                      className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/50 p-2 flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate">
                          {item.weekCommencing || 'Undated week'}
                          {item.employee ? ` · ${item.employee}` : ''}
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums truncate">
                          {item.totalHours}h · {item.totalLodge}
                          {item.savedAt ? ` · ${formatSavedTimestamp(item.savedAt)}` : ''}
                        </div>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleLoadWeek(item)}
                          title="Load this week"
                          className="min-h-[34px] px-2.5 rounded-lg bg-[#162d4b] hover:bg-[#1e3d66] dark:bg-amber-500 dark:hover:bg-amber-400 text-white dark:text-slate-950 text-xs font-bold flex items-center gap-1 cursor-pointer"
                        >
                          <RotateCcw className="w-3 h-3" />
                          <span>Load</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleRepeatFromHistory(item)}
                          title="Repeat for next week (+7 days)"
                          className="min-h-[34px] px-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-bold cursor-pointer"
                        >
                          +7d
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteWeek(item.id)}
                          aria-label="Delete saved week"
                          className="min-h-[34px] min-w-[34px] rounded-lg flex items-center justify-center text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {tab === 'theme' && (
            <div className="space-y-3">
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3 space-y-2">
                <div className="text-xs font-bold text-slate-700 dark:text-slate-200">
                  Dark Mode
                </div>
                <div className="grid grid-cols-3 gap-1.5">
                  {themeOptions.map((opt) => {
                    const Icon = opt.icon;
                    const active = themeMode === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => onChangeThemeMode(opt.id)}
                        className={`min-h-[42px] px-2 rounded-xl border text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                          active
                            ? 'border-[#162d4b] bg-[#162d4b] text-white dark:border-amber-500 dark:bg-amber-500 dark:text-slate-950'
                            : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700'
                        }`}
                      >
                        <Icon className="w-3.5 h-3.5 shrink-0" />
                        <span>{opt.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3 space-y-2">
                <div className="text-xs font-bold text-slate-700 dark:text-slate-200">
                  Pen ink color
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => applyInkColor('blue')}
                    className={`min-h-[42px] rounded-xl border text-xs font-bold flex items-center justify-center gap-2 cursor-pointer ${
                      sheet.inkColor === 'blue'
                        ? 'border-blue-600 bg-blue-50 text-blue-900 dark:bg-blue-950/40 dark:text-blue-200'
                        : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    <span className="w-3 h-3 rounded-full bg-[#173b8f]" />
                    Blue Biro
                  </button>
                  <button
                    type="button"
                    onClick={() => applyInkColor('black')}
                    className={`min-h-[42px] rounded-xl border text-xs font-bold flex items-center justify-center gap-2 cursor-pointer ${
                      sheet.inkColor === 'black'
                        ? 'border-zinc-900 bg-zinc-100 text-zinc-900 dark:border-zinc-300 dark:bg-zinc-800 dark:text-white'
                        : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    <span className="w-3 h-3 rounded-full bg-zinc-900 dark:bg-zinc-200" />
                    Black Biro
                  </button>
                </div>
              </div>
            </div>
          )}

          {tab === 'pay' && (
            <div className="space-y-2.5">
              <div className="grid grid-cols-3 gap-2">
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50 p-2.5">
                  <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                    Days
                  </div>
                  <div className="text-base font-extrabold tabular-nums text-slate-900 dark:text-white">
                    {totals.workedDays}
                  </div>
                </div>
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50 p-2.5">
                  <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                    Hours
                  </div>
                  <div className="text-base font-extrabold tabular-nums text-slate-900 dark:text-white">
                    {sheet.totalHours.trim() || totals.autoHours || '0'}
                  </div>
                </div>
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50 p-2.5">
                  <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                    Lodge
                  </div>
                  <div className="text-base font-extrabold tabular-nums text-slate-900 dark:text-white">
                    {sheet.totalLodge.trim() || totals.autoLodge || '£0'}
                  </div>
                </div>
              </div>

              <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3 space-y-2">
                <div className="flex items-center justify-between gap-3">
                  <label htmlFor="paper-rate-input" className="text-xs font-bold text-slate-700 dark:text-slate-200">
                    Hourly rate (£/hr)
                  </label>
                  <input
                    id="paper-rate-input"
                    type="number"
                    min={1}
                    max={250}
                    step="0.5"
                    value={hourlyRate}
                    onChange={(e) => {
                      const val = Math.max(0, Number(e.target.value) || 0);
                      setHourlyRate(val);
                      savePaperHourlyRate(val);
                    }}
                    className="w-24 min-h-[36px] px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-right text-sm font-bold tabular-nums"
                  />
                </div>
                <div className="pt-2 border-t border-slate-100 dark:border-slate-800 grid grid-cols-2 gap-y-1 text-xs">
                  <span className="text-slate-500 dark:text-slate-400">
                    Weekday ({totals.weekdayHours.toFixed(1)}h)
                  </span>
                  <span className="text-right font-semibold tabular-nums">£{weekdayPay.toFixed(2)}</span>
                  <span className="text-slate-500 dark:text-slate-400">
                    Weekend 1.5x ({(totals.saturdayHours + totals.sundayHours).toFixed(1)}h)
                  </span>
                  <span className="text-right font-semibold tabular-nums">£{weekendPay.toFixed(2)}</span>
                  <span className="text-slate-500 dark:text-slate-400">CIS 20% deduction</span>
                  <span className="text-right font-semibold tabular-nums text-rose-600 dark:text-rose-400">
                    -£{cisDeduction.toFixed(2)}
                  </span>
                  <span className="text-sm font-bold text-slate-900 dark:text-white pt-1">
                    Estimated net (+ lodge)
                  </span>
                  <span className="text-right text-sm font-extrabold tabular-nums text-emerald-700 dark:text-emerald-400 pt-1">
                    £{netEstimated.toFixed(2)}
                  </span>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </>
  );
};
