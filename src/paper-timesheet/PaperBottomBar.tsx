import React, { useRef, useState } from 'react';
import {
  AlertTriangle,
  Calendar,
  Check,
  CheckCircle2,
  Download,
  Eraser,
  Expand,
  Eye,
  Maximize2,
  Minimize2,
  Minus,
  PenTool,
  Plus,
  Printer,
  Redo2,
  RotateCcw,
  Share2,
  Shrink,
  Trash2,
  Undo2,
  Wrench,
  X,
} from 'lucide-react';
import {
  calculatePaperDayHours,
  formatLongDate,
  getMondayIso,
} from './storage';
import type { PaperSheetData } from './types';

export type BottomMenuId = 'week' | 'clear' | 'view' | 'pdf' | null;

export type ZoomMode = 'fit' | number;

interface PaperBottomBarProps {
  sheet: PaperSheetData;
  activeMenu: BottomMenuId;
  onSetActiveMenu: (menu: BottomMenuId) => void;
  undoCount: number;
  redoCount: number;
  onUndo: () => void;
  onRedo: () => void;
  onUpdateSheet: (next: PaperSheetData, notice?: string) => void;
  onClearDaysOnly: () => void;
  onClearSignature: () => void;
  onClearAll: () => void;
  toolsOpen: boolean;
  onOpenTools: () => void;
  zoomMode: ZoomMode;
  effectiveScalePct: number;
  isFullScreen: boolean;
  onSelectZoom: (mode: ZoomMode) => void;
  onStepZoom: (deltaPct: number) => void;
  onToggleFullScreen: () => void;
  onResetView: () => void;
  pdfBusy: boolean;
  missingCount: number;
  onOpenCheck: () => void;
  onPdfAction: (action: 'send' | 'save' | 'print' | 'preview') => void;
}

export const PaperBottomBar: React.FC<PaperBottomBarProps> = ({
  sheet,
  activeMenu,
  onSetActiveMenu,
  undoCount,
  redoCount,
  onUndo,
  onRedo,
  onUpdateSheet,
  onClearDaysOnly,
  onClearSignature,
  onClearAll,
  toolsOpen,
  onOpenTools,
  zoomMode,
  effectiveScalePct,
  isFullScreen,
  onSelectZoom,
  onStepZoom,
  onToggleFullScreen,
  onResetView,
  pdfBusy,
  missingCount,
  onOpenCheck,
  onPdfAction,
}) => {
  const [confirmClearAll, setConfirmClearAll] = useState(false);
  const wcDateRef = useRef<HTMLInputElement | null>(null);
  const holdTimerRef = useRef<number | null>(null);
  const holdFiredRef = useRef(false);
  const lastPointerAtRef = useRef(0);

  const clearHold = () => {
    if (holdTimerRef.current !== null) {
      window.clearTimeout(holdTimerRef.current);
      holdTimerRef.current = null;
    }
  };

  const makePressHandlers = (onTap: () => void, onHold?: () => void) => ({
    onPointerDown: (e: React.PointerEvent) => {
      if (e.button !== 0) return;
      clearHold();
      holdFiredRef.current = false;
      if (!onHold) return;
      holdTimerRef.current = window.setTimeout(() => {
        holdFiredRef.current = true;
        lastPointerAtRef.current = Date.now();
        holdTimerRef.current = null;
        onHold();
      }, 360);
    },
    onPointerUp: () => {
      const fired = holdFiredRef.current;
      clearHold();
      lastPointerAtRef.current = Date.now();
      if (!fired) onTap();
    },
    onPointerLeave: () => {
      clearHold();
    },
    onPointerCancel: () => {
      clearHold();
    },
    onContextMenu: (e: React.MouseEvent) => {
      e.preventDefault();
    },
    onClick: () => {
      if (Date.now() - lastPointerAtRef.current < 450) {
        return;
      }
      onTap();
    },
    onKeyDown: (e: React.KeyboardEvent) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        lastPointerAtRef.current = Date.now();
        onTap();
      }
    },
  });

  const toggleMenu = (menu: Exclude<BottomMenuId, null>) => {
    setConfirmClearAll(false);
    onSetActiveMenu(activeMenu === menu ? null : menu);
  };

  const applyStandardTimes = (longWeek: boolean) => {
    const days = sheet.days.map((row, idx) => {
      const worked = longWeek || idx < 5;
      if (!worked) return row;
      const start = '07:30';
      const finish = '17:00';
      const lodge = longWeek ? (idx < 6 ? '50' : row.lodge) : idx < 5 ? '50' : row.lodge;
      return {
        ...row,
        start,
        finish,
        lodge,
        hours: calculatePaperDayHours(start, finish),
      };
    });
    onUpdateSheet(
      { ...sheet, days },
      longWeek ? 'Filled Long week Mon–Sun hours & £50 lodge.' : 'Filled Standard week Mon–Fri hours & £50 lodge.'
    );
    onSetActiveMenu(null);
  };

  const setMondayPreset = (offsetWeeks: number) => {
    const formatted = formatLongDate(getMondayIso(offsetWeeks));
    onUpdateSheet({ ...sheet, weekCommencing: formatted }, `W/C set to ${formatted}.`);
  };

  const isFit = zoomMode === 'fit';

  return (
    <>
      {/* Hidden native date picker for quick hold on Week button */}
      <input
        ref={wcDateRef}
        type="date"
        aria-label="Pick week commencing date"
        onChange={(e) => {
          const val = e.target.value;
          if (!val) return;
          const formatted = formatLongDate(val);
          onUpdateSheet({ ...sheet, weekCommencing: formatted }, `W/C set to ${formatted}.`);
        }}
        className="sr-only"
        tabIndex={-1}
      />

      {/* Backdrop for active thumb sheet */}
      {activeMenu && (
        <div
          aria-hidden="true"
          onClick={() => {
            setConfirmClearAll(false);
            onSetActiveMenu(null);
          }}
          className="fixed inset-0 z-40 bg-slate-950/35 backdrop-blur-[1px]"
        />
      )}

      {/* Upward Thumb Card right above the 5-button bar (compact uniform height across all 5 panels) */}
      {activeMenu && (
        <div
          role="dialog"
          aria-label="Quick controls"
          className="fixed left-2 right-2 sm:left-1/2 sm:-translate-x-1/2 sm:w-full sm:max-w-md z-50 bottom-[calc(4.35rem+env(safe-area-inset-bottom,0px))] h-[238px] max-h-[calc(100dvh-5.5rem-env(safe-area-inset-bottom,0px))] rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl flex flex-col overflow-hidden"
        >
          {/* Card 1: Week & Quick Fill */}
          {activeMenu === 'week' && (
            <div className="flex-1 overflow-y-auto p-3.5 flex flex-col justify-between gap-2.5">
              <div className="flex items-center justify-between shrink-0">
                <div>
                  <h3 className="text-sm font-extrabold text-slate-900 dark:text-slate-50">
                    Week & Sheet Details
                  </h3>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    One-tap date, names & quick hours fill
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onSetActiveMenu(null)}
                  aria-label="Close week card"
                  className="min-h-[36px] min-w-[36px] rounded-lg flex items-center justify-center text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="grid grid-cols-4 gap-1.5">
                <button
                  type="button"
                  onClick={() => setMondayPreset(-1)}
                  className="min-h-[42px] px-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-bold hover:bg-slate-100 dark:hover:bg-slate-700 cursor-pointer"
                >
                  Last Mon
                </button>
                <button
                  type="button"
                  onClick={() => setMondayPreset(0)}
                  className="min-h-[42px] px-2 rounded-xl bg-[#162d4b] text-white text-xs font-bold hover:bg-[#1e3d66] cursor-pointer"
                >
                  This Mon
                </button>
                <button
                  type="button"
                  onClick={() => setMondayPreset(1)}
                  className="min-h-[42px] px-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-bold hover:bg-slate-100 dark:hover:bg-slate-700 cursor-pointer"
                >
                  Next Mon
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const el = wcDateRef.current;
                    if (!el) return;
                    if (typeof el.showPicker === 'function') el.showPicker();
                    else el.click();
                  }}
                  className="min-h-[42px] px-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-bold flex items-center justify-center gap-1 hover:bg-slate-100 dark:hover:bg-slate-700 cursor-pointer"
                >
                  <Calendar className="w-3.5 h-3.5" />
                  Pick
                </button>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <input
                  type="text"
                  maxLength={80}
                  value={sheet.employee}
                  onChange={(e) => onUpdateSheet({ ...sheet, employee: e.target.value })}
                  placeholder="Employee name"
                  aria-label="Employee name"
                  className="min-h-[44px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs sm:text-sm font-medium"
                />
                <input
                  type="text"
                  maxLength={80}
                  value={sheet.foreman}
                  onChange={(e) => onUpdateSheet({ ...sheet, foreman: e.target.value })}
                  placeholder="Foreman name"
                  aria-label="Foreman name"
                  className="min-h-[44px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs sm:text-sm font-medium"
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => applyStandardTimes(false)}
                  className="min-h-[44px] px-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-xs font-bold cursor-pointer"
                >
                  Standard week Mon–Fri
                </button>
                <button
                  type="button"
                  onClick={() => applyStandardTimes(true)}
                  className="min-h-[44px] px-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-xs font-bold cursor-pointer"
                >
                  Long week Mon–Sun
                </button>
              </div>
            </div>
          )}

          {/* Card 2: Undo & Clear */}
          {activeMenu === 'clear' && (
            <div className="flex-1 overflow-y-auto p-3.5 flex flex-col justify-between gap-2.5">
              <div className="flex items-center justify-between shrink-0">
                <div>
                  <h3 className="text-sm font-extrabold text-slate-900 dark:text-slate-50">
                    Undo & Clear
                  </h3>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Tap Undo on bar anytime · Hold for Clear options
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onSetActiveMenu(null)}
                  aria-label="Close clear card"
                  className="min-h-[36px] min-w-[36px] rounded-lg flex items-center justify-center text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={undoCount === 0}
                  onClick={onUndo}
                  className="min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 disabled:opacity-40 text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Undo2 className="w-4 h-4" />
                  <span>Undo ({undoCount})</span>
                </button>
                <button
                  type="button"
                  disabled={redoCount === 0}
                  onClick={onRedo}
                  className="min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 disabled:opacity-40 text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Redo2 className="w-4 h-4" />
                  <span>Redo ({redoCount})</span>
                </button>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    onClearDaysOnly();
                    onSetActiveMenu(null);
                  }}
                  className="min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Eraser className="w-4 h-4" />
                  Clear days only
                </button>
                <button
                  type="button"
                  disabled={!sheet.signature}
                  onClick={() => {
                    onClearSignature();
                    onSetActiveMenu(null);
                  }}
                  className="min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 disabled:opacity-40 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <PenTool className="w-4 h-4" />
                  Clear signature
                </button>
              </div>

              {confirmClearAll ? (
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setConfirmClearAll(false)}
                    className="min-h-[44px] rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-bold cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setConfirmClearAll(false);
                      onClearAll();
                      onSetActiveMenu(null);
                    }}
                    className="min-h-[44px] rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Check className="w-4 h-4" />
                    Confirm clear all
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmClearAll(true)}
                  className="w-full min-h-[44px] rounded-xl border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/30 hover:bg-rose-100 dark:hover:bg-rose-950/50 text-rose-700 dark:text-rose-300 text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Trash2 className="w-4 h-4" />
                  Clear entire sheet
                </button>
              )}
            </div>
          )}

          {/* Card 3: Zoom, Fit 100% & Full Screen */}
          {activeMenu === 'view' && (
            <div className="flex-1 overflow-y-auto p-3.5 flex flex-col justify-between gap-2.5">
              <div className="flex items-center justify-between shrink-0">
                <div>
                  <h3 className="text-sm font-extrabold text-slate-900 dark:text-slate-50">
                    Zoom & Screen
                  </h3>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Current scale · <span className="tabular-nums font-bold">{effectiveScalePct}%</span>
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onSetActiveMenu(null)}
                  aria-label="Close zoom card"
                  className="min-h-[36px] min-w-[36px] rounded-lg flex items-center justify-center text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="grid grid-cols-4 gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    onSelectZoom('fit');
                    onSetActiveMenu(null);
                  }}
                  className={`min-h-[42px] px-2 rounded-xl border text-xs font-bold flex items-center justify-center gap-1 cursor-pointer ${
                    isFit
                      ? 'border-sky-500 bg-sky-50 text-sky-900 dark:bg-sky-950/50 dark:text-sky-200'
                      : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200'
                  }`}
                >
                  <Minimize2 className="w-3.5 h-3.5" />
                  Fit 100%
                </button>
                {[135, 175, 220].map((pct) => (
                  <button
                    key={pct}
                    type="button"
                    onClick={() => onSelectZoom(pct)}
                    className={`min-h-[42px] px-2 rounded-xl border text-xs font-bold tabular-nums cursor-pointer ${
                      zoomMode === pct
                        ? 'border-sky-500 bg-sky-50 text-sky-900 dark:bg-sky-950/50 dark:text-sky-200'
                        : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200'
                    }`}
                  >
                    {pct}%
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-4 gap-2 items-center">
                <button
                  type="button"
                  onClick={() => onStepZoom(-20)}
                  aria-label="Zoom out"
                  className="min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 flex items-center justify-center cursor-pointer"
                >
                  <Minus className="w-4 h-4" />
                </button>
                <div className="col-span-2 min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 flex items-center justify-center text-xs font-extrabold tabular-nums">
                  {isFit ? `Fit (${effectiveScalePct}%)` : `${effectiveScalePct}%`}
                </div>
                <button
                  type="button"
                  onClick={() => onStepZoom(20)}
                  aria-label="Zoom in"
                  className="min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 flex items-center justify-center cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                </button>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    onToggleFullScreen();
                    onSetActiveMenu(null);
                  }}
                  className={`min-h-[44px] px-3 rounded-xl border text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer ${
                    isFullScreen
                      ? 'border-sky-400 bg-sky-50 dark:bg-sky-950/50 text-sky-900 dark:text-sky-200'
                      : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800'
                  }`}
                >
                  {isFullScreen ? <Shrink className="w-4 h-4" /> : <Expand className="w-4 h-4" />}
                  {isFullScreen ? 'Exit Full Screen' : 'Full Screen'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onResetView();
                    onSetActiveMenu(null);
                  }}
                  className="min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <RotateCcw className="w-4 h-4" />
                  Fit to Screen
                </button>
              </div>
            </div>
          )}

          {/* Card 4: Share / Send / Save / Print PDF */}
          {activeMenu === 'pdf' && (
            <div className="flex-1 overflow-y-auto p-3.5 flex flex-col justify-between gap-2.5">
              <div className="flex items-center justify-between shrink-0">
                <div>
                  <h3 className="text-sm font-extrabold text-slate-900 dark:text-slate-50">
                    Check & Send PDF
                  </h3>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Official A4 SPV Paper Timesheet
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onSetActiveMenu(null)}
                  aria-label="Close share card"
                  className="min-h-[36px] min-w-[36px] rounded-lg flex items-center justify-center text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <button
                type="button"
                onClick={() => {
                  onSetActiveMenu(null);
                  onOpenCheck();
                }}
                className={`w-full min-h-[46px] px-4 rounded-xl border text-xs sm:text-sm font-bold flex items-center justify-between gap-2 cursor-pointer transition-colors ${
                  missingCount === 0
                    ? 'border-emerald-200 bg-emerald-50/85 text-emerald-950 hover:bg-emerald-100/80 dark:border-emerald-800/60 dark:bg-emerald-950/35 dark:text-emerald-100 dark:hover:bg-emerald-950/50'
                    : 'border-amber-200 bg-amber-50/85 text-amber-950 hover:bg-amber-100/80 dark:border-amber-800/60 dark:bg-amber-950/35 dark:text-amber-100 dark:hover:bg-amber-950/50'
                }`}
              >
                <span className="flex items-center gap-2">
                  {missingCount === 0 ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                  ) : (
                    <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
                  )}
                  {missingCount === 0 ? 'Check — All done' : `Check (${missingCount} missing)`}
                </span>
                <span className="text-[11px] font-semibold opacity-80">
                  {missingCount === 0 ? 'Ready' : 'View & highlight'}
                </span>
              </button>

              <button
                type="button"
                disabled={pdfBusy}
                onClick={() => onPdfAction('send')}
                className="w-full min-h-[48px] px-4 rounded-xl bg-[#162d4b] hover:bg-[#1e3d66] disabled:opacity-50 text-white text-sm font-bold flex items-center justify-center gap-2 cursor-pointer"
              >
                <Share2 className="w-4 h-4" />
                Send PDF (iPhone / Share Sheet)
              </button>

              <div className="grid grid-cols-3 gap-2">
                <button
                  type="button"
                  disabled={pdfBusy}
                  onClick={() => onPdfAction('save')}
                  className="min-h-[44px] px-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 disabled:opacity-50 text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Download className="w-4 h-4" />
                  Save PDF
                </button>
                <button
                  type="button"
                  disabled={pdfBusy}
                  onClick={() => onPdfAction('print')}
                  className="min-h-[44px] px-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 disabled:opacity-50 text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Printer className="w-4 h-4" />
                  Print
                </button>
                <button
                  type="button"
                  disabled={pdfBusy}
                  onClick={() => onPdfAction('preview')}
                  className="min-h-[44px] px-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 disabled:opacity-50 text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Eye className="w-4 h-4" />
                  Preview
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* 5-Button One-Handed Ergonomic Thumb Bottom Bar */}
      <nav
        aria-label="Paper Timesheet controls"
        className="fixed bottom-0 left-0 right-0 z-50 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border-t border-slate-200 dark:border-slate-800 pb-safe select-none"
      >
        <div className="max-w-xl mx-auto grid grid-cols-5 h-[58px] items-center px-1">
          {/* 1. Week / Sheet Details */}
          <button
            type="button"
            title="Tap: Week & Details · Hold: Date Picker"
            {...makePressHandlers(
              () => toggleMenu('week'),
              () => {
                const el = wcDateRef.current;
                if (el && typeof el.showPicker === 'function') el.showPicker();
                else toggleMenu('week');
              }
            )}
            className={`touch-none h-full min-h-[44px] rounded-xl flex flex-col items-center justify-center gap-0.5 cursor-pointer transition-colors ${
              activeMenu === 'week'
                ? 'text-[#162d4b] dark:text-amber-400 bg-slate-100/80 dark:bg-slate-800/80'
                : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <Calendar className="w-[19px] h-[19px]" />
            <span className="text-[10px] font-bold tracking-tight leading-none whitespace-nowrap">
              Week
            </span>
          </button>

          {/* 2. Undo (Tap) / Clear (Hold) */}
          <button
            type="button"
            title="Tap: Undo · Hold: Clear options"
            {...makePressHandlers(
              () => {
                if (activeMenu === 'clear') {
                  onSetActiveMenu(null);
                  return;
                }
                if (undoCount > 0) {
                  onUndo();
                } else {
                  toggleMenu('clear');
                }
              },
              () => toggleMenu('clear')
            )}
            className={`touch-none relative h-full min-h-[44px] rounded-xl flex flex-col items-center justify-center gap-0.5 cursor-pointer transition-colors ${
              activeMenu === 'clear'
                ? 'text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/40'
                : undoCount > 0
                  ? 'text-slate-800 dark:text-slate-100 hover:bg-slate-100/60 dark:hover:bg-slate-800/60'
                  : 'text-slate-500 dark:text-slate-400'
            }`}
          >
            <Undo2 className="w-[19px] h-[19px]" />
            <span className="text-[10px] font-bold tracking-tight leading-none whitespace-nowrap">
              {undoCount > 0 ? `Undo (${undoCount})` : 'Clear'}
            </span>
          </button>

          {/* 3. Center: Check / Send */}
          <button
            type="button"
            title="Check, Preview, Save, Print or Send PDF"
            {...makePressHandlers(() => toggleMenu('pdf'))}
            className="touch-none h-full min-h-[44px] flex items-center justify-center cursor-pointer"
          >
            <span
              className={`h-11 px-4 rounded-2xl flex flex-col items-center justify-center gap-0.5 shadow-sm transition-colors ${
                missingCount === 0
                  ? `bg-emerald-600 hover:bg-emerald-500 text-white ${
                      activeMenu === 'pdf' ? 'ring-2 ring-emerald-300 dark:ring-emerald-400' : ''
                    }`
                  : `bg-amber-500 hover:bg-amber-400 text-slate-950 ${
                      activeMenu === 'pdf' ? 'ring-2 ring-amber-300 dark:ring-amber-200' : ''
                    }`
              }`}
            >
              <span className="text-[11px] font-extrabold tracking-tight leading-none whitespace-nowrap">
                Check
              </span>
              <span className="text-[11px] font-extrabold tracking-tight leading-none whitespace-nowrap">
                Send
              </span>
            </span>
          </button>

          {/* 4. Tools */}
          <button
            type="button"
            title="Paper Tools"
            {...makePressHandlers(() => {
              onSetActiveMenu(null);
              onOpenTools();
            })}
            className={`touch-none h-full min-h-[44px] rounded-xl flex flex-col items-center justify-center gap-0.5 cursor-pointer transition-colors ${
              toolsOpen
                ? 'text-[#162d4b] dark:text-amber-400 bg-slate-100/80 dark:bg-slate-800/80'
                : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <Wrench className="w-[19px] h-[19px]" />
            <span className="text-[10px] font-bold tracking-tight leading-none whitespace-nowrap">
              Tools
            </span>
          </button>

          {/* 5. View / Zoom / Fit 100% / Full Screen */}
          <button
            type="button"
            title="Tap: Zoom & Fit 100% · Hold: Toggle Full Screen"
            {...makePressHandlers(
              () => toggleMenu('view'),
              () => {
                onSetActiveMenu(null);
                onToggleFullScreen();
              }
            )}
            className={`touch-none h-full min-h-[44px] rounded-xl flex flex-col items-center justify-center gap-0.5 cursor-pointer transition-colors ${
              activeMenu === 'view' || isFullScreen
                ? 'text-[#162d4b] dark:text-amber-400 bg-slate-100/80 dark:bg-slate-800/80'
                : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            {isFit ? (
              <Maximize2 className="w-[19px] h-[19px]" />
            ) : (
              <Minimize2 className="w-[19px] h-[19px]" />
            )}
            <span className="text-[10px] font-bold tracking-tight leading-none whitespace-nowrap tabular-nums">
              {isFit ? (isFullScreen ? 'Full' : 'Fit 100%') : `${effectiveScalePct}%`}
            </span>
          </button>
        </div>
      </nav>
    </>
  );
};
