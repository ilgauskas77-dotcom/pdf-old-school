import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, ArrowDown, ArrowRight, Calendar, Info, Loader2, Lock, LogOut, Trash2, X } from 'lucide-react';
import { PaperAboutModal } from './PaperAboutModal';
import { PaperBottomBar, type BottomMenuId } from './PaperBottomBar';
import { PaperCheckModal } from './PaperCheckModal';
import { PaperPdfPreviewModal } from './PaperPdfPreviewModal';
import { PaperSignatureDialog } from './PaperSignatureDialog';
import { PaperToolsSheet } from './PaperToolsSheet';
import {
  createPaperSheetPdf,
  downloadPaperPdf,
  printPaperPdf,
  renderBlankPaperTemplateImage,
  sharePaperPdfOnDevice,
} from './pdfExport';
import {
  PAPER_DAYS,
  applyPaperThemeMode,
  blankPaperAppSheet,
  blankPaperRow,
  calculatePaperDayHours,
  clonePaperSheet,
  computePaperAppTotals,
  formatHoursDisplay,
  formatLodgeDisplay,
  formatLodgeOnBlur,
  formatLongDate,
  formatTimeOnBlur,
  getPaperMissingItems,
  loadPaperAppSheet,
  loadPaperThemeMode,
  sanitizeHoursTyping,
  sanitizeLodgeTyping,
  sanitizeTimeTyping,
  savePaperAppSheet,
  savePaperThemeMode,
  timeToMinutes,
} from './storage';
import type {
  PaperDayRow,
  PaperMissingItem,
  PaperSheetData,
  PaperThemeMode,
  PaperTimesheetAppProps,
} from './types';

// Exact A4 point coordinates matching /assets/SPV-Blank-Timesheet.pdf
const PDF_W = 595.2756;
const PDF_H = 841.8898;
const COLS = [36, 54, 108, 156, 192, 228, 292, 426, 560] as const;
const ROW_TOP = 672;
const ROW_HEIGHT = 78;

const pctX = (x: number) => `${(x / PDF_W) * 100}%`;
const pctY = (pdfTop: number) => `${((PDF_H - pdfTop) / PDF_H) * 100}%`;
const pctW = (w: number) => `${(w / PDF_W) * 100}%`;
const pctH = (h: number) => `${(h / PDF_H) * 100}%`;

interface DragFillState {
  sourceKey: string;
  sourceField: keyof PaperDayRow;
  sourceValue: string;
  visitedKeys: string[];
  startedFromHandle?: boolean;
  handleDirection?: 'down' | 'right';
}

type ClearCellTarget =
  | {
      kind: 'day';
      dayIndex: number;
      field: keyof PaperDayRow;
      label: string;
      preview: string;
    }
  | {
      kind: 'sheet';
      field: 'employee' | 'weekCommencing' | 'foreman' | 'signature' | 'totalLodge' | 'totalHours';
      label: string;
      preview: string;
    };

const DAY_FIELD_LABELS: Record<keyof PaperDayRow, string> = {
  start: 'Start time',
  finish: 'Finish time',
  lodge: 'Lodge',
  hours: 'Hours',
  location: 'Job No & Site',
  amWork: 'Morning work',
  pmWork: 'Afternoon work',
};

function isWorkField(field: keyof PaperDayRow): boolean {
  return field === 'amWork' || field === 'pmWork';
}

function canDragCopyTo(sourceField: keyof PaperDayRow, targetField: keyof PaperDayRow): boolean {
  if (isWorkField(sourceField)) return isWorkField(targetField);
  return sourceField === targetField;
}

function normalizeCellValue(field: keyof PaperDayRow, raw: string): string {
  if (field === 'start' || field === 'finish') {
    return formatTimeOnBlur(raw) || raw;
  }
  if (field === 'lodge') {
    return formatLodgeOnBlur(raw) || raw;
  }
  return raw;
}

function resetDocZoom(): void {
  const viewportMeta = document.querySelector('meta[name="viewport"]');
  if (viewportMeta) {
    const base = viewportMeta.getAttribute('content') || '';
    if (base) {
      viewportMeta.setAttribute('content', `${base}, maximum-scale=1.0`);
      window.setTimeout(() => viewportMeta.setAttribute('content', base), 60);
    }
  }
}

interface CenteredPaperTextareaProps {
  cellKey: string;
  focusKey: string;
  ariaLabel: string;
  maxLength: number;
  value: string;
  onFocusEdit: () => void;
  onBlurEdit: () => void;
  onChange: (value: string) => void;
  boxStyle: React.CSSProperties;
  textStyle: React.CSSProperties;
  boxClassName: string;
  textClassName: string;
  isMissing?: boolean;
  isDragSource: boolean;
  isDragTarget: boolean;
  isHoldClearing?: boolean;
  dragPreviewText: string | null;
  showDownHandle?: boolean;
  onStartDownHandle: (e: React.PointerEvent<HTMLButtonElement>) => void;
  onStartRightHandle?: (e: React.PointerEvent<HTMLButtonElement>) => void;
  onCellPointerDown: (e: React.PointerEvent<HTMLDivElement>) => void;
  shouldAllowClickFocus: (focusKey?: string) => boolean;
}

const CenteredPaperTextarea: React.FC<CenteredPaperTextareaProps> = ({
  cellKey,
  focusKey,
  ariaLabel,
  maxLength,
  value,
  onFocusEdit,
  onBlurEdit,
  onChange,
  boxStyle,
  textStyle,
  boxClassName,
  textClassName,
  isMissing = false,
  isDragSource,
  isDragTarget,
  isHoldClearing = false,
  dragPreviewText,
  showDownHandle = true,
  onStartDownHandle,
  onStartRightHandle,
  onCellPointerDown,
  shouldAllowClickFocus,
}) => {
  const ref = useRef<HTMLTextAreaElement | null>(null);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${el.scrollHeight}px`;
  }, [value, textStyle.fontSize, boxStyle.width, boxStyle.height]);

  const showPreview = isDragTarget && !isDragSource && !value.trim() && dragPreviewText;

  return (
    <div
      data-paper-cell={cellKey}
      onPointerDown={onCellPointerDown}
      onClick={(e) => {
        if (!shouldAllowClickFocus(focusKey)) {
          e.preventDefault();
          return;
        }
        ref.current?.focus();
      }}
      style={boxStyle}
      className={`group/cell absolute flex items-center cursor-text overflow-hidden focus-within:bg-sky-500/[0.09] focus-within:ring-1 focus-within:ring-inset focus-within:ring-sky-600/45 ${boxClassName} ${
        isHoldClearing
          ? 'ring-2 ring-inset ring-rose-500 bg-rose-500/15'
          : isDragSource
            ? 'ring-2 ring-inset ring-sky-600 bg-sky-500/15'
            : isDragTarget
              ? 'ring-2 ring-inset ring-sky-500 bg-sky-500/20'
              : isMissing
                ? 'ring-2 ring-inset ring-rose-500/80 bg-rose-500/[0.11]'
                : ''
      }`}
    >
      {showPreview ? (
        <div
          style={textStyle}
          className={`w-full max-h-full overflow-hidden text-left opacity-55 pointer-events-none select-none whitespace-pre-wrap break-words ${textClassName}`}
        >
          {dragPreviewText}
        </div>
      ) : (
        <textarea
          ref={ref}
          data-paper-focus={focusKey}
          rows={1}
          aria-label={ariaLabel}
          maxLength={maxLength}
          value={value}
          onFocus={(e) => {
            if (!shouldAllowClickFocus(focusKey)) {
              e.currentTarget.blur();
              return;
            }
            onFocusEdit();
          }}
          onBlur={onBlurEdit}
          onChange={(e) => onChange(e.target.value)}
          style={textStyle}
          className={`w-full max-h-full bg-transparent resize-none overflow-y-auto focus:outline-none text-left ${textClassName}`}
        />
      )}

      {showDownHandle && value.trim().length > 0 && !isDragTarget && (
        <button
          type="button"
          tabIndex={-1}
          data-no-doubletap="true"
          aria-label={`Copy ${ariaLabel} down`}
          title="Tap to copy down or drag across cells"
          onPointerDown={onStartDownHandle}
          className="absolute bottom-0 left-1/2 -translate-x-1/2 px-5 pt-2 pb-0.5 touch-none cursor-pointer z-10 opacity-0 pointer-events-none group-focus-within/cell:opacity-100 group-focus-within/cell:pointer-events-auto md:group-hover/cell:opacity-100 md:group-hover/cell:pointer-events-auto transition-opacity"
        >
          <span className="flex items-center justify-center w-3.5 h-3.5 rounded-full bg-emerald-600 border border-white text-white shadow-xs">
            <ArrowDown className="w-2.5 h-2.5 stroke-[2.75]" />
          </span>
        </button>
      )}

      {onStartRightHandle && value.trim().length > 0 && !isDragTarget && (
        <button
          type="button"
          tabIndex={-1}
          data-no-doubletap="true"
          aria-label={`Copy ${ariaLabel} right`}
          title="Tap to copy to afternoon or drag across cells"
          onPointerDown={onStartRightHandle}
          className="absolute right-0 top-1/2 -translate-y-1/2 pl-3.5 pr-0.5 py-2.5 touch-none cursor-pointer z-10 opacity-0 pointer-events-none group-focus-within/cell:opacity-100 group-focus-within/cell:pointer-events-auto md:group-hover/cell:opacity-100 md:group-hover/cell:pointer-events-auto transition-opacity"
        >
          <span className="flex items-center justify-center w-3.5 h-3.5 rounded-full bg-emerald-600 border border-white text-white shadow-xs">
            <ArrowRight className="w-2.5 h-2.5 stroke-[2.75]" />
          </span>
        </button>
      )}
    </div>
  );
};

export const PaperTimesheetApp: React.FC<PaperTimesheetAppProps> = ({
  embedded = false,
  onExit,
  onLockAndExit,
  onPullExternalSheet,
  onDownloadZip,
}) => {
  const [sheet, setSheet] = useState<PaperSheetData>(() => loadPaperAppSheet());
  const sheetRef = useRef<PaperSheetData>(sheet);
  sheetRef.current = sheet;

  const undoStackRef = useRef<PaperSheetData[]>([]);
  const redoStackRef = useRef<PaperSheetData[]>([]);
  const typingUndoCapturedRef = useRef(false);
  const [historyTick, setHistoryTick] = useState(0);

  const [bgImage, setBgImage] = useState<string | null>(null);
  const [bgError, setBgError] = useState('');

  const [zoomPercent, setZoomPercent] = useState<number>(100);
  const zoomPercentRef = useRef<number>(100);
  zoomPercentRef.current = zoomPercent;
  const [isFullScreen, setIsFullScreen] = useState(false);
  const [deskSize, setDeskSize] = useState<{ width: number; height: number } | null>(null);

  const [activeMenu, setActiveMenu] = useState<BottomMenuId>(null);
  const [toolsOpen, setToolsOpen] = useState(false);
  const [signatureOpen, setSignatureOpen] = useState(false);
  const [checkOpen, setCheckOpen] = useState(false);
  const [aboutOpen, setAboutOpen] = useState(false);
  const [showMissingHighlights, setShowMissingHighlights] = useState(false);

  const [pdfBusy, setPdfBusy] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [previewBlob, setPreviewBlob] = useState<Blob | null>(null);
  const [previewFilename, setPreviewFilename] = useState('SPV_Timesheet.pdf');

  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const [dragFill, setDragFill] = useState<DragFillState | null>(null);
  const dragFillRef = useRef<DragFillState | null>(null);
  const longPressTimerRef = useRef<number | null>(null);
  const longPressOriginRef = useRef<{ x: number; y: number } | null>(null);
  const holdClearTimerRef = useRef<number | null>(null);
  const holdClearTargetRef = useRef<ClearCellTarget | null>(null);
  const [holdClearKey, setHoldClearKey] = useState<string | null>(null);
  const holdClearKeyRef = useRef<string | null>(null);
  const [pendingClearTarget, setPendingClearTarget] = useState<ClearCellTarget | null>(null);
  const suppressClickUntilRef = useRef(0);
  const programmaticFocusKeyRef = useRef<string | null>(null);

  const rootRef = useRef<HTMLDivElement | null>(null);
  const deskRef = useRef<HTMLDivElement | null>(null);
  const sheetWrapperRef = useRef<HTMLDivElement | null>(null);
  const wcDateInputRef = useRef<HTMLInputElement | null>(null);
  const pendingScrollAnchorRef = useRef<
    | { reset: true }
    | { normX: number; normY: number; screenOffsetX: number; screenOffsetY: number }
    | null
  >(null);
  const pinchStateRef = useRef<{
    active: boolean;
    startDist: number;
    startPercent: number;
    anchorSheetX: number;
    anchorSheetY: number;
    normX: number;
    normY: number;
    baseOffsetX: number;
    baseOffsetY: number;
    lastMidDeskX: number;
    lastMidDeskY: number;
    lastPercent: number;
  } | null>(null);
  const tapCandidateRef = useRef<{
    x: number;
    y: number;
    time: number;
    pointerId: number;
    pointerType: string;
    wasFocusedText: boolean;
  } | null>(null);
  const lastTapRef = useRef<{ x: number; y: number; time: number } | null>(null);

  const showToast = useCallback((msg: string) => {
    setToastMsg(msg);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToastMsg(null), 3400);
  }, []);

  const [themeMode, setThemeMode] = useState<PaperThemeMode>(() => loadPaperThemeMode());

  useEffect(() => {
    applyPaperThemeMode(themeMode);
    savePaperThemeMode(themeMode);
    if (themeMode !== 'auto') return;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = () => applyPaperThemeMode('auto');
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, [themeMode]);

  // Load blank SPV PDF background image once
  useEffect(() => {
    let cancelled = false;
    renderBlankPaperTemplateImage()
      .then((url) => {
        if (!cancelled) setBgImage(url);
      })
      .catch(() => {
        if (!cancelled) setBgError('Could not load /assets/SPV-Blank-Timesheet.pdf');
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // Always start fitted 100% cleanly & prevent Safari two-finger gesture viewport zoom
  useEffect(() => {
    setZoomPercent(100);
    resetDocZoom();
    deskRef.current?.scrollTo({ top: 0, left: 0, behavior: 'auto' });

    const onPageShow = () => {
      setZoomPercent(100);
      resetDocZoom();
      deskRef.current?.scrollTo({ top: 0, left: 0, behavior: 'auto' });
    };
    const preventGesture = (e: Event) => {
      e.preventDefault();
    };
    const desk = deskRef.current;
    const onSelectStart = (e: Event) => {
      const target = e.target;
      const isFocusedText =
        (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement) &&
        document.activeElement === target &&
        !dragFillRef.current &&
        !holdClearKeyRef.current &&
        !pinchStateRef.current?.active;
      if (!isFocusedText) {
        e.preventDefault();
      }
    };
    window.addEventListener('pageshow', onPageShow);
    document.addEventListener('gesturestart', preventGesture);
    document.addEventListener('gesturechange', preventGesture);
    desk?.addEventListener('selectstart', onSelectStart);
    return () => {
      window.removeEventListener('pageshow', onPageShow);
      document.removeEventListener('gesturestart', preventGesture);
      document.removeEventListener('gesturechange', preventGesture);
      desk?.removeEventListener('selectstart', onSelectStart);
    };
  }, []);

  // Measure sheet container accurately on resize / fullscreen changes
  useLayoutEffect(() => {
    const el = deskRef.current;
    if (!el) return;

    const measure = () => {
      const cs = window.getComputedStyle(el);
      const padX = parseFloat(cs.paddingLeft) + parseFloat(cs.paddingRight);
      const padY = parseFloat(cs.paddingTop) + parseFloat(cs.paddingBottom);
      const width = Math.max(0, Math.floor(el.clientWidth - padX - 2));
      const height = Math.max(0, Math.floor(el.clientHeight - padY - 2));
      setDeskSize((prev) =>
        prev && prev.width === width && prev.height === height ? prev : { width, height }
      );
    };

    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    window.addEventListener('resize', measure);
    return () => {
      ro.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, [isFullScreen, zoomPercent <= 105]);

  useEffect(() => {
    const onFsChange = () => {
      if (!document.fullscreenElement) {
        setIsFullScreen((was) => {
          if (was) {
            pendingScrollAnchorRef.current = { reset: true };
            setZoomPercent(100);
            resetDocZoom();
            deskRef.current?.scrollTo({ top: 0, left: 0, behavior: 'auto' });
          }
          return false;
        });
      }
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  const pushHistorySnapshot = useCallback((snapshot: PaperSheetData) => {
    undoStackRef.current = [...undoStackRef.current.slice(-49), clonePaperSheet(snapshot)];
    redoStackRef.current = [];
    setHistoryTick((t) => t + 1);
  }, []);

  const commitSheetWithHistory = useCallback(
    (next: PaperSheetData, notice?: string) => {
      pushHistorySnapshot(sheetRef.current);
      typingUndoCapturedRef.current = false;
      setSheet(next);
      savePaperAppSheet(next);
      if (notice) showToast(notice);
    },
    [pushHistorySnapshot, showToast]
  );

  // Used during character-by-character typing (captures snapshot on first keystroke in focused field)
  const commitTypingChange = useCallback(
    (next: PaperSheetData) => {
      if (!typingUndoCapturedRef.current) {
        pushHistorySnapshot(sheetRef.current);
        typingUndoCapturedRef.current = true;
      }
      setSheet(next);
      savePaperAppSheet(next);
    },
    [pushHistorySnapshot]
  );

  const handleFieldFocus = () => {
    typingUndoCapturedRef.current = false;
  };

  const handleFieldBlur = () => {
    typingUndoCapturedRef.current = false;
  };

  const handleUndo = useCallback(() => {
    const stack = undoStackRef.current;
    if (!stack.length) return;
    const prev = stack[stack.length - 1];
    undoStackRef.current = stack.slice(0, -1);
    redoStackRef.current = [...redoStackRef.current.slice(-49), clonePaperSheet(sheetRef.current)];
    typingUndoCapturedRef.current = false;
    setSheet(prev);
    savePaperAppSheet(prev);
    setHistoryTick((t) => t + 1);
    showToast('Undid last change.');
  }, [showToast]);

  const handleRedo = useCallback(() => {
    const stack = redoStackRef.current;
    if (!stack.length) return;
    const next = stack[stack.length - 1];
    redoStackRef.current = stack.slice(0, -1);
    undoStackRef.current = [...undoStackRef.current.slice(-49), clonePaperSheet(sheetRef.current)];
    typingUndoCapturedRef.current = false;
    setSheet(next);
    savePaperAppSheet(next);
    setHistoryTick((t) => t + 1);
    showToast('Redid change.');
  }, [showToast]);

  const handleClearDaysOnly = () => {
    const next: PaperSheetData = {
      ...sheetRef.current,
      totalLodge: '',
      totalHours: '',
      days: Array.from({ length: 7 }, blankPaperRow),
    };
    commitSheetWithHistory(next, 'Cleared day rows (kept name & week).');
  };

  const handleClearSignature = () => {
    if (!sheetRef.current.signature) return;
    commitSheetWithHistory({ ...sheetRef.current, signature: null }, 'Signature cleared.');
  };

  const handleClearAll = () => {
    commitSheetWithHistory(blankPaperAppSheet(sheetRef.current.inkColor), 'Paper sheet cleared.');
  };

  const updateDayField = (dayIndex: number, field: keyof PaperDayRow, value: string) => {
    const days = sheetRef.current.days.map((row, i) =>
      i === dayIndex ? { ...row, [field]: value } : row
    );
    commitTypingChange({ ...sheetRef.current, days });
  };

  const handleTimeChange = (dayIndex: number, field: 'start' | 'finish', rawValue: string) => {
    const val = sanitizeTimeTyping(rawValue);
    const days = sheetRef.current.days.map((row, i) => {
      if (i !== dayIndex) return row;
      const nextStart = field === 'start' ? val : row.start;
      const nextFinish = field === 'finish' ? val : row.finish;
      const nextHours = calculatePaperDayHours(nextStart, nextFinish);
      return { ...row, [field]: val, hours: nextHours };
    });
    commitTypingChange({ ...sheetRef.current, days });
  };

  const handleTimeBlur = (dayIndex: number, field: 'start' | 'finish') => {
    handleFieldBlur();
    const row = sheetRef.current.days[dayIndex];
    if (!row) return;
    const formatted = formatTimeOnBlur(row[field]);
    const nextStart = field === 'start' ? formatted : row.start;
    const nextFinish = field === 'finish' ? formatted : row.finish;
    const nextHours = calculatePaperDayHours(nextStart, nextFinish);
    if (formatted === row[field] && nextHours === row.hours) return;

    const days = sheetRef.current.days.map((r, i) =>
      i === dayIndex ? { ...r, [field]: formatted, hours: nextHours } : r
    );
    const nextSheet = { ...sheetRef.current, days };
    setSheet(nextSheet);
    savePaperAppSheet(nextSheet);
  };

  const shouldAllowClickFocus = useCallback((focusKey?: string) => {
    if (focusKey && programmaticFocusKeyRef.current === focusKey) {
      programmaticFocusKeyRef.current = null;
      return true;
    }
    return Date.now() >= suppressClickUntilRef.current;
  }, []);

  // Drag-to-copy across cells & hold-to-clear with confirmation
  const cancelHoldClear = useCallback(() => {
    if (holdClearTimerRef.current !== null) {
      window.clearTimeout(holdClearTimerRef.current);
      holdClearTimerRef.current = null;
    }
    holdClearTargetRef.current = null;
    holdClearKeyRef.current = null;
    setHoldClearKey(null);
  }, []);

  const cancelPendingLongPress = useCallback(() => {
    if (longPressTimerRef.current !== null) {
      window.clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
    longPressOriginRef.current = null;
  }, []);

  const openClearConfirmation = useCallback(
    (target: ClearCellTarget) => {
      cancelPendingLongPress();
      cancelHoldClear();
      dragFillRef.current = null;
      setDragFill(null);
      if (document.activeElement instanceof HTMLElement) {
        document.activeElement.blur();
      }
      window.getSelection()?.removeAllRanges();
      suppressClickUntilRef.current = Date.now() + 550;
      if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
        navigator.vibrate(16);
      }
      setPendingClearTarget(target);
    },
    [cancelHoldClear, cancelPendingLongPress]
  );

  const executeClearTarget = useCallback(
    (target: ClearCellTarget) => {
      const current = sheetRef.current;
      if (target.kind === 'day') {
        const days = current.days.map((row, idx) => {
          if (idx !== target.dayIndex) return row;
          const nextRow = { ...row, [target.field]: '' };
          if (target.field === 'start' || target.field === 'finish') {
            nextRow.hours = '';
          }
          return nextRow;
        });
        commitSheetWithHistory({ ...current, days }, `Cleared ${target.label}.`);
      } else {
        const next: PaperSheetData =
          target.field === 'signature'
            ? { ...current, signature: null }
            : { ...current, [target.field]: '' };
        commitSheetWithHistory(next, `Cleared ${target.label}.`);
      }
      setPendingClearTarget(null);
    },
    [commitSheetWithHistory]
  );

  const beginDragFill = (
    dayIndex: number,
    field: keyof PaperDayRow,
    value: string,
    startedFromHandle = true,
    handleDirection?: 'down' | 'right'
  ) => {
    const rawValue = sheetRef.current.days[dayIndex]?.[field] ?? value;
    if (!rawValue.trim()) return;
    cancelPendingLongPress();
    if (!startedFromHandle && document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
    window.getSelection()?.removeAllRanges();
    suppressClickUntilRef.current = Date.now() + 550;
    const resolvedValue = normalizeCellValue(field, rawValue);
    if (resolvedValue !== rawValue) {
      const currentSheet = sheetRef.current;
      const days = currentSheet.days.map((row, idx) => {
        if (idx !== dayIndex) return row;
        const nextRow = { ...row, [field]: resolvedValue };
        if (
          (field === 'start' || field === 'finish') &&
          timeToMinutes(nextRow.start) !== null &&
          timeToMinutes(nextRow.finish) !== null
        ) {
          nextRow.hours = calculatePaperDayHours(nextRow.start, nextRow.finish);
        }
        return nextRow;
      });
      const updated = { ...currentSheet, days };
      sheetRef.current = updated;
      setSheet(updated);
      savePaperAppSheet(updated);
    }
    const sourceKey = `${dayIndex}:${field}`;
    const initial: DragFillState = {
      sourceKey,
      sourceField: field,
      sourceValue: resolvedValue,
      visitedKeys: [sourceKey],
      startedFromHandle,
      handleDirection,
    };
    dragFillRef.current = initial;
    setDragFill(initial);
  };

  const handleCellLongPressStart = (
    dayIndex: number,
    field: keyof PaperDayRow,
    value: string,
    e: React.PointerEvent<HTMLElement>
  ) => {
    const rawValue = sheetRef.current.days[dayIndex]?.[field] ?? value;
    if (e.button !== 0 || !rawValue.trim() || dragFillRef.current || pinchStateRef.current?.active)
      return;
    cancelPendingLongPress();
    cancelHoldClear();
    const origin = { x: e.clientX, y: e.clientY };
    longPressOriginRef.current = origin;
    const target: ClearCellTarget = {
      kind: 'day',
      dayIndex,
      field,
      label: `${PAPER_DAYS[dayIndex]} · ${DAY_FIELD_LABELS[field]}`,
      preview: rawValue.trim(),
    };
    longPressTimerRef.current = window.setTimeout(() => {
      longPressTimerRef.current = null;
      const latestRaw = sheetRef.current.days[dayIndex]?.[field] ?? rawValue;
      if (!latestRaw.trim()) return;
      beginDragFill(dayIndex, field, latestRaw, false);
      holdClearTargetRef.current = { ...target, preview: latestRaw.trim() };
      holdClearTimerRef.current = window.setTimeout(() => {
        const active = dragFillRef.current;
        if (active && active.visitedKeys.length === 1 && holdClearTargetRef.current) {
          openClearConfirmation(holdClearTargetRef.current);
        }
      }, 420);
    }, 280);
  };

  const handleSheetFieldLongPressStart = (
    field: 'employee' | 'weekCommencing' | 'foreman' | 'signature' | 'totalLodge' | 'totalHours',
    label: string,
    e: React.PointerEvent<HTMLElement>
  ) => {
    if (e.button !== 0 || dragFillRef.current || pinchStateRef.current?.active) return;
    const cur = sheetRef.current;
    const raw =
      field === 'signature' ? (cur.signature ? 'Signed signature' : '') : cur[field];
    if (!raw.trim()) return;

    cancelPendingLongPress();
    cancelHoldClear();
    const origin = { x: e.clientX, y: e.clientY };
    longPressOriginRef.current = origin;
    const key = `sheet:${field}`;
    const target: ClearCellTarget = {
      kind: 'sheet',
      field,
      label,
      preview: raw.trim(),
    };

    longPressTimerRef.current = window.setTimeout(() => {
      longPressTimerRef.current = null;
      if (document.activeElement instanceof HTMLElement) {
        document.activeElement.blur();
      }
      window.getSelection()?.removeAllRanges();
      suppressClickUntilRef.current = Date.now() + 550;
      holdClearKeyRef.current = key;
      holdClearTargetRef.current = target;
      setHoldClearKey(key);
      holdClearTimerRef.current = window.setTimeout(() => {
        if (holdClearKeyRef.current === key && holdClearTargetRef.current) {
          openClearConfirmation(holdClearTargetRef.current);
        }
      }, 420);
    }, 280);
  };

  useEffect(() => {
    const onPointerMove = (e: PointerEvent) => {
      if (longPressOriginRef.current && longPressTimerRef.current !== null) {
        const dx = e.clientX - longPressOriginRef.current.x;
        const dy = e.clientY - longPressOriginRef.current.y;
        if (Math.hypot(dx, dy) > 8) {
          cancelPendingLongPress();
        }
      }

      if (longPressOriginRef.current && holdClearTimerRef.current !== null) {
        const dx = e.clientX - longPressOriginRef.current.x;
        const dy = e.clientY - longPressOriginRef.current.y;
        if (Math.hypot(dx, dy) > 12) {
          cancelHoldClear();
          longPressOriginRef.current = null;
        }
      }

      const active = dragFillRef.current;
      if (!active) return;

      const hit = document
        .elementFromPoint(e.clientX, e.clientY)
        ?.closest('[data-paper-cell]') as HTMLElement | null;
      const cellAttr = hit?.getAttribute('data-paper-cell');
      if (!cellAttr) return;

      const [dayStr, targetFieldRaw] = cellAttr.split(':');
      const dayIdx = Number(dayStr);
      const targetField = targetFieldRaw as keyof PaperDayRow;
      if (!Number.isInteger(dayIdx) || dayIdx < 0 || dayIdx > 6) return;
      if (!canDragCopyTo(active.sourceField, targetField)) return;

      if (!active.visitedKeys.includes(cellAttr)) {
        cancelHoldClear();
        if (active.startedFromHandle && document.activeElement instanceof HTMLElement) {
          document.activeElement.blur();
        }
        const nextState: DragFillState = {
          ...active,
          visitedKeys: [...active.visitedKeys, cellAttr],
        };
        dragFillRef.current = nextState;
        setDragFill(nextState);
      }
    };

    const finishDrag = () => {
      cancelPendingLongPress();
      const active = dragFillRef.current;

      if (!active) {
        cancelHoldClear();
        return;
      }

      cancelHoldClear();
      dragFillRef.current = null;
      setDragFill(null);

      const [sourceDayStr] = active.sourceKey.split(':');
      const sourceDayIdx = Number(sourceDayStr);

      let targets = active.visitedKeys.filter((k) => k !== active.sourceKey);
      let focusAfterKey: string | null = null;
      let customNotice: string | undefined;

      if (!targets.length) {
        if (
          active.startedFromHandle &&
          active.handleDirection === 'down' &&
          Number.isInteger(sourceDayIdx) &&
          sourceDayIdx >= 0 &&
          sourceDayIdx < 6
        ) {
          targets = [`${sourceDayIdx + 1}:${active.sourceField}`];
          focusAfterKey = `day:${sourceDayIdx + 1}:${active.sourceField}`;
          customNotice = `Copied down to ${PAPER_DAYS[sourceDayIdx + 1]}.`;
        } else if (
          active.startedFromHandle &&
          active.handleDirection === 'right' &&
          Number.isInteger(sourceDayIdx) &&
          sourceDayIdx >= 0 &&
          sourceDayIdx <= 6 &&
          active.sourceField === 'amWork'
        ) {
          targets = [`${sourceDayIdx}:pmWork`];
          focusAfterKey = `day:${sourceDayIdx}:pmWork`;
          customNotice = `Copied to ${PAPER_DAYS[sourceDayIdx]} afternoon.`;
        } else {
          return;
        }
      }

      const copyValue = normalizeCellValue(active.sourceField, active.sourceValue);
      const currentSheet = sheetRef.current;
      const days = currentSheet.days.map((row) => ({ ...row }));
      if (Number.isInteger(sourceDayIdx) && sourceDayIdx >= 0 && sourceDayIdx <= 6) {
        days[sourceDayIdx][active.sourceField] = copyValue;
        if (
          (active.sourceField === 'start' || active.sourceField === 'finish') &&
          timeToMinutes(days[sourceDayIdx].start) !== null &&
          timeToMinutes(days[sourceDayIdx].finish) !== null
        ) {
          days[sourceDayIdx].hours = calculatePaperDayHours(
            days[sourceDayIdx].start,
            days[sourceDayIdx].finish
          );
        }
      }

      for (const key of targets) {
        const [dayStr, fieldRaw] = key.split(':');
        const idx = Number(dayStr);
        const targetField = fieldRaw as keyof PaperDayRow;
        if (!Number.isInteger(idx) || idx < 0 || idx > 6) continue;
        days[idx][targetField] = copyValue;
        if (
          (targetField === 'start' || targetField === 'finish') &&
          timeToMinutes(days[idx].start) !== null &&
          timeToMinutes(days[idx].finish) !== null
        ) {
          days[idx].hours = calculatePaperDayHours(days[idx].start, days[idx].finish);
        }
      }

      commitSheetWithHistory(
        { ...currentSheet, days },
        customNotice ?? `Copied to ${targets.length} ${targets.length === 1 ? 'cell' : 'cells'}.`
      );

      if (focusAfterKey) {
        programmaticFocusKeyRef.current = focusAfterKey;
        const nextEl = rootRef.current?.querySelector(
          `[data-paper-focus="${focusAfterKey}"]`
        ) as HTMLElement | null;
        nextEl?.focus({ preventScroll: true });
      }
    };

    const cancelDrag = () => {
      cancelPendingLongPress();
      cancelHoldClear();
      if (dragFillRef.current) {
        dragFillRef.current = null;
        setDragFill(null);
      }
    };

    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', finishDrag);
    window.addEventListener('pointercancel', cancelDrag);
    return () => {
      cancelPendingLongPress();
      cancelHoldClear();
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', finishDrag);
      window.removeEventListener('pointercancel', cancelDrag);
    };
  }, [cancelHoldClear, cancelPendingLongPress, commitSheetWithHistory, openClearConfirmation]);

  useEffect(() => {
    if (!dragFill && !holdClearKey) return;
    const prevUserSelect = document.body.style.userSelect;
    document.body.style.userSelect = 'none';
    const preventTouchScroll = (e: TouchEvent) => {
      if (dragFillRef.current || holdClearKeyRef.current) e.preventDefault();
    };
    window.addEventListener('touchmove', preventTouchScroll, { passive: false });
    return () => {
      document.body.style.userSelect = prevUserSelect;
      window.removeEventListener('touchmove', preventTouchScroll);
    };
  }, [Boolean(dragFill), Boolean(holdClearKey)]);

  useEffect(() => {
    if (!pendingClearTarget) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setPendingClearTarget(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [pendingClearTarget]);

  // Smooth 2-finger pinch-to-zoom ONLY on the paper sheet (bottom bar stays completely steady)
  useEffect(() => {
    const desk = deskRef.current;
    if (!desk) return;

    const finishPinch = () => {
      const p = pinchStateRef.current;
      if (!p || !p.active) return;
      pinchStateRef.current = null;
      const sheetEl = sheetWrapperRef.current;
      if (sheetEl) {
        sheetEl.style.transform = '';
        sheetEl.style.transformOrigin = '';
        sheetEl.style.willChange = '';
      }
      const finalPercent = p.lastPercent < 108 ? 100 : Math.round(p.lastPercent);
      if (finalPercent === 100) {
        pendingScrollAnchorRef.current = { reset: true };
      } else {
        pendingScrollAnchorRef.current = {
          normX: p.normX,
          normY: p.normY,
          screenOffsetX: p.lastMidDeskX,
          screenOffsetY: p.lastMidDeskY,
        };
      }
      suppressClickUntilRef.current = Date.now() + 280;
      setZoomPercent(finalPercent);
    };

    const onTouchStart = (e: TouchEvent) => {
      if (e.touches.length !== 2) return;
      const sheetEl = sheetWrapperRef.current;
      if (!sheetEl) return;
      e.preventDefault();

      cancelPendingLongPress();
      cancelHoldClear();
      dragFillRef.current = null;
      setDragFill(null);
      tapCandidateRef.current = null;
      lastTapRef.current = null;
      if (document.activeElement instanceof HTMLElement) {
        document.activeElement.blur();
      }
      window.getSelection()?.removeAllRanges();

      const t0 = e.touches[0];
      const t1 = e.touches[1];
      const dist = Math.max(12, Math.hypot(t1.clientX - t0.clientX, t1.clientY - t0.clientY));
      const midX = (t0.clientX + t1.clientX) / 2;
      const midY = (t0.clientY + t1.clientY) / 2;
      const deskRect = desk.getBoundingClientRect();
      const sheetRect = sheetEl.getBoundingClientRect();
      const anchorSheetX = midX - sheetRect.left;
      const anchorSheetY = midY - sheetRect.top;
      const startPercent = zoomPercentRef.current;

      pinchStateRef.current = {
        active: true,
        startDist: dist,
        startPercent,
        anchorSheetX,
        anchorSheetY,
        normX: Math.min(1, Math.max(0, anchorSheetX / Math.max(1, sheetRect.width))),
        normY: Math.min(1, Math.max(0, anchorSheetY / Math.max(1, sheetRect.height))),
        baseOffsetX: sheetRect.left - deskRect.left,
        baseOffsetY: sheetRect.top - deskRect.top,
        lastMidDeskX: midX - deskRect.left,
        lastMidDeskY: midY - deskRect.top,
        lastPercent: startPercent,
      };
      sheetEl.style.willChange = 'transform';
      sheetEl.style.transformOrigin = '0 0';
    };

    const onTouchMove = (e: TouchEvent) => {
      const p = pinchStateRef.current;
      if (!p || !p.active || e.touches.length < 2) return;
      const sheetEl = sheetWrapperRef.current;
      if (!sheetEl) return;
      e.preventDefault();

      const t0 = e.touches[0];
      const t1 = e.touches[1];
      const dist = Math.hypot(t1.clientX - t0.clientX, t1.clientY - t0.clientY);
      const deskRect = desk.getBoundingClientRect();
      const curMidDeskX = (t0.clientX + t1.clientX) / 2 - deskRect.left;
      const curMidDeskY = (t0.clientY + t1.clientY) / 2 - deskRect.top;
      const clampedPercent = Math.min(400, Math.max(100, p.startPercent * (dist / p.startDist)));
      const ratio = clampedPercent / p.startPercent;
      const tx = curMidDeskX - p.baseOffsetX - p.anchorSheetX * ratio;
      const ty = curMidDeskY - p.baseOffsetY - p.anchorSheetY * ratio;

      sheetEl.style.transform = `translate3d(${tx}px, ${ty}px, 0) scale(${ratio})`;
      p.lastMidDeskX = curMidDeskX;
      p.lastMidDeskY = curMidDeskY;
      p.lastPercent = clampedPercent;
    };

    const onTouchEnd = (e: TouchEvent) => {
      if (pinchStateRef.current?.active && e.touches.length < 2) {
        finishPinch();
      }
    };

    desk.addEventListener('touchstart', onTouchStart, { passive: false });
    desk.addEventListener('touchmove', onTouchMove, { passive: false });
    desk.addEventListener('touchend', onTouchEnd);
    desk.addEventListener('touchcancel', finishPinch);
    return () => {
      desk.removeEventListener('touchstart', onTouchStart);
      desk.removeEventListener('touchmove', onTouchMove);
      desk.removeEventListener('touchend', onTouchEnd);
      desk.removeEventListener('touchcancel', finishPinch);
    };
  }, [cancelHoldClear, cancelPendingLongPress]);

  const handleToggleZoom = () => {
    const desk = deskRef.current;
    resetDocZoom();
    if (zoomPercentRef.current > 105) {
      pendingScrollAnchorRef.current = { reset: true };
      setZoomPercent(100);
      return;
    }
    pendingScrollAnchorRef.current = {
      normX: 0.36,
      normY: 0.34,
      screenOffsetX: (desk?.clientWidth ?? 360) / 2,
      screenOffsetY: (desk?.clientHeight ?? 520) / 2,
    };
    setZoomPercent(220);
  };

  const handleResetZoom = () => {
    if (document.fullscreenElement && document.exitFullscreen) {
      Promise.resolve(document.exitFullscreen()).catch(() => {});
    }
    setIsFullScreen(false);
    pendingScrollAnchorRef.current = { reset: true };
    setZoomPercent(100);
    resetDocZoom();
  };

  const handleDeskPointerDownCapture = (e: React.PointerEvent<HTMLDivElement>) => {
    if (pinchStateRef.current?.active || e.button !== 0) {
      tapCandidateRef.current = null;
      return;
    }
    const targetEl = e.target as HTMLElement | null;
    if (targetEl?.closest('[data-no-doubletap="true"]')) {
      tapCandidateRef.current = null;
      return;
    }
    const isTextInput =
      targetEl instanceof HTMLInputElement || targetEl instanceof HTMLTextAreaElement;
    tapCandidateRef.current = {
      x: e.clientX,
      y: e.clientY,
      time: Date.now(),
      pointerId: e.pointerId,
      pointerType: e.pointerType,
      wasFocusedText: Boolean(isTextInput && document.activeElement === targetEl),
    };
  };

  const handleDeskPointerMoveCapture = (e: React.PointerEvent<HTMLDivElement>) => {
    const cand = tapCandidateRef.current;
    if (!cand || cand.pointerId !== e.pointerId) return;
    if (Math.hypot(e.clientX - cand.x, e.clientY - cand.y) > 12) {
      tapCandidateRef.current = null;
    }
  };

  const handleDeskPointerUpCapture = (e: React.PointerEvent<HTMLDivElement>) => {
    const cand = tapCandidateRef.current;
    tapCandidateRef.current = null;
    if (!cand || cand.pointerId !== e.pointerId) return;
    const now = Date.now();
    if (
      now - cand.time > 260 ||
      dragFillRef.current ||
      holdClearKeyRef.current ||
      pinchStateRef.current?.active ||
      pendingClearTarget
    ) {
      return;
    }
    if (cand.pointerType === 'mouse' && cand.wasFocusedText) {
      return;
    }

    const prevTap = lastTapRef.current;
    if (
      prevTap &&
      now - prevTap.time <= 300 &&
      Math.hypot(e.clientX - prevTap.x, e.clientY - prevTap.y) <= 32
    ) {
      lastTapRef.current = null;
      suppressClickUntilRef.current = now + 380;
      if (document.activeElement instanceof HTMLElement) {
        document.activeElement.blur();
      }
      window.getSelection()?.removeAllRanges();
      resetDocZoom();

      const sheetEl = sheetWrapperRef.current;
      const desk = deskRef.current;
      if (!sheetEl || !desk) return;
      if (zoomPercentRef.current > 105) {
        pendingScrollAnchorRef.current = { reset: true };
        setZoomPercent(100);
      } else {
        const rect = sheetEl.getBoundingClientRect();
        const normX = Math.min(1, Math.max(0, (e.clientX - rect.left) / Math.max(1, rect.width)));
        const normY = Math.min(1, Math.max(0, (e.clientY - rect.top) / Math.max(1, rect.height)));
        pendingScrollAnchorRef.current = {
          normX,
          normY,
          screenOffsetX: desk.clientWidth / 2,
          screenOffsetY: desk.clientHeight / 2,
        };
        setZoomPercent(220);
      }
    } else {
      lastTapRef.current = { x: e.clientX, y: e.clientY, time: now };
    }
  };

  const handlePdfAction = async (action: 'send' | 'save' | 'print' | 'preview') => {
    if (pdfBusy) return;
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
    setPdfBusy(true);
    try {
      const normalizedDays = sheetRef.current.days.map((row) => {
        const start = row.start ? formatTimeOnBlur(row.start) : '';
        const finish = row.finish ? formatTimeOnBlur(row.finish) : '';
        const lodge = row.lodge ? formatLodgeOnBlur(row.lodge) || row.lodge : '';
        const bothValid = timeToMinutes(start) !== null && timeToMinutes(finish) !== null;
        const hours = !row.hours && bothValid ? calculatePaperDayHours(start, finish) : row.hours;
        return { ...row, start, finish, lodge, hours };
      });
      const exportTotalLodge = sheetRef.current.totalLodge
        ? formatLodgeOnBlur(sheetRef.current.totalLodge) || sheetRef.current.totalLodge
        : '';
      const exportSheet = {
        ...sheetRef.current,
        totalLodge: exportTotalLodge,
        days: normalizedDays,
      };
      const { blob, filename } = await createPaperSheetPdf(exportSheet);
      setPreviewBlob(blob);
      setPreviewFilename(filename);

      if (action === 'preview') {
        setActiveMenu(null);
        setPreviewOpen(true);
      } else if (action === 'save') {
        downloadPaperPdf(blob, filename);
        setActiveMenu(null);
        showToast('Official SPV PDF saved.');
      } else if (action === 'send') {
        const result = await sharePaperPdfOnDevice(blob, filename, sheetRef.current);
        setActiveMenu(null);
        if (result === 'shared') showToast('PDF ready in share sheet.');
        else if (result === 'downloaded') showToast('PDF downloaded — attach in WhatsApp or email.');
      } else if (action === 'print') {
        const printed = await printPaperPdf(blob);
        setActiveMenu(null);
        if (!printed) {
          downloadPaperPdf(blob, filename);
          showToast('Saved PDF so you can print from Files.');
        }
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not prepare PDF.');
    } finally {
      setPdfBusy(false);
    }
  };

  const totals = useMemo(() => computePaperAppTotals(sheet), [sheet]);
  const missingItems = useMemo(() => getPaperMissingItems(sheet), [sheet]);
  const missingKeys = useMemo(() => new Set(missingItems.map((m) => m.key)), [missingItems]);

  const handleJumpToMissing = useCallback((item: PaperMissingItem) => {
    setShowMissingHighlights(true);
    let focusKey = item.key;
    if (item.kind === 'day' && typeof item.day === 'number') {
      const targetField =
        item.field === 'hours'
          ? !sheetRef.current.days[item.day]?.start.trim()
            ? 'start'
            : 'finish'
          : (item.field ?? 'start');
      focusKey = `day:${item.day}:${targetField}`;
    }
    window.setTimeout(() => {
      const target = rootRef.current?.querySelector(
        `[data-paper-focus="${focusKey}"]`
      ) as HTMLElement | null;
      if (!target) return;
      target.scrollIntoView({ behavior: 'smooth', block: 'center', inline: 'center' });
      target.focus();
    }, 50);
  }, []);

  const isCellHighlightedMissing = (key: string) =>
    showMissingHighlights && missingKeys.has(key);

  const missingCellClass =
    'ring-2 ring-inset ring-rose-500/80 bg-rose-500/[0.11]';

  const fittedDimensions = useMemo(() => {
    if (!deskSize || deskSize.width <= 0 || deskSize.height <= 0) return null;
    const width = Math.max(200, Math.floor(Math.min(deskSize.width, deskSize.height * (PDF_W / PDF_H))));
    const height = Math.floor(width * (PDF_H / PDF_W));
    return { width, height };
  }, [deskSize]);

  const activeSheetSize = useMemo(() => {
    const baseW = fittedDimensions?.width ?? 360;
    const baseH = fittedDimensions?.height ?? Math.floor(360 * (PDF_H / PDF_W));
    if (zoomPercent <= 105) {
      return { width: baseW, height: baseH };
    }
    const targetW = Math.max(baseW, Math.round((baseW * zoomPercent) / 100));
    return { width: targetW, height: Math.round(targetW * (PDF_H / PDF_W)) };
  }, [fittedDimensions, zoomPercent]);

  useLayoutEffect(() => {
    const anchor = pendingScrollAnchorRef.current;
    if (!anchor) return;
    pendingScrollAnchorRef.current = null;
    const desk = deskRef.current;
    const sheetEl = sheetWrapperRef.current;
    if (!desk || !sheetEl) return;
    if ('reset' in anchor) {
      desk.scrollTo({ top: 0, left: 0, behavior: 'auto' });
      return;
    }
    const targetSheetX = sheetEl.offsetLeft + anchor.normX * sheetEl.offsetWidth;
    const targetSheetY = sheetEl.offsetTop + anchor.normY * sheetEl.offsetHeight;
    desk.scrollLeft = Math.max(0, Math.round(targetSheetX - anchor.screenOffsetX));
    desk.scrollTop = Math.max(0, Math.round(targetSheetY - anchor.screenOffsetY));
  }, [activeSheetSize.width, activeSheetSize.height, zoomPercent]);

  const activeSheetWidth = activeSheetSize.width;
  const baseFontPx = Math.max(5.5, Number(((activeSheetWidth / PDF_W) * 8.6).toFixed(2)));
  const locationFontPx = Math.max(5.8, Number(((activeSheetWidth / PDF_W) * 9.0).toFixed(2)));
  const workFontPx = Math.max(6.0, Number(((activeSheetWidth / PDF_W) * 9.4).toFixed(2)));
  const paperFontFamily =
    "var(--font-spv-paper), 'SPVPaperFont', 'Nimbus Sans', Arial, Helvetica, sans-serif";

  const inkStyle: React.CSSProperties = {
    color: sheet.inkColor === 'blue' ? '#173b8f' : '#18181b',
    fontFamily: paperFontFamily,
    fontSize: `${baseFontPx}px`,
    lineHeight: 1.2,
  };

  const placeholderInkClass =
    sheet.inkColor === 'blue' ? 'placeholder:text-[#173b8f]/35' : 'placeholder:text-zinc-900/35';

  const cellHighlightClass =
    'bg-transparent hover:bg-sky-500/[0.06] focus:bg-sky-500/[0.09] focus:outline-none focus:ring-1 focus:ring-inset focus:ring-sky-600/45 transition-colors';

  // Read history lengths when historyTick updates
  void historyTick;
  const undoCount = undoStackRef.current.length;
  const redoCount = redoStackRef.current.length;

  return (
    <div
      ref={rootRef}
      className={
        !embedded || isFullScreen
          ? 'fixed inset-0 z-50 flex flex-col bg-slate-200 dark:bg-slate-950 text-slate-900 dark:text-slate-100 overflow-hidden select-none paper-no-select'
          : 'flex-1 flex flex-col min-h-0 bg-slate-200 dark:bg-slate-950 text-slate-900 dark:text-slate-100 overflow-hidden select-none paper-no-select'
      }
    >
      {/* Ultra-slim Header (standalone mode only, hidden when embedded or in Full Screen) */}
      {!embedded && !isFullScreen && (
        <header className="h-10 shrink-0 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border-b border-slate-200 dark:border-slate-800 px-3 sm:px-5 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="text-sm font-extrabold tracking-tight text-slate-900 dark:text-white whitespace-nowrap">
              Grandad Timesh*t
            </span>
            <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 tabular-nums truncate">
              {formatHoursDisplay(sheet.totalHours.trim() || totals.autoHours || '0h')} ·{' '}
              {formatLodgeDisplay(sheet.totalLodge.trim() || totals.autoLodge || '£0')}
            </span>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => setAboutOpen(true)}
              aria-label="About Grandad Timesh*t"
              className="min-h-[30px] px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-1 cursor-pointer whitespace-nowrap"
            >
              <Info className="w-3.5 h-3.5" />
              <span>About</span>
            </button>
            {onExit && (
              <button
                type="button"
                onClick={onExit}
                className="min-h-[32px] px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-1 cursor-pointer whitespace-nowrap"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Tools</span>
              </button>
            )}
            {onLockAndExit && (
              <button
                type="button"
                onClick={onLockAndExit}
                title="Lock Paper Timesheet"
                aria-label="Lock Paper Timesheet"
                className="min-h-[32px] px-2.5 rounded-lg bg-[#162d4b] hover:bg-[#1e3d66] text-white text-xs font-bold flex items-center gap-1 cursor-pointer whitespace-nowrap"
              >
                <Lock className="w-3.5 h-3.5" />
                <span>Lock</span>
              </button>
            )}
          </div>
        </header>
      )}

      {/* A4 Paper Workspace (padded cleanly above the 5-button bottom bar) */}
      <div
        ref={deskRef}
        onPointerDownCapture={handleDeskPointerDownCapture}
        onPointerMoveCapture={handleDeskPointerMoveCapture}
        onPointerUpCapture={handleDeskPointerUpCapture}
        onContextMenu={(e) => {
          const el = e.target;
          const isFocusedTextField =
            (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) &&
            document.activeElement === el &&
            !dragFillRef.current &&
            !holdClearKeyRef.current;
          if (!isFocusedTextField) {
            e.preventDefault();
          }
        }}
        className={`relative flex-1 min-h-0 p-2 sm:p-4 mb-[calc(58px+env(safe-area-inset-bottom,0px))] select-none paper-no-select ${
          zoomPercent <= 105
            ? 'overflow-hidden flex items-center justify-center'
            : 'overflow-auto'
        }`}
      >
        {bgError ? (
          <div className="max-w-lg mx-auto rounded-xl border border-rose-300 bg-white p-4 text-sm text-rose-700 text-center">
            {bgError}
          </div>
        ) : (
          <div
            ref={sheetWrapperRef}
            className="relative mx-auto bg-[#fdfcf8] shadow-xl border border-slate-300 rounded-[2px] overflow-hidden shrink-0 select-none paper-no-select"
            style={{
              width: `${activeSheetSize.width}px`,
              height: `${activeSheetSize.height}px`,
            }}
          >
            {bgImage ? (
              <img
                src={bgImage}
                alt="SPV Paper Timesheet"
                draggable={false}
                className="absolute inset-0 w-full h-full object-fill pointer-events-none select-none"
              />
            ) : (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 text-slate-500">
                <Loader2 className="w-6 h-6 animate-spin text-[#162d4b]" />
                <span className="text-xs font-medium">Loading paper sheet…</span>
              </div>
            )}

            {/* Floating Drag-to-Copy / Hold-to-Clear Banner */}
            {dragFill && (
              <div className="pointer-events-none absolute top-2 left-1/2 -translate-x-1/2 z-20 px-3 py-1 rounded-full bg-sky-700 text-white text-[11px] font-bold shadow-md whitespace-nowrap">
                {dragFill.visitedKeys.length > 1
                  ? `Copying to ${dragFill.visitedKeys.length - 1} ${
                      dragFill.visitedKeys.length - 1 === 1 ? 'cell' : 'cells'
                    }…`
                  : dragFill.startedFromHandle
                    ? 'Drag across cells to copy…'
                    : 'Drag to copy · Hold to clear'}
              </div>
            )}

            {holdClearKey && !dragFill && (
              <div className="pointer-events-none absolute top-2 left-1/2 -translate-x-1/2 z-20 px-3 py-1 rounded-full bg-rose-600 text-white text-[11px] font-bold shadow-md whitespace-nowrap">
                Hold to clear…
              </div>
            )}

            {/* Floating Missing-Fields Highlight Banner */}
            {showMissingHighlights && missingItems.length > 0 && (
              <div
                data-no-doubletap="true"
                className="absolute top-2 left-1/2 -translate-x-1/2 z-20 flex items-center gap-1.5 rounded-full bg-rose-600 text-white px-3 py-1 text-[11px] font-bold shadow-md whitespace-nowrap"
              >
                <button
                  type="button"
                  onClick={() => setCheckOpen(true)}
                  className="flex items-center gap-1 cursor-pointer hover:underline"
                >
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                  <span>{missingItems.length} missing</span>
                </button>
                <span className="opacity-50">·</span>
                <button
                  type="button"
                  onClick={() => setShowMissingHighlights(false)}
                  aria-label="Hide missing highlights"
                  className="inline-flex items-center gap-0.5 cursor-pointer hover:opacity-80"
                >
                  <X className="w-3 h-3" />
                  Hide
                </button>
              </div>
            )}

            {/* Pen Inputs Overlay aligned to SPV-Blank-Timesheet.pdf */}
            <div className="absolute inset-0">
              {/* Employee Name */}
              <input
                type="text"
                data-paper-focus="basics:employee"
                aria-label="Employee name"
                maxLength={80}
                value={sheet.employee}
                onPointerDown={(e) =>
                  handleSheetFieldLongPressStart('employee', 'Employee name', e)
                }
                onFocus={(e) => {
                  if (!shouldAllowClickFocus()) {
                    e.currentTarget.blur();
                    return;
                  }
                  handleFieldFocus();
                }}
                onBlur={handleFieldBlur}
                onChange={(e) => commitTypingChange({ ...sheet, employee: e.target.value })}
                placeholder="Full name"
                style={{
                  ...inkStyle,
                  left: pctX(122),
                  top: pctY(787),
                  width: pctW(198),
                  height: pctH(20),
                }}
                className={`absolute px-1.5 font-semibold tracking-tight ${placeholderInkClass} ${cellHighlightClass} ${
                  holdClearKey === 'sheet:employee'
                    ? 'ring-2 ring-inset ring-rose-500 bg-rose-500/15'
                    : isCellHighlightedMissing('basics:employee')
                      ? missingCellClass
                      : ''
                }`}
              />

              {/* Week Commencing */}
              <div
                style={{
                  left: pctX(363),
                  top: pctY(787),
                  width: pctW(186),
                  height: pctH(20),
                }}
                className={`absolute flex items-center ${
                  holdClearKey === 'sheet:weekCommencing'
                    ? 'ring-2 ring-inset ring-rose-500 bg-rose-500/15'
                    : isCellHighlightedMissing('basics:week')
                      ? missingCellClass
                      : ''
                }`}
              >
                <input
                  type="text"
                  data-paper-focus="basics:week"
                  aria-label="Week commencing"
                  maxLength={40}
                  value={sheet.weekCommencing}
                  onPointerDown={(e) =>
                    handleSheetFieldLongPressStart('weekCommencing', 'Week commencing', e)
                  }
                  onFocus={(e) => {
                    if (!shouldAllowClickFocus()) {
                      e.currentTarget.blur();
                      return;
                    }
                    handleFieldFocus();
                  }}
                  onBlur={handleFieldBlur}
                  onChange={(e) =>
                    commitTypingChange({ ...sheet, weekCommencing: e.target.value })
                  }
                  placeholder="DD/MM/YYYY"
                  style={inkStyle}
                  className={`w-full h-full pl-1.5 pr-6 font-semibold tracking-tight ${placeholderInkClass} ${cellHighlightClass}`}
                />
                <input
                  ref={wcDateInputRef}
                  type="date"
                  aria-label="Pick week commencing date"
                  onChange={(e) => {
                    const iso = e.target.value;
                    if (!iso) return;
                    commitSheetWithHistory({
                      ...sheet,
                      weekCommencing: formatLongDate(iso),
                    });
                  }}
                  className="sr-only"
                  tabIndex={-1}
                />
                <button
                  type="button"
                  data-no-doubletap="true"
                  title="Pick date from calendar"
                  aria-label="Pick week commencing date"
                  onClick={() => {
                    const el = wcDateInputRef.current;
                    if (!el) return;
                    if (typeof el.showPicker === 'function') el.showPicker();
                    else el.click();
                  }}
                  className="absolute right-0.5 top-1/2 -translate-y-1/2 p-1 rounded text-slate-500/70 hover:text-slate-900 hover:bg-sky-500/15 cursor-pointer"
                >
                  <Calendar className="w-3 h-3" />
                </button>
              </div>

              {/* Foreman Name */}
              <input
                type="text"
                data-paper-focus="basics:foreman"
                aria-label="Foreman name"
                maxLength={80}
                value={sheet.foreman}
                onPointerDown={(e) =>
                  handleSheetFieldLongPressStart('foreman', 'Foreman name', e)
                }
                onFocus={(e) => {
                  if (!shouldAllowClickFocus()) {
                    e.currentTarget.blur();
                    return;
                  }
                  handleFieldFocus();
                }}
                onBlur={handleFieldBlur}
                onChange={(e) => commitTypingChange({ ...sheet, foreman: e.target.value })}
                placeholder="Foreman name"
                style={{
                  ...inkStyle,
                  left: pctX(122),
                  top: pctY(765),
                  width: pctW(180),
                  height: pctH(20),
                }}
                className={`absolute px-1.5 font-semibold tracking-tight ${placeholderInkClass} ${cellHighlightClass} ${
                  holdClearKey === 'sheet:foreman'
                    ? 'ring-2 ring-inset ring-rose-500 bg-rose-500/15'
                    : isCellHighlightedMissing('basics:foreman')
                      ? missingCellClass
                      : ''
                }`}
              />

              {/* Foreman Signature Box */}
              <button
                type="button"
                data-paper-focus="signature"
                aria-label="Foreman signature"
                onPointerDown={(e) =>
                  handleSheetFieldLongPressStart('signature', 'Foreman signature', e)
                }
                onClick={(e) => {
                  if (!shouldAllowClickFocus()) {
                    e.preventDefault();
                    return;
                  }
                  setSignatureOpen(true);
                }}
                style={{
                  ...inkStyle,
                  left: pctX(382),
                  top: pctY(768),
                  width: pctW(176),
                  height: pctH(25),
                }}
                className={`absolute px-1.5 flex items-center justify-center cursor-pointer ${cellHighlightClass} ${
                  holdClearKey === 'sheet:signature'
                    ? 'ring-2 ring-inset ring-rose-500 bg-rose-500/15'
                    : isCellHighlightedMissing('signature')
                      ? missingCellClass
                      : ''
                }`}
              >
                {sheet.signature ? (
                  <img
                    src={sheet.signature}
                    alt="Foreman signature"
                    draggable={false}
                    className="w-full h-full object-contain pointer-events-none select-none"
                  />
                ) : (
                  <span className="font-medium italic opacity-45">Tap to sign</span>
                )}
              </button>

              {/* 7 Daily Rows (MON - SUN) */}
              {PAPER_DAYS.map((dayName, i) => {
                const row = sheet.days[i];
                const topPdf = ROW_TOP - i * ROW_HEIGHT;
                const topCss = pctY(topPdf);
                const heightCss = pctH(ROW_HEIGHT - 1);

                const cellHighlight = (field: keyof PaperDayRow) => {
                  const key = `${i}:${field}`;
                  const isSource = dragFill?.sourceKey === key;
                  const isTarget = Boolean(dragFill && dragFill.visitedKeys.includes(key));
                  return { key, isSource, isTarget };
                };

                const startState = cellHighlight('start');
                const finishState = cellHighlight('finish');
                const lodgeState = cellHighlight('lodge');
                const hoursState = cellHighlight('hours');
                const locState = cellHighlight('location');
                const amState = cellHighlight('amWork');
                const pmState = cellHighlight('pmWork');

                const rowMissing = isCellHighlightedMissing(`row:${i}`);

                return (
                  <React.Fragment key={dayName}>
                    {/* Empty Weekday Row Highlight */}
                    {rowMissing && (
                      <div
                        style={{
                          left: pctX(COLS[1]),
                          top: topCss,
                          width: pctW(COLS[8] - COLS[1]),
                          height: heightCss,
                        }}
                        className="pointer-events-none absolute border-2 border-dashed border-rose-500/80 bg-rose-500/[0.08] z-[5]"
                      />
                    )}

                    {/* Start */}
                    <div
                      data-paper-cell={startState.key}
                      onPointerDown={(e) => handleCellLongPressStart(i, 'start', row.start, e)}
                      style={{
                        left: pctX(COLS[1]),
                        top: topCss,
                        width: pctW(COLS[2] - COLS[1]),
                        height: heightCss,
                      }}
                      className={`group/cell absolute overflow-hidden ${
                        startState.isSource
                          ? 'ring-2 ring-inset ring-sky-600 bg-sky-500/15'
                          : startState.isTarget
                            ? 'ring-2 ring-inset ring-sky-500 bg-sky-500/20'
                            : isCellHighlightedMissing(`day:${i}:start`)
                              ? missingCellClass
                              : ''
                      }`}
                    >
                      <input
                        type="text"
                        data-paper-focus={`day:${i}:start`}
                        inputMode="numeric"
                        autoComplete="off"
                        autoCorrect="off"
                        spellCheck={false}
                        aria-label={`${dayName} start`}
                        maxLength={5}
                        value={row.start}
                        onFocus={(e) => {
                          if (!shouldAllowClickFocus(`day:${i}:start`)) {
                            e.currentTarget.blur();
                            return;
                          }
                          handleFieldFocus();
                        }}
                        onChange={(e) => handleTimeChange(i, 'start', e.target.value)}
                        onBlur={() => handleTimeBlur(i, 'start')}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') e.currentTarget.blur();
                        }}
                        style={inkStyle}
                        className={`w-full h-full px-1 text-center tabular-nums font-normal ${cellHighlightClass}`}
                      />
                      {i < 6 && row.start.trim().length > 0 && !startState.isTarget && (
                        <button
                          type="button"
                          tabIndex={-1}
                          data-no-doubletap="true"
                          aria-label={`Copy ${dayName} start down`}
                          title="Tap to copy down or drag across cells"
                          onPointerDown={(e) => {
                            e.stopPropagation();
                            e.preventDefault();
                            beginDragFill(i, 'start', row.start, true, 'down');
                          }}
                          className="absolute inset-x-0 bottom-0 flex justify-center pt-2.5 pb-0.5 touch-none cursor-pointer z-10 opacity-0 pointer-events-none group-focus-within/cell:opacity-100 group-focus-within/cell:pointer-events-auto md:group-hover/cell:opacity-100 md:group-hover/cell:pointer-events-auto transition-opacity"
                        >
                          <span className="flex items-center justify-center w-3.5 h-3.5 rounded-full bg-emerald-600 border border-white text-white shadow-xs">
                            <ArrowDown className="w-2.5 h-2.5 stroke-[2.75]" />
                          </span>
                        </button>
                      )}
                    </div>

                    {/* Finish */}
                    <div
                      data-paper-cell={finishState.key}
                      onPointerDown={(e) => handleCellLongPressStart(i, 'finish', row.finish, e)}
                      style={{
                        left: pctX(COLS[2]),
                        top: topCss,
                        width: pctW(COLS[3] - COLS[2]),
                        height: heightCss,
                      }}
                      className={`group/cell absolute overflow-hidden ${
                        finishState.isSource
                          ? 'ring-2 ring-inset ring-sky-600 bg-sky-500/15'
                          : finishState.isTarget
                            ? 'ring-2 ring-inset ring-sky-500 bg-sky-500/20'
                            : isCellHighlightedMissing(`day:${i}:finish`)
                              ? missingCellClass
                              : ''
                      }`}
                    >
                      <input
                        type="text"
                        data-paper-focus={`day:${i}:finish`}
                        inputMode="numeric"
                        autoComplete="off"
                        autoCorrect="off"
                        spellCheck={false}
                        aria-label={`${dayName} finish`}
                        maxLength={5}
                        value={row.finish}
                        onFocus={(e) => {
                          if (!shouldAllowClickFocus(`day:${i}:finish`)) {
                            e.currentTarget.blur();
                            return;
                          }
                          handleFieldFocus();
                        }}
                        onChange={(e) => handleTimeChange(i, 'finish', e.target.value)}
                        onBlur={() => handleTimeBlur(i, 'finish')}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') e.currentTarget.blur();
                        }}
                        style={inkStyle}
                        className={`w-full h-full px-1 text-center tabular-nums font-normal ${cellHighlightClass}`}
                      />
                      {i < 6 && row.finish.trim().length > 0 && !finishState.isTarget && (
                        <button
                          type="button"
                          tabIndex={-1}
                          data-no-doubletap="true"
                          aria-label={`Copy ${dayName} finish down`}
                          title="Tap to copy down or drag across cells"
                          onPointerDown={(e) => {
                            e.stopPropagation();
                            e.preventDefault();
                            beginDragFill(i, 'finish', row.finish, true, 'down');
                          }}
                          className="absolute inset-x-0 bottom-0 flex justify-center pt-2.5 pb-0.5 touch-none cursor-pointer z-10 opacity-0 pointer-events-none group-focus-within/cell:opacity-100 group-focus-within/cell:pointer-events-auto md:group-hover/cell:opacity-100 md:group-hover/cell:pointer-events-auto transition-opacity"
                        >
                          <span className="flex items-center justify-center w-3.5 h-3.5 rounded-full bg-emerald-600 border border-white text-white shadow-xs">
                            <ArrowDown className="w-2.5 h-2.5 stroke-[2.75]" />
                          </span>
                        </button>
                      )}
                    </div>

                    {/* Lodge */}
                    <div
                      data-paper-cell={lodgeState.key}
                      onPointerDown={(e) => handleCellLongPressStart(i, 'lodge', row.lodge, e)}
                      style={{
                        left: pctX(COLS[3]),
                        top: topCss,
                        width: pctW(COLS[4] - COLS[3]),
                        height: heightCss,
                      }}
                      className={`group/cell absolute overflow-hidden ${
                        lodgeState.isSource
                          ? 'ring-2 ring-inset ring-sky-600 bg-sky-500/15'
                          : lodgeState.isTarget
                            ? 'ring-2 ring-inset ring-sky-500 bg-sky-500/20'
                            : ''
                      }`}
                    >
                      <input
                        type="text"
                        data-paper-focus={`day:${i}:lodge`}
                        inputMode="decimal"
                        autoComplete="off"
                        autoCorrect="off"
                        spellCheck={false}
                        aria-label={`${dayName} lodge`}
                        maxLength={10}
                        value={row.lodge}
                        onFocus={(e) => {
                          if (!shouldAllowClickFocus(`day:${i}:lodge`)) {
                            e.currentTarget.blur();
                            return;
                          }
                          handleFieldFocus();
                        }}
                        onBlur={() => {
                          handleFieldBlur();
                          const formatted = formatLodgeOnBlur(row.lodge);
                          if (formatted !== row.lodge) {
                            const days = sheetRef.current.days.map((r, idx) =>
                              idx === i ? { ...r, lodge: formatted } : r
                            );
                            const nextSheet = { ...sheetRef.current, days };
                            setSheet(nextSheet);
                            savePaperAppSheet(nextSheet);
                          }
                        }}
                        onChange={(e) => updateDayField(i, 'lodge', sanitizeLodgeTyping(e.target.value))}
                        style={inkStyle}
                        className={`w-full h-full px-1 text-center tabular-nums font-normal ${cellHighlightClass}`}
                      />
                      {i < 6 && row.lodge.trim().length > 0 && !lodgeState.isTarget && (
                        <button
                          type="button"
                          tabIndex={-1}
                          data-no-doubletap="true"
                          aria-label={`Copy ${dayName} lodge down`}
                          title="Tap to copy down or drag across cells"
                          onPointerDown={(e) => {
                            e.stopPropagation();
                            e.preventDefault();
                            beginDragFill(i, 'lodge', row.lodge, true, 'down');
                          }}
                          className="absolute inset-x-0 bottom-0 flex justify-center pt-2.5 pb-0.5 touch-none cursor-pointer z-10 opacity-0 pointer-events-none group-focus-within/cell:opacity-100 group-focus-within/cell:pointer-events-auto md:group-hover/cell:opacity-100 md:group-hover/cell:pointer-events-auto transition-opacity"
                        >
                          <span className="flex items-center justify-center w-3.5 h-3.5 rounded-full bg-emerald-600 border border-white text-white shadow-xs">
                            <ArrowDown className="w-2.5 h-2.5 stroke-[2.75]" />
                          </span>
                        </button>
                      )}
                    </div>

                    {/* Hours (auto-calculated from Start & Finish, read-only) */}
                    <div
                      data-paper-cell={hoursState.key}
                      aria-label={`${dayName} hours`}
                      style={{
                        left: pctX(COLS[4]),
                        top: topCss,
                        width: pctW(COLS[5] - COLS[4]),
                        height: heightCss,
                      }}
                      className={`absolute overflow-hidden select-none cursor-default flex items-center justify-center ${
                        isCellHighlightedMissing(`day:${i}:hours`) ? missingCellClass : ''
                      }`}
                    >
                      <span
                        style={{
                          ...inkStyle,
                          fontSize:
                            row.hours.trim().length >= 6
                              ? `${Math.max(4.8, Number((baseFontPx * 0.82).toFixed(2)))}px`
                              : inkStyle.fontSize,
                        }}
                        className={`w-full ${
                          row.hours.trim().length >= 6 ? 'px-0.5' : 'px-1'
                        } text-center tabular-nums font-bold pointer-events-none select-none`}
                      >
                        {row.hours}
                      </span>
                    </div>

                    {/* Job No & Site */}
                    <CenteredPaperTextarea
                      cellKey={locState.key}
                      focusKey={`day:${i}:location`}
                      ariaLabel={`${dayName} job number and site`}
                      maxLength={180}
                      value={row.location}
                      onFocusEdit={handleFieldFocus}
                      onBlurEdit={handleFieldBlur}
                      onChange={(val) => updateDayField(i, 'location', val)}
                      boxStyle={{
                        left: pctX(COLS[5] + 0.5),
                        top: topCss,
                        width: pctW(COLS[6] - COLS[5] + 1.5),
                        height: heightCss,
                      }}
                      textStyle={{
                        ...inkStyle,
                        fontSize: `${locationFontPx}px`,
                        lineHeight: 1.22,
                      }}
                      boxClassName="bg-transparent hover:bg-sky-500/[0.06] transition-colors px-[2px] py-0.5"
                      textClassName="font-normal tracking-[-0.015em]"
                      isMissing={isCellHighlightedMissing(`day:${i}:location`)}
                      isDragSource={locState.isSource}
                      isDragTarget={locState.isTarget}
                      dragPreviewText={dragFill?.sourceValue ?? null}
                      showDownHandle={i < 6}
                      onStartDownHandle={(e) => {
                        e.stopPropagation();
                        e.preventDefault();
                        beginDragFill(i, 'location', row.location, true, 'down');
                      }}
                      onCellPointerDown={(e) =>
                        handleCellLongPressStart(i, 'location', row.location, e)
                      }
                      shouldAllowClickFocus={shouldAllowClickFocus}
                    />

                    {/* Morning Work (07:00-13:00) */}
                    <CenteredPaperTextarea
                      cellKey={amState.key}
                      focusKey={`day:${i}:amWork`}
                      ariaLabel={`${dayName} morning work`}
                      maxLength={350}
                      value={row.amWork}
                      onFocusEdit={handleFieldFocus}
                      onBlurEdit={handleFieldBlur}
                      onChange={(val) => updateDayField(i, 'amWork', val)}
                      boxStyle={{
                        left: pctX(COLS[6]),
                        top: topCss,
                        width: pctW(COLS[7] - COLS[6]),
                        height: heightCss,
                      }}
                      textStyle={{
                        ...inkStyle,
                        fontSize: `${workFontPx}px`,
                        lineHeight: 1.22,
                      }}
                      boxClassName="bg-transparent hover:bg-sky-500/[0.06] transition-colors px-1 py-0.5"
                      textClassName="font-normal"
                      isMissing={isCellHighlightedMissing(`day:${i}:amWork`)}
                      isDragSource={amState.isSource}
                      isDragTarget={amState.isTarget}
                      dragPreviewText={dragFill?.sourceValue ?? null}
                      showDownHandle={i < 6}
                      onStartDownHandle={(e) => {
                        e.stopPropagation();
                        e.preventDefault();
                        beginDragFill(i, 'amWork', row.amWork, true, 'down');
                      }}
                      onStartRightHandle={(e) => {
                        e.stopPropagation();
                        e.preventDefault();
                        beginDragFill(i, 'amWork', row.amWork, true, 'right');
                      }}
                      onCellPointerDown={(e) =>
                        handleCellLongPressStart(i, 'amWork', row.amWork, e)
                      }
                      shouldAllowClickFocus={shouldAllowClickFocus}
                    />

                    {/* Afternoon Work (13:00-19:00) */}
                    <CenteredPaperTextarea
                      cellKey={pmState.key}
                      focusKey={`day:${i}:pmWork`}
                      ariaLabel={`${dayName} afternoon work`}
                      maxLength={350}
                      value={row.pmWork}
                      onFocusEdit={handleFieldFocus}
                      onBlurEdit={handleFieldBlur}
                      onChange={(val) => updateDayField(i, 'pmWork', val)}
                      boxStyle={{
                        left: pctX(COLS[7]),
                        top: topCss,
                        width: pctW(COLS[8] - COLS[7]),
                        height: heightCss,
                      }}
                      textStyle={{
                        ...inkStyle,
                        fontSize: `${workFontPx}px`,
                        lineHeight: 1.22,
                      }}
                      boxClassName="bg-transparent hover:bg-sky-500/[0.06] transition-colors px-1 py-0.5"
                      textClassName="font-normal"
                      isMissing={isCellHighlightedMissing(`day:${i}:pmWork`)}
                      isDragSource={pmState.isSource}
                      isDragTarget={pmState.isTarget}
                      dragPreviewText={dragFill?.sourceValue ?? null}
                      showDownHandle={i < 6}
                      onStartDownHandle={(e) => {
                        e.stopPropagation();
                        e.preventDefault();
                        beginDragFill(i, 'pmWork', row.pmWork, true, 'down');
                      }}
                      onCellPointerDown={(e) =>
                        handleCellLongPressStart(i, 'pmWork', row.pmWork, e)
                      }
                      shouldAllowClickFocus={shouldAllowClickFocus}
                    />
                  </React.Fragment>
                );
              })}

              {/* Totals Row: Total Lodge & Total Hours */}
              <input
                type="text"
                inputMode="decimal"
                autoComplete="off"
                autoCorrect="off"
                spellCheck={false}
                aria-label="Total lodge"
                maxLength={10}
                value={sheet.totalLodge}
                onPointerDown={(e) =>
                  handleSheetFieldLongPressStart('totalLodge', 'Total lodge override', e)
                }
                onFocus={(e) => {
                  if (!shouldAllowClickFocus()) {
                    e.currentTarget.blur();
                    return;
                  }
                  handleFieldFocus();
                }}
                onBlur={() => {
                  handleFieldBlur();
                  const formatted = formatLodgeOnBlur(sheetRef.current.totalLodge);
                  if (formatted !== sheetRef.current.totalLodge) {
                    const nextSheet = { ...sheetRef.current, totalLodge: formatted };
                    setSheet(nextSheet);
                    savePaperAppSheet(nextSheet);
                  }
                }}
                onChange={(e) =>
                  commitTypingChange({
                    ...sheet,
                    totalLodge: sanitizeLodgeTyping(e.target.value),
                  })
                }
                placeholder={totals.autoLodge}
                style={{
                  ...inkStyle,
                  left: pctX(COLS[3]),
                  top: pctY(123),
                  width: pctW(COLS[4] - COLS[3]),
                  height: pctH(21),
                }}
                className={`absolute px-1 text-center tabular-nums font-bold ${
                  sheet.inkColor === 'blue'
                    ? 'placeholder:text-[#173b8f]/85'
                    : 'placeholder:text-zinc-900/85'
                } ${cellHighlightClass} ${
                  holdClearKey === 'sheet:totalLodge'
                    ? 'ring-2 ring-inset ring-rose-500 bg-rose-500/15'
                    : ''
                }`}
              />
              <input
                type="text"
                inputMode="text"
                autoComplete="off"
                autoCorrect="off"
                spellCheck={false}
                aria-label="Total hours"
                maxLength={12}
                value={sheet.totalHours}
                onPointerDown={(e) =>
                  handleSheetFieldLongPressStart('totalHours', 'Total hours override', e)
                }
                onFocus={(e) => {
                  if (!shouldAllowClickFocus()) {
                    e.currentTarget.blur();
                    return;
                  }
                  handleFieldFocus();
                }}
                onBlur={handleFieldBlur}
                onChange={(e) =>
                  commitTypingChange({
                    ...sheet,
                    totalHours: sanitizeHoursTyping(e.target.value),
                  })
                }
                placeholder={totals.autoHours}
                style={{
                  ...inkStyle,
                  fontSize:
                    (sheet.totalHours.trim() || totals.autoHours).length >= 6
                      ? `${Math.max(4.8, Number((baseFontPx * 0.82).toFixed(2)))}px`
                      : inkStyle.fontSize,
                  left: pctX(COLS[4]),
                  top: pctY(123),
                  width: pctW(COLS[5] - COLS[4]),
                  height: pctH(21),
                }}
                className={`absolute ${
                  (sheet.totalHours.trim() || totals.autoHours).length >= 6 ? 'px-0.5' : 'px-1'
                } text-center tabular-nums font-bold ${
                  sheet.inkColor === 'blue'
                    ? 'placeholder:text-[#173b8f]/85'
                    : 'placeholder:text-zinc-900/85'
                } ${cellHighlightClass} ${
                  holdClearKey === 'sheet:totalHours'
                    ? 'ring-2 ring-inset ring-rose-500 bg-rose-500/15'
                    : ''
                }`}
              />
            </div>
          </div>
        )}
      </div>

      {/* Inline Toast (above bottom bar) */}
      {toastMsg && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-[calc(4.4rem+env(safe-area-inset-bottom,0px))] left-1/2 -translate-x-1/2 z-[62] max-w-md w-[calc(100%-2rem)] rounded-xl bg-slate-900 dark:bg-slate-800 text-white px-4 py-2 text-xs font-semibold shadow-xl border border-slate-700 text-center pointer-events-none"
        >
          {toastMsg}
        </div>
      )}

      {/* 5-Button One-Handed Ergonomic Bottom Bar */}
      <PaperBottomBar
        sheet={sheet}
        activeMenu={activeMenu}
        onSetActiveMenu={(menu) => {
          if (menu !== null) setToolsOpen(false);
          setActiveMenu(menu);
        }}
        undoCount={undoCount}
        redoCount={redoCount}
        onUndo={handleUndo}
        onRedo={handleRedo}
        onUpdateSheet={commitSheetWithHistory}
        onClearDaysOnly={handleClearDaysOnly}
        onClearSignature={handleClearSignature}
        onClearAll={handleClearAll}
        toolsOpen={toolsOpen}
        onOpenTools={() => setToolsOpen((v) => !v)}
        zoomPercent={zoomPercent}
        onToggleZoom={handleToggleZoom}
        onResetZoom={handleResetZoom}
        pdfBusy={pdfBusy}
        missingCount={missingItems.length}
        onOpenCheck={() => {
          setShowMissingHighlights(true);
          setCheckOpen(true);
        }}
        onPdfAction={handlePdfAction}
      />

      {/* Dedicated Paper Tools Modal */}
      <PaperToolsSheet
        open={toolsOpen}
        sheet={sheet}
        themeMode={themeMode}
        onChangeThemeMode={(mode) => {
          setThemeMode(mode);
          showToast(
            mode === 'auto'
              ? 'Theme: Auto (system).'
              : mode === 'dark'
                ? 'Theme: Dark.'
                : 'Theme: Light.'
          );
        }}
        onClose={() => setToolsOpen(false)}
        onUpdateSheet={commitSheetWithHistory}
        onToast={showToast}
      />

      {/* Foreman Signature Pad */}
      <PaperSignatureDialog
        open={signatureOpen}
        initialSignature={sheet.signature}
        inkColor={sheet.inkColor}
        onClose={() => setSignatureOpen(false)}
        onSave={(sig) => commitSheetWithHistory({ ...sheet, signature: sig })}
      />

      {/* Missing Cells & Rows Check Modal */}
      <PaperCheckModal
        open={checkOpen}
        missing={missingItems}
        highlightsVisible={showMissingHighlights}
        onClose={() => setCheckOpen(false)}
        onJumpToMissing={handleJumpToMissing}
        onToggleHighlights={() => setShowMissingHighlights((v) => !v)}
        onOpenPreview={() => handlePdfAction('preview')}
      />

      {/* Official PDF Preview Modal */}
      <PaperPdfPreviewModal
        open={previewOpen}
        pdfBlob={previewBlob}
        filename={previewFilename}
        missingItems={missingItems}
        onClose={() => setPreviewOpen(false)}
        onOpenCheck={() => {
          setShowMissingHighlights(true);
          setCheckOpen(true);
        }}
        onSend={() => handlePdfAction('send')}
        onSave={() => handlePdfAction('save')}
        onPrint={() => handlePdfAction('print')}
      />

      {/* Clear Single Cell Confirmation Dialog */}
      {pendingClearTarget && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Confirm clear cell"
          className="fixed inset-0 z-[72] flex items-end sm:items-center justify-center p-3 sm:p-4 bg-slate-950/60 backdrop-blur-xs"
          onClick={(e) => {
            if (e.target === e.currentTarget) setPendingClearTarget(null);
          }}
        >
          <div className="w-full max-w-xs rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl p-4 space-y-3">
            <div className="flex items-start gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-900 flex items-center justify-center text-rose-600 dark:text-rose-400 shrink-0">
                <Trash2 className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <h3 className="text-sm font-extrabold text-slate-900 dark:text-slate-50">
                  Clear cell?
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                  {pendingClearTarget.label}
                </p>
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 break-words max-h-20 overflow-y-auto">
              {pendingClearTarget.preview}
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setPendingClearTarget(null)}
                className="min-h-[44px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => executeClearTarget(pendingClearTarget)}
                className="min-h-[44px] rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Clear
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Quick Guide & Phone Install Info Modal */}
      <PaperAboutModal open={aboutOpen} onClose={() => setAboutOpen(false)} />
    </div>
  );
};
