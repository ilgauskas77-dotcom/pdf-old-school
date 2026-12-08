import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, Calendar, ListTodo, Loader2, Lock, LogOut, MapPin, X } from 'lucide-react';
import { PaperBottomBar, type BottomMenuId, type ZoomMode } from './PaperBottomBar';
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
  PAPER_SHORT_DAYS,
  blankPaperAppSheet,
  blankPaperRow,
  calculatePaperDayHours,
  clonePaperSheet,
  computePaperAppTotals,
  formatLongDate,
  formatTimeOnBlur,
  getPaperMissingItems,
  loadPaperAppSheet,
  loadPaperPhrases,
  loadPaperSites,
  sanitizeDecimal,
  sanitizeTimeTyping,
  savePaperAppSheet,
  timeToMinutes,
} from './storage';
import type {
  PaperDayRow,
  PaperMissingItem,
  PaperSavedSite,
  PaperSheetData,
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
}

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
  dragPreviewText: string | null;
  onStartHandleDrag: (e: React.PointerEvent<HTMLButtonElement>) => void;
  onCellPointerDown: (e: React.PointerEvent<HTMLDivElement>) => void;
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
  dragPreviewText,
  onStartHandleDrag,
  onCellPointerDown,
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
      onClick={() => ref.current?.focus()}
      style={boxStyle}
      className={`group/cell absolute flex items-center cursor-text overflow-hidden focus-within:bg-sky-500/[0.09] focus-within:ring-1 focus-within:ring-inset focus-within:ring-sky-600/45 ${boxClassName} ${
        isDragSource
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
          onFocus={onFocusEdit}
          onBlur={onBlurEdit}
          onChange={(e) => onChange(e.target.value)}
          style={textStyle}
          className={`w-full max-h-full bg-transparent resize-none overflow-y-auto focus:outline-none text-left ${textClassName}`}
        />
      )}

      {value.trim().length > 0 && !isDragTarget && (
        <button
          type="button"
          tabIndex={-1}
          aria-label={`Drag to copy ${ariaLabel}`}
          title="Drag across cells to copy"
          onPointerDown={onStartHandleDrag}
          className="absolute bottom-0 right-0 p-1 touch-none cursor-crosshair z-10 opacity-0 pointer-events-none group-focus-within/cell:opacity-100 group-focus-within/cell:pointer-events-auto md:group-hover/cell:opacity-100 md:group-hover/cell:pointer-events-auto transition-opacity"
        >
          <span className="block w-2.5 h-2.5 sm:w-3 sm:h-3 rounded-[3px] bg-sky-600 border border-white shadow-xs" />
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

  const [zoomMode, setZoomMode] = useState<ZoomMode>('fit');
  const [isFullScreen, setIsFullScreen] = useState(false);
  const [deskSize, setDeskSize] = useState<{ width: number; height: number } | null>(null);

  const [activeMenu, setActiveMenu] = useState<BottomMenuId>(null);
  const [toolsOpen, setToolsOpen] = useState(false);
  const [signatureOpen, setSignatureOpen] = useState(false);
  const [checkOpen, setCheckOpen] = useState(false);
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

  type SuggestionField = 'location' | 'amWork' | 'pmWork';
  const [activeSuggestion, setActiveSuggestion] = useState<{
    dayIndex: number;
    field: SuggestionField;
  } | null>(null);
  const [savedPhrases, setSavedPhrases] = useState<string[]>(() => loadPaperPhrases());
  const [savedSites, setSavedSites] = useState<PaperSavedSite[]>(() => loadPaperSites());
  const [keyboardBottomPx, setKeyboardBottomPx] = useState(0);
  const suggestionBlurTimerRef = useRef<number | null>(null);
  const suggestionBarInteractingRef = useRef(false);

  const rootRef = useRef<HTMLDivElement | null>(null);
  const deskRef = useRef<HTMLDivElement | null>(null);
  const wcDateInputRef = useRef<HTMLInputElement | null>(null);

  const showToast = useCallback((msg: string) => {
    setToastMsg(msg);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToastMsg(null), 3400);
  }, []);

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

  // Always start fitted 100% cleanly
  useEffect(() => {
    setZoomMode('fit');
    resetDocZoom();
    deskRef.current?.scrollTo({ top: 0, left: 0, behavior: 'auto' });

    const onPageShow = () => {
      setZoomMode('fit');
      resetDocZoom();
      deskRef.current?.scrollTo({ top: 0, left: 0, behavior: 'auto' });
    };
    window.addEventListener('pageshow', onPageShow);
    return () => window.removeEventListener('pageshow', onPageShow);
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
  }, [isFullScreen, zoomMode]);

  useEffect(() => {
    const onFsChange = () => {
      if (!document.fullscreenElement) {
        setIsFullScreen((was) => {
          if (was) {
            setZoomMode('fit');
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

  useEffect(() => {
    if (!activeSuggestion) {
      setKeyboardBottomPx(0);
      return;
    }
    const vv = window.visualViewport;
    if (!vv) return;
    const updateOffset = () => {
      const inset = Math.max(0, Math.round(window.innerHeight - (vv.height + vv.offsetTop)));
      setKeyboardBottomPx(inset > 80 ? inset : 0);
    };
    updateOffset();
    vv.addEventListener('resize', updateOffset);
    vv.addEventListener('scroll', updateOffset);
    return () => {
      vv.removeEventListener('resize', updateOffset);
      vv.removeEventListener('scroll', updateOffset);
    };
  }, [activeSuggestion]);

  const handleFieldFocus = () => {
    typingUndoCapturedRef.current = false;
  };

  const handleFieldBlur = () => {
    typingUndoCapturedRef.current = false;
  };

  const handleSuggestionFocus = (dayIndex: number, field: SuggestionField) => {
    handleFieldFocus();
    if (suggestionBlurTimerRef.current !== null) {
      window.clearTimeout(suggestionBlurTimerRef.current);
      suggestionBlurTimerRef.current = null;
    }
    suggestionBarInteractingRef.current = false;
    setSavedPhrases(loadPaperPhrases());
    setSavedSites(loadPaperSites());
    setActiveSuggestion({ dayIndex, field });
  };

  const handleSuggestionBlur = () => {
    handleFieldBlur();
    if (suggestionBlurTimerRef.current !== null) {
      window.clearTimeout(suggestionBlurTimerRef.current);
    }
    suggestionBlurTimerRef.current = window.setTimeout(() => {
      suggestionBlurTimerRef.current = null;
      if (suggestionBarInteractingRef.current) {
        suggestionBarInteractingRef.current = false;
        return;
      }
      setActiveSuggestion(null);
    }, 150);
  };

  const applySuggestedPhrase = (phrase: string) => {
    if (!activeSuggestion || activeSuggestion.field === 'location') return;
    const { dayIndex, field } = activeSuggestion;
    const raw = sheetRef.current.days[dayIndex]?.[field] ?? '';
    const trimmed = raw.trim();
    let nextValue: string;

    if (!trimmed) {
      nextValue = phrase.slice(0, 350);
    } else if (raw.includes(';')) {
      const parts = raw.split(';');
      const prefix = parts
        .slice(0, -1)
        .map((p) => p.trim())
        .filter(Boolean);
      nextValue = [...prefix, phrase].join('; ').slice(0, 350);
    } else if (savedPhrases.some((p) => p.toLowerCase() === trimmed.toLowerCase())) {
      nextValue = `${trimmed}; ${phrase}`.slice(0, 350);
    } else {
      nextValue = phrase.slice(0, 350);
    }

    const days = sheetRef.current.days.map((row, idx) =>
      idx === dayIndex ? { ...row, [field]: nextValue } : row
    );
    commitSheetWithHistory(
      { ...sheetRef.current, days },
      `Added to ${PAPER_SHORT_DAYS[dayIndex]} ${field === 'amWork' ? 'AM' : 'PM'}.`
    );
  };

  const applySuggestedSite = (site: PaperSavedSite) => {
    if (!activeSuggestion || activeSuggestion.field !== 'location') return;
    const { dayIndex } = activeSuggestion;
    const formatted = [site.job, site.site, site.town].filter(Boolean).join('\n').slice(0, 180);
    const days = sheetRef.current.days.map((row, idx) =>
      idx === dayIndex ? { ...row, location: formatted } : row
    );
    commitSheetWithHistory(
      { ...sheetRef.current, days },
      `Site added to ${PAPER_SHORT_DAYS[dayIndex]}.`
    );
    setActiveSuggestion(null);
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
      let nextHours = row.hours;
      if (timeToMinutes(nextStart) !== null && timeToMinutes(nextFinish) !== null) {
        nextHours = calculatePaperDayHours(nextStart, nextFinish);
      } else if (val === '' && row.hours === calculatePaperDayHours(row.start, row.finish)) {
        nextHours = '';
      }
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
    const bothValid = timeToMinutes(nextStart) !== null && timeToMinutes(nextFinish) !== null;
    const changed = formatted !== row[field];
    if (!changed && !(bothValid && !row.hours)) return;

    const days = sheetRef.current.days.map((r, i) => {
      if (i !== dayIndex) return r;
      let nextHours = r.hours;
      if (bothValid && (changed || !r.hours)) {
        nextHours = calculatePaperDayHours(nextStart, nextFinish);
      } else if (!formatted && r.hours === calculatePaperDayHours(r.start, r.finish)) {
        nextHours = '';
      }
      return { ...r, [field]: formatted, hours: nextHours };
    });
    const nextSheet = { ...sheetRef.current, days };
    setSheet(nextSheet);
    savePaperAppSheet(nextSheet);
  };

  // Drag-to-copy across cells (even L-shape)
  const cancelPendingLongPress = () => {
    if (longPressTimerRef.current !== null) {
      window.clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
    longPressOriginRef.current = null;
  };

  const beginDragFill = (dayIndex: number, field: keyof PaperDayRow, value: string) => {
    const rawValue = sheetRef.current.days[dayIndex]?.[field] ?? value;
    if (!rawValue.trim()) return;
    cancelPendingLongPress();
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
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
    if (e.button !== 0 || !rawValue.trim() || dragFillRef.current) return;
    cancelPendingLongPress();
    longPressOriginRef.current = { x: e.clientX, y: e.clientY };
    longPressTimerRef.current = window.setTimeout(() => {
      longPressTimerRef.current = null;
      longPressOriginRef.current = null;
      beginDragFill(dayIndex, field, sheetRef.current.days[dayIndex]?.[field] ?? rawValue);
    }, 260);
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
      if (!active) return;
      dragFillRef.current = null;
      setDragFill(null);

      const targets = active.visitedKeys.filter((k) => k !== active.sourceKey);
      if (!targets.length) return;

      const copyValue = normalizeCellValue(active.sourceField, active.sourceValue);
      const [sourceDayStr] = active.sourceKey.split(':');
      const sourceDayIdx = Number(sourceDayStr);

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
        `Copied to ${targets.length} ${targets.length === 1 ? 'cell' : 'cells'}.`
      );
    };

    const cancelDrag = () => {
      cancelPendingLongPress();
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
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', finishDrag);
      window.removeEventListener('pointercancel', cancelDrag);
    };
  }, [commitSheetWithHistory]);

  useEffect(() => {
    if (!dragFill) return;
    const prevUserSelect = document.body.style.userSelect;
    document.body.style.userSelect = 'none';
    const preventTouchScroll = (e: TouchEvent) => {
      if (dragFillRef.current) e.preventDefault();
    };
    window.addEventListener('touchmove', preventTouchScroll, { passive: false });
    return () => {
      document.body.style.userSelect = prevUserSelect;
      window.removeEventListener('touchmove', preventTouchScroll);
    };
  }, [Boolean(dragFill)]);

  const toggleFullScreen = () => {
    const next = !isFullScreen;
    setZoomMode('fit');
    setIsFullScreen(next);
    resetDocZoom();
    deskRef.current?.scrollTo({ top: 0, left: 0, behavior: 'auto' });
    try {
      if (next) {
        const el = rootRef.current;
        if (el?.requestFullscreen && document.fullscreenEnabled) {
          Promise.resolve(el.requestFullscreen()).catch(() => {});
        }
      } else if (document.fullscreenElement && document.exitFullscreen) {
        Promise.resolve(document.exitFullscreen()).catch(() => {});
      }
    } catch {
      // Inline fullscreen overlay works automatically
    }
  };

  const resetView = () => {
    setZoomMode('fit');
    resetDocZoom();
    deskRef.current?.scrollTo({ top: 0, left: 0, behavior: 'auto' });
  };

  const handleStepZoom = (deltaPct: number) => {
    setZoomMode((curr) => {
      const base = curr === 'fit' ? 100 : curr;
      const next = Math.min(260, Math.max(100, base + deltaPct));
      return next <= 105 ? 'fit' : next;
    });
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
        const bothValid = timeToMinutes(start) !== null && timeToMinutes(finish) !== null;
        const hours = !row.hours && bothValid ? calculatePaperDayHours(start, finish) : row.hours;
        return { ...row, start, finish, hours };
      });
      const exportSheet = { ...sheetRef.current, days: normalizedDays };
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

  const suggestedPhrases = useMemo(() => {
    if (!activeSuggestion || activeSuggestion.field === 'location') return [];
    const raw = sheet.days[activeSuggestion.dayIndex]?.[activeSuggestion.field] ?? '';
    const trimmed = raw.trim();
    if (!trimmed) return savedPhrases;
    if (!raw.includes(';') && savedPhrases.some((p) => p.toLowerCase() === trimmed.toLowerCase())) {
      return savedPhrases.filter((p) => p.toLowerCase() !== trimmed.toLowerCase());
    }
    const parts = raw.split(';');
    const query = parts[parts.length - 1].trim().toLowerCase();
    if (!query) return savedPhrases;
    return savedPhrases.filter((p) => p.toLowerCase().includes(query));
  }, [activeSuggestion, sheet.days, savedPhrases]);

  const suggestedSites = useMemo(() => {
    if (!activeSuggestion || activeSuggestion.field !== 'location') return [];
    const raw = sheet.days[activeSuggestion.dayIndex]?.location ?? '';
    const query = raw.trim().toLowerCase();
    if (!query) return savedSites;
    const isExactSite = savedSites.some(
      (s) => [s.job, s.site, s.town].filter(Boolean).join('\n').toLowerCase() === query
    );
    if (isExactSite) return savedSites;
    return savedSites.filter((s) =>
      [s.job, s.site, s.town].filter(Boolean).join(' ').toLowerCase().includes(query)
    );
  }, [activeSuggestion, sheet.days, savedSites]);

  const showSuggestionsBar = Boolean(
    activeSuggestion &&
      !activeMenu &&
      !toolsOpen &&
      !signatureOpen &&
      !checkOpen &&
      !previewOpen &&
      !dragFill
  );

  const handleJumpToMissing = useCallback((item: PaperMissingItem) => {
    setShowMissingHighlights(true);
    let focusKey = item.key;
    if (item.kind === 'day' && typeof item.day === 'number') {
      focusKey = `day:${item.day}:${item.field ?? 'start'}`;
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

  const effectiveScalePct = zoomMode === 'fit' ? 100 : zoomMode;

  const activeSheetSize = useMemo(() => {
    const baseW = fittedDimensions?.width ?? 360;
    const baseH = fittedDimensions?.height ?? Math.floor(360 * (PDF_H / PDF_W));
    if (zoomMode === 'fit') {
      return { width: baseW, height: baseH };
    }
    const targetW = Math.max(baseW, Math.round((baseW * zoomMode) / 100));
    return { width: targetW, height: Math.round(targetW * (PDF_H / PDF_W)) };
  }, [fittedDimensions, zoomMode]);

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
          ? 'fixed inset-0 z-50 flex flex-col bg-slate-200 dark:bg-slate-950 text-slate-900 dark:text-slate-100 overflow-hidden'
          : 'flex-1 flex flex-col min-h-0 bg-slate-200 dark:bg-slate-950 text-slate-900 dark:text-slate-100 overflow-hidden'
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
              {sheet.totalHours.trim() || totals.autoHours || '0'}h ·{' '}
              {sheet.totalLodge.trim() || totals.autoLodge || '£0'}
            </span>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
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
        className={`flex-1 min-h-0 p-2 sm:p-4 mb-[calc(58px+env(safe-area-inset-bottom,0px))] ${
          zoomMode === 'fit'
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
            className="relative mx-auto bg-[#fdfcf8] shadow-xl border border-slate-300 rounded-[2px] overflow-hidden shrink-0"
            style={{
              width: `${activeSheetSize.width}px`,
              height: `${activeSheetSize.height}px`,
            }}
          >
            {bgImage ? (
              <img
                src={bgImage}
                alt="SPV Paper Timesheet"
                className="absolute inset-0 w-full h-full object-fill pointer-events-none select-none"
              />
            ) : (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 text-slate-500">
                <Loader2 className="w-6 h-6 animate-spin text-[#162d4b]" />
                <span className="text-xs font-medium">Loading paper sheet…</span>
              </div>
            )}

            {/* Floating Drag-to-Copy Banner */}
            {dragFill && (
              <div className="pointer-events-none absolute top-2 left-1/2 -translate-x-1/2 z-20 px-3 py-1 rounded-full bg-sky-700 text-white text-[11px] font-bold shadow-md whitespace-nowrap">
                {dragFill.visitedKeys.length > 1
                  ? `Copying to ${dragFill.visitedKeys.length - 1} ${
                      dragFill.visitedKeys.length - 1 === 1 ? 'cell' : 'cells'
                    }…`
                  : 'Drag across cells to copy…'}
              </div>
            )}

            {/* Floating Missing-Fields Highlight Banner */}
            {showMissingHighlights && missingItems.length > 0 && (
              <div className="absolute top-2 left-1/2 -translate-x-1/2 z-20 flex items-center gap-1.5 rounded-full bg-rose-600 text-white px-3 py-1 text-[11px] font-bold shadow-md whitespace-nowrap">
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
                onFocus={handleFieldFocus}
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
                  isCellHighlightedMissing('basics:employee') ? missingCellClass : ''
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
                  isCellHighlightedMissing('basics:week') ? missingCellClass : ''
                }`}
              >
                <input
                  type="text"
                  data-paper-focus="basics:week"
                  aria-label="Week commencing"
                  maxLength={40}
                  value={sheet.weekCommencing}
                  onFocus={handleFieldFocus}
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
                onFocus={handleFieldFocus}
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
                  isCellHighlightedMissing('basics:foreman') ? missingCellClass : ''
                }`}
              />

              {/* Foreman Signature Box */}
              <button
                type="button"
                data-paper-focus="signature"
                aria-label="Foreman signature"
                onClick={() => setSignatureOpen(true)}
                style={{
                  ...inkStyle,
                  left: pctX(382),
                  top: pctY(768),
                  width: pctW(176),
                  height: pctH(25),
                }}
                className={`absolute px-1.5 flex items-center justify-center cursor-pointer ${cellHighlightClass} ${
                  isCellHighlightedMissing('signature') ? missingCellClass : ''
                }`}
              >
                {sheet.signature ? (
                  <img
                    src={sheet.signature}
                    alt="Foreman signature"
                    className="w-full h-full object-contain pointer-events-none"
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
                        onFocus={handleFieldFocus}
                        onChange={(e) => handleTimeChange(i, 'start', e.target.value)}
                        onBlur={() => handleTimeBlur(i, 'start')}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') e.currentTarget.blur();
                        }}
                        style={inkStyle}
                        className={`w-full h-full px-1 text-center tabular-nums font-normal ${cellHighlightClass}`}
                      />
                      {row.start.trim().length > 0 && !startState.isTarget && (
                        <button
                          type="button"
                          tabIndex={-1}
                          aria-label={`Drag to copy ${dayName} start`}
                          onPointerDown={(e) => {
                            e.stopPropagation();
                            e.preventDefault();
                            beginDragFill(i, 'start', row.start);
                          }}
                          className="absolute bottom-0 right-0 p-1 touch-none cursor-crosshair z-10 opacity-0 pointer-events-none group-focus-within/cell:opacity-100 group-focus-within/cell:pointer-events-auto md:group-hover/cell:opacity-100 md:group-hover/cell:pointer-events-auto transition-opacity"
                        >
                          <span className="block w-2 h-2 rounded-[2px] bg-sky-600 border border-white shadow-xs" />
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
                        onFocus={handleFieldFocus}
                        onChange={(e) => handleTimeChange(i, 'finish', e.target.value)}
                        onBlur={() => handleTimeBlur(i, 'finish')}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') e.currentTarget.blur();
                        }}
                        style={inkStyle}
                        className={`w-full h-full px-1 text-center tabular-nums font-normal ${cellHighlightClass}`}
                      />
                      {row.finish.trim().length > 0 && !finishState.isTarget && (
                        <button
                          type="button"
                          tabIndex={-1}
                          aria-label={`Drag to copy ${dayName} finish`}
                          onPointerDown={(e) => {
                            e.stopPropagation();
                            e.preventDefault();
                            beginDragFill(i, 'finish', row.finish);
                          }}
                          className="absolute bottom-0 right-0 p-1 touch-none cursor-crosshair z-10 opacity-0 pointer-events-none group-focus-within/cell:opacity-100 group-focus-within/cell:pointer-events-auto md:group-hover/cell:opacity-100 md:group-hover/cell:pointer-events-auto transition-opacity"
                        >
                          <span className="block w-2 h-2 rounded-[2px] bg-sky-600 border border-white shadow-xs" />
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
                        maxLength={8}
                        value={row.lodge}
                        onFocus={handleFieldFocus}
                        onBlur={handleFieldBlur}
                        onChange={(e) => updateDayField(i, 'lodge', sanitizeDecimal(e.target.value))}
                        style={inkStyle}
                        className={`w-full h-full px-1 text-center tabular-nums font-normal ${cellHighlightClass}`}
                      />
                      {row.lodge.trim().length > 0 && !lodgeState.isTarget && (
                        <button
                          type="button"
                          tabIndex={-1}
                          aria-label={`Drag to copy ${dayName} lodge`}
                          onPointerDown={(e) => {
                            e.stopPropagation();
                            e.preventDefault();
                            beginDragFill(i, 'lodge', row.lodge);
                          }}
                          className="absolute bottom-0 right-0 p-1 touch-none cursor-crosshair z-10 opacity-0 pointer-events-none group-focus-within/cell:opacity-100 group-focus-within/cell:pointer-events-auto md:group-hover/cell:opacity-100 md:group-hover/cell:pointer-events-auto transition-opacity"
                        >
                          <span className="block w-2 h-2 rounded-[2px] bg-sky-600 border border-white shadow-xs" />
                        </button>
                      )}
                    </div>

                    {/* Hours */}
                    <div
                      data-paper-cell={hoursState.key}
                      onPointerDown={(e) => handleCellLongPressStart(i, 'hours', row.hours, e)}
                      style={{
                        left: pctX(COLS[4]),
                        top: topCss,
                        width: pctW(COLS[5] - COLS[4]),
                        height: heightCss,
                      }}
                      className={`group/cell absolute overflow-hidden ${
                        hoursState.isSource
                          ? 'ring-2 ring-inset ring-sky-600 bg-sky-500/15'
                          : hoursState.isTarget
                            ? 'ring-2 ring-inset ring-sky-500 bg-sky-500/20'
                            : isCellHighlightedMissing(`day:${i}:hours`)
                              ? missingCellClass
                              : ''
                      }`}
                    >
                      <input
                        type="text"
                        data-paper-focus={`day:${i}:hours`}
                        inputMode="decimal"
                        autoComplete="off"
                        autoCorrect="off"
                        spellCheck={false}
                        aria-label={`${dayName} hours`}
                        maxLength={8}
                        value={row.hours}
                        onFocus={handleFieldFocus}
                        onBlur={handleFieldBlur}
                        onChange={(e) => updateDayField(i, 'hours', sanitizeDecimal(e.target.value))}
                        style={inkStyle}
                        className={`w-full h-full px-1 text-center tabular-nums font-bold ${cellHighlightClass}`}
                      />
                      {row.hours.trim().length > 0 && !hoursState.isTarget && (
                        <button
                          type="button"
                          tabIndex={-1}
                          aria-label={`Drag to copy ${dayName} hours`}
                          onPointerDown={(e) => {
                            e.stopPropagation();
                            e.preventDefault();
                            beginDragFill(i, 'hours', row.hours);
                          }}
                          className="absolute bottom-0 right-0 p-1 touch-none cursor-crosshair z-10 opacity-0 pointer-events-none group-focus-within/cell:opacity-100 group-focus-within/cell:pointer-events-auto md:group-hover/cell:opacity-100 md:group-hover/cell:pointer-events-auto transition-opacity"
                        >
                          <span className="block w-2 h-2 rounded-[2px] bg-sky-600 border border-white shadow-xs" />
                        </button>
                      )}
                    </div>

                    {/* Job No & Site */}
                    <CenteredPaperTextarea
                      cellKey={locState.key}
                      focusKey={`day:${i}:location`}
                      ariaLabel={`${dayName} job number and site`}
                      maxLength={180}
                      value={row.location}
                      onFocusEdit={() => handleSuggestionFocus(i, 'location')}
                      onBlurEdit={handleSuggestionBlur}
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
                      onStartHandleDrag={(e) => {
                        e.stopPropagation();
                        e.preventDefault();
                        beginDragFill(i, 'location', row.location);
                      }}
                      onCellPointerDown={(e) =>
                        handleCellLongPressStart(i, 'location', row.location, e)
                      }
                    />

                    {/* Morning Work (07:00-13:00) */}
                    <CenteredPaperTextarea
                      cellKey={amState.key}
                      focusKey={`day:${i}:amWork`}
                      ariaLabel={`${dayName} morning work`}
                      maxLength={350}
                      value={row.amWork}
                      onFocusEdit={() => handleSuggestionFocus(i, 'amWork')}
                      onBlurEdit={handleSuggestionBlur}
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
                      onStartHandleDrag={(e) => {
                        e.stopPropagation();
                        e.preventDefault();
                        beginDragFill(i, 'amWork', row.amWork);
                      }}
                      onCellPointerDown={(e) =>
                        handleCellLongPressStart(i, 'amWork', row.amWork, e)
                      }
                    />

                    {/* Afternoon Work (13:00-19:00) */}
                    <CenteredPaperTextarea
                      cellKey={pmState.key}
                      focusKey={`day:${i}:pmWork`}
                      ariaLabel={`${dayName} afternoon work`}
                      maxLength={350}
                      value={row.pmWork}
                      onFocusEdit={() => handleSuggestionFocus(i, 'pmWork')}
                      onBlurEdit={handleSuggestionBlur}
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
                      onStartHandleDrag={(e) => {
                        e.stopPropagation();
                        e.preventDefault();
                        beginDragFill(i, 'pmWork', row.pmWork);
                      }}
                      onCellPointerDown={(e) =>
                        handleCellLongPressStart(i, 'pmWork', row.pmWork, e)
                      }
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
                onFocus={handleFieldFocus}
                onBlur={handleFieldBlur}
                onChange={(e) =>
                  commitTypingChange({
                    ...sheet,
                    totalLodge: sanitizeDecimal(e.target.value),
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
                } ${cellHighlightClass}`}
              />
              <input
                type="text"
                inputMode="decimal"
                autoComplete="off"
                autoCorrect="off"
                spellCheck={false}
                aria-label="Total hours"
                maxLength={10}
                value={sheet.totalHours}
                onFocus={handleFieldFocus}
                onBlur={handleFieldBlur}
                onChange={(e) =>
                  commitTypingChange({
                    ...sheet,
                    totalHours: sanitizeDecimal(e.target.value),
                  })
                }
                placeholder={totals.autoHours}
                style={{
                  ...inkStyle,
                  left: pctX(COLS[4]),
                  top: pctY(123),
                  width: pctW(COLS[5] - COLS[4]),
                  height: pctH(21),
                }}
                className={`absolute px-1 text-center tabular-nums font-bold ${
                  sheet.inkColor === 'blue'
                    ? 'placeholder:text-[#173b8f]/85'
                    : 'placeholder:text-zinc-900/85'
                } ${cellHighlightClass}`}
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

      {/* Quick-Pick Suggestions Bar when editing Work (AM/PM) or Job No & Site */}
      {showSuggestionsBar && activeSuggestion && (
        <div
          role="region"
          aria-label="Quick suggestions"
          onPointerDown={() => {
            suggestionBarInteractingRef.current = true;
          }}
          style={keyboardBottomPx > 0 ? { bottom: `${keyboardBottomPx + 8}px` } : undefined}
          className={`fixed left-2 right-2 sm:left-1/2 sm:-translate-x-1/2 sm:w-full sm:max-w-xl z-[55] ${
            keyboardBottomPx > 0 ? '' : 'bottom-[calc(4.35rem+env(safe-area-inset-bottom,0px))]'
          } rounded-2xl bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border border-slate-200 dark:border-slate-700 shadow-2xl px-2.5 py-2 space-y-1.5`}
        >
          <div className="flex items-center justify-between gap-2 px-0.5">
            <span className="flex items-center gap-1.5 text-[11px] font-bold text-slate-600 dark:text-slate-300">
              {activeSuggestion.field === 'location' ? (
                <MapPin className="w-3.5 h-3.5 text-[#162d4b] dark:text-amber-400" />
              ) : (
                <ListTodo className="w-3.5 h-3.5 text-[#162d4b] dark:text-amber-400" />
              )}
              <span>
                {PAPER_SHORT_DAYS[activeSuggestion.dayIndex]}{' '}
                {activeSuggestion.field === 'location'
                  ? 'Site'
                  : activeSuggestion.field === 'amWork'
                    ? 'AM'
                    : 'PM'}{' '}
                suggestions
              </span>
            </span>
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => setActiveSuggestion(null)}
              aria-label="Hide suggestions"
              className="p-1 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
            {activeSuggestion.field === 'location' ? (
              suggestedSites.length > 0 ? (
                suggestedSites.map((site) => (
                  <button
                    key={site.id}
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => applySuggestedSite(site)}
                    className="shrink-0 max-w-[240px] min-h-[34px] px-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-[#162d4b] hover:text-white hover:border-[#162d4b] dark:hover:bg-amber-500 dark:hover:text-slate-950 text-xs font-semibold text-slate-800 dark:text-slate-100 truncate cursor-pointer transition-colors"
                  >
                    {[site.job, site.site, site.town].filter(Boolean).join(' · ') || 'Saved site'}
                  </button>
                ))
              ) : (
                <span className="px-1 py-1 text-xs text-slate-400">
                  No matching saved sites
                </span>
              )
            ) : suggestedPhrases.length > 0 ? (
              suggestedPhrases.map((phrase, idx) => (
                <button
                  key={`${idx}-${phrase}`}
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => applySuggestedPhrase(phrase)}
                  className="shrink-0 max-w-[260px] min-h-[34px] px-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-[#162d4b] hover:text-white hover:border-[#162d4b] dark:hover:bg-amber-500 dark:hover:text-slate-950 text-xs font-medium text-slate-800 dark:text-slate-100 truncate cursor-pointer transition-colors"
                >
                  {phrase}
                </button>
              ))
            ) : (
              <span className="px-1 py-1 text-xs text-slate-400">
                No matching work phrases
              </span>
            )}
          </div>
        </div>
      )}

      {/* 5-Button One-Handed Ergonomic Bottom Bar */}
      <PaperBottomBar
        sheet={sheet}
        activeMenu={activeMenu}
        onSetActiveMenu={(menu) => {
          if (menu !== null) {
            setToolsOpen(false);
            setActiveSuggestion(null);
          }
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
        onOpenTools={() => {
          setActiveSuggestion(null);
          setToolsOpen((v) => !v);
        }}
        zoomMode={zoomMode}
        effectiveScalePct={effectiveScalePct}
        isFullScreen={isFullScreen}
        onSelectZoom={setZoomMode}
        onStepZoom={handleStepZoom}
        onToggleFullScreen={toggleFullScreen}
        onResetView={resetView}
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
    </div>
  );
};
