import React, { useRef, useState } from 'react';
import {
  AlertTriangle,
  Calendar,
  Check,
  CheckCircle2,
  Download,
  Eraser,
  Eye,
  PenTool,
  Printer,
  Redo2,
  Share2,
  Trash2,
  Undo2,
  Wrench,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { MondayWeekStepper } from './MondayWeekStepper';
import {
  blankPaperRow,
  calculatePaperDayHours,
  formatLongDate,
  getMatchedMondayOffset,
  getMondayIso,
} from './storage';
import type { PaperSheetData } from './types';

export type BottomMenuId = 'week' | 'weekQuick' | 'clear' | 'pdf' | null;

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
  presetsOpen?: boolean;
  onOpenPresets?: () => void;
  zoomPercent: number;
  onToggleZoom: () => void;
  onResetZoom: () => void;
  pdfBusy: boolean;
  missingCount: number;
  checkOpen?: boolean;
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
  presetsOpen = false,
  onOpenPresets,
  zoomPercent,
  onToggleZoom,
  onResetZoom,
  pdfBusy,
  missingCount,
  checkOpen = false,
  onOpenCheck,
  onPdfAction,
}) => {
  const [confirmClearAll, setConfirmClearAll] = useState(false);
  const [pickMondayOpen, setPickMondayOpen] = useState(false);
  const holdTimerRef = useRef<number | null>(null);
  const holdFiredRef = useRef(false);
  const lastHoldAtRef = useRef(0);
  const pressOriginRef = useRef<{ x: number; y: number; pointerId: number } | null>(null);

  const clearHold = () => {
    if (holdTimerRef.current !== null) {
      window.clearTimeout(holdTimerRef.current);
      holdTimerRef.current = null;
    }
    pressOriginRef.current = null;
  };

  const makePressHandlers = (onTap: () => void, onHold?: () => void) => ({
    onPointerDown: (e: React.PointerEvent<HTMLButtonElement>) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      clearHold();
      holdFiredRef.current = false;
      pressOriginRef.current = { x: e.clientX, y: e.clientY, pointerId: e.pointerId };
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // ignore if pointer capture is unsupported
      }
      if (!onHold) return;
      holdTimerRef.current = window.setTimeout(() => {
        holdFiredRef.current = true;
        lastHoldAtRef.current = Date.now();
        holdTimerRef.current = null;
        pressOriginRef.current = null;
        if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
          navigator.vibrate(14);
        }
        onHold();
      }, 280);
    },
    onPointerMove: (e: React.PointerEvent<HTMLButtonElement>) => {
      const origin = pressOriginRef.current;
      if (!origin || origin.pointerId !== e.pointerId || holdTimerRef.current === null) return;
      if (Math.hypot(e.clientX - origin.x, e.clientY - origin.y) > 24) {
        clearHold();
      }
    },
    onPointerUp: (e: React.PointerEvent<HTMLButtonElement>) => {
      clearHold();
      try {
        if (e.currentTarget.hasPointerCapture(e.pointerId)) {
          e.currentTarget.releasePointerCapture(e.pointerId);
        }
      } catch {
        // ignore
      }
    },
    onPointerCancel: () => {
      clearHold();
    },
    onContextMenu: (e: React.MouseEvent) => {
      e.preventDefault();
      e.stopPropagation();
    },
    onClick: (e: React.MouseEvent) => {
      if (holdFiredRef.current || Date.now() - lastHoldAtRef.current < 550) {
        e.preventDefault();
        e.stopPropagation();
        holdFiredRef.current = false;
        return;
      }
      onTap();
    },
    onKeyDown: (e: React.KeyboardEvent) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        onTap();
      }
    },
  });

  const toggleMenu = (menu: Exclude<BottomMenuId, null>) => {
    setConfirmClearAll(false);
    setPickMondayOpen(false);
    onSetActiveMenu(activeMenu === menu ? null : menu);
  };

  const selectWeekOffset = (offsetWeeks: number) => {
    const formatted = formatLongDate(getMondayIso(offsetWeeks));
    onUpdateSheet({ ...sheet, weekCommencing: formatted }, `W/C set to ${formatted}.`);
  };

  const matchedWeekOffset = getMatchedMondayOffset(sheet.weekCommencing);

  const applyStandardTimes = (longWeek: boolean) => {
    const days = sheet.days.map((row, idx) => {
      if (longWeek) {
        const start = '07:00';
        const finish = '19:00';
        return {
          ...row,
          start,
          finish,
          lodge: '£50',
          hours: calculatePaperDayHours(start, finish),
        };
      }

      if (idx >= 5) {
        return blankPaperRow();
      }

      const start = '07:00';
      const finish = idx < 4 ? '19:00' : '16:30';
      const lodge = idx < 4 ? '£50' : '';
      return {
        ...row,
        start,
        finish,
        lodge,
        hours: calculatePaperDayHours(start, finish),
      };
    });
    onUpdateSheet({ ...sheet, totalLodge: '', totalHours: '', days });
    onSetActiveMenu(null);
  };

  const isZoomed = zoomPercent > 105;

  return (
    <>

      {/* Backdrop for active thumb sheet */}
      {activeMenu && (
        <div
          aria-hidden="true"
          onClick={() => {
            setConfirmClearAll(false);
            setPickMondayOpen(false);
            onSetActiveMenu(null);
          }}
          className="fixed inset-0 z-40 bg-slate-950/35 backdrop-blur-[1px]"
        />
      )}

      {/* Upward Thumb Card right above the 5-button bar */}
      {activeMenu && (
        <div
          role="dialog"
          aria-label={activeMenu === 'weekQuick' ? 'Quick week switcher' : 'Quick controls'}
          className={`fixed left-2 right-2 sm:left-1/2 sm:-translate-x-1/2 sm:w-full sm:max-w-md z-50 bottom-[calc(4.35rem+env(safe-area-inset-bottom,0px))] ${
            activeMenu === 'weekQuick' ? '' : 'h-[238px]'
          } max-h-[calc(100dvh-5.5rem-env(safe-area-inset-bottom,0px))] rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl flex flex-col overflow-hidden`}
        >
          {/* Quick Week Switcher (Hold Week button: back & forth Mondays only) */}
          {activeMenu === 'weekQuick' && (
            <div className="p-3 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-extrabold text-slate-900 dark:text-slate-50">
                  Switch Week
                </h3>
                <button
                  type="button"
                  onClick={() => onSetActiveMenu(null)}
                  aria-label="Close week switcher"
                  className="min-h-[32px] min-w-[32px] rounded-lg flex items-center justify-center text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <MondayWeekStepper
                weekCommencing={sheet.weekCommencing}
                onSelectMonday={(formatted) =>
                  onUpdateSheet({ ...sheet, weekCommencing: formatted })
                }
                onConfirmCenter={() => onSetActiveMenu(null)}
              />
            </div>
          )}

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

              {pickMondayOpen ? (
                <div className="flex items-center gap-1.5">
                  <div className="flex-1 min-w-0">
                    <MondayWeekStepper
                      weekCommencing={sheet.weekCommencing}
                      onSelectMonday={(formatted) =>
                        onUpdateSheet(
                          { ...sheet, weekCommencing: formatted },
                          `W/C set to ${formatted}.`
                        )
                      }
                      onConfirmCenter={() => setPickMondayOpen(false)}
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => setPickMondayOpen(false)}
                    className="min-h-[44px] px-2.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-xs font-bold text-slate-900 cursor-pointer shrink-0"
                  >
                    Back
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-4 gap-1.5">
                  <button
                    type="button"
                    onClick={() => selectWeekOffset(0)}
                    className={`min-h-[44px] px-1.5 rounded-xl text-[11px] font-bold leading-tight cursor-pointer transition-colors ${
                      matchedWeekOffset === 0
                        ? 'border-2 border-slate-900 bg-white text-slate-950 shadow-xs'
                        : 'border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-700'
                    }`}
                  >
                    This Week
                  </button>
                  <button
                    type="button"
                    onClick={() => selectWeekOffset(-1)}
                    className={`min-h-[44px] px-1.5 rounded-xl text-[11px] font-bold leading-tight cursor-pointer transition-colors ${
                      matchedWeekOffset === -1
                        ? 'border-2 border-slate-900 bg-white text-slate-950 shadow-xs'
                        : 'border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-700'
                    }`}
                  >
                    Last Week
                  </button>
                  <button
                    type="button"
                    onClick={() => selectWeekOffset(-2)}
                    className={`min-h-[44px] px-1.5 rounded-xl text-[11px] font-bold leading-tight cursor-pointer transition-colors ${
                      matchedWeekOffset === -2
                        ? 'border-2 border-slate-900 bg-white text-slate-950 shadow-xs'
                        : 'border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-700'
                    }`}
                  >
                    2 Weeks Ago
                  </button>
                  <button
                    type="button"
                    onClick={() => setPickMondayOpen(true)}
                    className={`min-h-[44px] px-1.5 rounded-xl text-[11px] font-bold leading-tight flex items-center justify-center gap-1 cursor-pointer transition-colors ${
                      matchedWeekOffset === -3
                        ? 'border-2 border-slate-900 bg-white text-slate-950 shadow-xs'
                        : 'border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-700'
                    }`}
                  >
                    <Calendar className="w-3.5 h-3.5 shrink-0" />
                    <span>Pick</span>
                  </button>
                </div>
              )}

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

          {/* Card 3: Share / Save / Print / Preview PDF */}
          {activeMenu === 'pdf' && (
            <div className="flex-1 overflow-y-auto p-3.5 flex flex-col justify-between gap-2.5">
              <div className="flex items-center justify-between shrink-0">
                <div>
                  <h3 className="text-sm font-extrabold text-slate-900 dark:text-slate-50">
                    Share & PDF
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
                Share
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
        className="fixed bottom-0 left-0 right-0 z-50 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border-t border-slate-200 dark:border-slate-800 pb-safe select-none paper-no-select"
      >
        <div className="max-w-xl mx-auto grid grid-cols-5 h-[58px] items-center px-1">
          {/* 1. Week / Sheet Details (Tap) · Quick Week Switch (Hold) */}
          <button
            type="button"
            title="Tap: Week & Details · Hold: Quick Week Switch"
            {...makePressHandlers(
              () => {
                if (activeMenu === 'week' || activeMenu === 'weekQuick') {
                  setConfirmClearAll(false);
                  setPickMondayOpen(false);
                  onSetActiveMenu(null);
                  return;
                }
                toggleMenu('week');
              },
              () => toggleMenu('weekQuick')
            )}
            className={`touch-none select-none [&>*]:pointer-events-none active:scale-95 h-full min-h-[44px] rounded-xl flex flex-col items-center justify-center gap-0.5 cursor-pointer transition-all ${
              activeMenu === 'week' || activeMenu === 'weekQuick'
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
            className={`touch-none select-none [&>*]:pointer-events-none active:scale-95 relative h-full min-h-[44px] rounded-xl flex flex-col items-center justify-center gap-0.5 cursor-pointer transition-all ${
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

          {/* 3. Center: Check (yellow) / Share (green); Hold for PDF menu */}
          <button
            type="button"
            title={
              missingCount === 0
                ? 'Tap: Share · Hold: Save, Print, Preview'
                : 'Tap: Check missing · Hold: Share, Save, Print, Preview'
            }
            {...makePressHandlers(
              () => {
                if (activeMenu === 'pdf') {
                  onSetActiveMenu(null);
                  return;
                }
                if (missingCount > 0) {
                  onSetActiveMenu(null);
                  onOpenCheck();
                } else {
                  onPdfAction('send');
                }
              },
              () => toggleMenu('pdf')
            )}
            className="touch-none select-none [&>*]:pointer-events-none active:scale-95 h-full min-h-[44px] flex items-center justify-center cursor-pointer transition-transform"
          >
            <span
              className={`h-11 min-w-[74px] px-4 rounded-2xl flex items-center justify-center shadow-sm transition-colors ${
                missingCount === 0
                  ? `bg-emerald-600 hover:bg-emerald-500 text-white ${
                      activeMenu === 'pdf' ? 'ring-2 ring-emerald-300 dark:ring-emerald-400' : ''
                    }`
                  : `bg-amber-500 hover:bg-amber-400 text-slate-950 ${
                      activeMenu === 'pdf' || checkOpen
                        ? 'ring-2 ring-amber-300 dark:ring-amber-200'
                        : ''
                    }`
              }`}
            >
              <span className="text-xs font-extrabold tracking-tight leading-none whitespace-nowrap">
                {missingCount === 0 ? 'Share' : 'Check'}
              </span>
            </span>
          </button>

          {/* 4. Zoom Sheet (Tap: 220% <-> 100%, Hold: 300% Full Screen) */}
          <button
            type="button"
            title={!isZoomed ? 'Tap: Zoom 220% · Hold: 300% Full Screen' : 'Tap: Zoom 100% · Hold: 300% Full Screen'}
            {...makePressHandlers(
              () => {
                onSetActiveMenu(null);
                onToggleZoom();
              },
              () => {
                onSetActiveMenu(null);
                onResetZoom();
              }
            )}
            className={`touch-none select-none [&>*]:pointer-events-none active:scale-95 h-full min-h-[44px] rounded-xl flex flex-col items-center justify-center gap-0.5 cursor-pointer transition-all ${
              isZoomed
                ? 'text-[#162d4b] dark:text-amber-400 bg-slate-100/80 dark:bg-slate-800/80'
                : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            {isZoomed ? (
              <ZoomOut className="w-[19px] h-[19px] -scale-x-100" />
            ) : (
              <ZoomIn className="w-[19px] h-[19px] -scale-x-100" />
            )}
            <span className="text-[10px] font-bold tracking-tight leading-none whitespace-nowrap">
              Zoom
            </span>
          </button>

          {/* 5. Tools (Tap: Saved Work & Sites / Hold: Pay, Theme, Copy & History) */}
          <button
            type="button"
            title="Tap: Saved Work & Sites · Hold: Pay, Theme & History"
            {...makePressHandlers(
              () => {
                onSetActiveMenu(null);
                onOpenPresets?.();
              },
              () => {
                onSetActiveMenu(null);
                onOpenTools();
              }
            )}
            className={`touch-none select-none [&>*]:pointer-events-none active:scale-95 h-full min-h-[44px] rounded-xl flex flex-col items-center justify-center gap-0.5 cursor-pointer transition-all ${
              toolsOpen || presetsOpen
                ? 'text-[#162d4b] dark:text-amber-400 bg-slate-100/80 dark:bg-slate-800/80'
                : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <Wrench className="w-[19px] h-[19px]" />
            <span className="text-[10px] font-bold tracking-tight leading-none whitespace-nowrap">
              Tools
            </span>
          </button>
        </div>
      </nav>
    </>
  );
};
