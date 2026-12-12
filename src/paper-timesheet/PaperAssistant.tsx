import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  BookmarkCheck,
  Check,
  CheckCircle2,
  Eye,
  Loader2,
  Mic,
  RotateCcw,
  Send,
  Share2,
  Square,
  Trash2,
  X,
} from 'lucide-react';
import {
  PAPER_SHORT_DAYS,
  blankPaperRow,
  calculatePaperDayHours,
  clonePaperSheet,
  formatHoursDisplay,
  formatLodgeOnBlur,
  formatLongDate,
  formatTimeOnBlur,
  getMondayIso,
  loadPaperSitePresets,
  loadPaperWorkCategories,
} from './storage';
import type { PaperDayRow, PaperSheetData } from './types';

const ORB_POS_STORAGE_KEY = 'spv-paper-app-assistant-orb-v1';
const DENZEL_MEMORY_STORAGE_KEY = 'spv-paper-app-denzel-memory-v1';
const ORB_SIZE = 58;
const TOP_SAFE = 58;
const BOTTOM_SAFE = 72;
const EDGE_MARGIN = 10;
const HOLD_TO_TALK_MS = 420;

interface OrbPosition {
  x: number;
  y: number;
}

function clampOrbPosition(pos: OrbPosition): OrbPosition {
  if (typeof window === 'undefined') return pos;
  const maxX = Math.max(EDGE_MARGIN, window.innerWidth - ORB_SIZE - EDGE_MARGIN);
  const maxY = Math.max(TOP_SAFE, window.innerHeight - BOTTOM_SAFE - ORB_SIZE);
  return {
    x: Math.min(maxX, Math.max(EDGE_MARGIN, Math.round(pos.x))),
    y: Math.min(maxY, Math.max(TOP_SAFE, Math.round(pos.y))),
  };
}

function loadInitialOrbPosition(): OrbPosition {
  if (typeof window === 'undefined') return { x: 280, y: 420 };
  const fallback: OrbPosition = {
    x: window.innerWidth - ORB_SIZE - 12,
    y: window.innerHeight - BOTTOM_SAFE - ORB_SIZE - 10,
  };
  try {
    const raw = localStorage.getItem(ORB_POS_STORAGE_KEY);
    if (!raw) return clampOrbPosition(fallback);
    const parsed = JSON.parse(raw) as Partial<OrbPosition>;
    if (typeof parsed.x === 'number' && typeof parsed.y === 'number') {
      return clampOrbPosition({ x: parsed.x, y: parsed.y });
    }
    return clampOrbPosition(fallback);
  } catch {
    return clampOrbPosition(fallback);
  }
}

function loadDenzelMemory(): string[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(DENZEL_MEMORY_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((x): x is string => typeof x === 'string')
      .map((x) => x.trim().slice(0, 180))
      .filter(Boolean)
      .slice(0, 25);
  } catch {
    return [];
  }
}

function saveDenzelMemory(items: string[]): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(DENZEL_MEMORY_STORAGE_KEY, JSON.stringify(items.slice(0, 25)));
  } catch {
    // ignore storage errors
  }
}

function mergeDenzelMemory(
  current: string[],
  toSave?: string[],
  toForget?: string[]
): { next: string[]; added: string[]; removed: string[] } {
  let next = [...current];
  const removed: string[] = [];
  const added: string[] = [];

  if (Array.isArray(toForget) && toForget.length > 0) {
    const needles = toForget.map((s) => s.trim().toLowerCase()).filter(Boolean);
    next = next.filter((item) => {
      const lower = item.toLowerCase();
      const matched = needles.some((n) => lower.includes(n) || n.includes(lower));
      if (matched) removed.push(item);
      return !matched;
    });
  }

  if (Array.isArray(toSave) && toSave.length > 0) {
    for (const raw of toSave) {
      const clean = raw.trim().slice(0, 180);
      if (!clean) continue;
      const lower = clean.toLowerCase();
      const already = next.some((item) => item.toLowerCase() === lower);
      if (!already) {
        next.unshift(clean);
        added.push(clean);
      }
    }
  }

  return { next: next.slice(0, 25), added, removed };
}

type AssistantActionType = 'none' | 'check' | 'share' | 'preview';

interface AssistantDayUpdate {
  dayIndex: number;
  start?: string;
  finish?: string;
  lodge?: string;
  hours?: string;
  location?: string;
  amWork?: string;
  pmWork?: string;
  clearDay?: boolean;
  clearJobs?: boolean;
  overwriteConfirmed?: boolean;
}

interface AssistantApiResponse {
  transcript?: string;
  reply?: string;
  action?: AssistantActionType;
  memorySave?: string[];
  memoryForget?: string[];
  headerUpdates?: {
    employee?: string;
    foreman?: string;
    weekOffset?: number;
  };
  dayUpdates?: AssistantDayUpdate[];
  error?: string;
}

interface ConflictFieldPatch {
  dayIndex: number;
  dayLabel: string;
  field: keyof PaperDayRow;
  fieldLabel: string;
  oldValue: string;
  newValue: string;
}

interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  isVoice?: boolean;
  appliedChanges?: string[];
  savedMemories?: string[];
  removedMemories?: string[];
  action?: AssistantActionType;
  conflicts?: ConflictFieldPatch[];
  conflictStatus?: 'pending' | 'overwritten' | 'kept';
  canUndo?: boolean;
}

interface SheetStatusSnapshot {
  isSorted: boolean;
  missingCount: number;
  missingLabels: string[];
  hoursDisplay: string;
  lodgeDisplay: string;
  hasSignature: boolean;
}

export interface PaperDenzelAssistantProps {
  orbVisible: boolean;
  modalOpen: boolean;
  sheet: PaperSheetData;
  undoCount: number;
  sheetStatus: SheetStatusSnapshot;
  onOpenModal: () => void;
  onCloseModal: () => void;
  onUpdateSheet: (next: PaperSheetData) => void;
  onUndo: () => void;
  onOpenCheck: () => void;
  onSharePdf: () => void;
  onPreviewPdf: () => void;
}

const DAY_FIELD_SHORT_LABELS: Record<keyof PaperDayRow, string> = {
  start: 'Start',
  finish: 'Finish',
  lodge: 'Lodge',
  hours: 'Hours',
  location: 'Site',
  amWork: 'AM work',
  pmWork: 'PM work',
};

function pickSupportedAudioMimeType(): string {
  if (typeof MediaRecorder === 'undefined') return '';
  const candidates = [
    'audio/webm;codecs=opus',
    'audio/webm',
    'audio/mp4',
    'audio/aac',
    'audio/ogg;codecs=opus',
  ];
  for (const mime of candidates) {
    try {
      if (MediaRecorder.isTypeSupported(mime)) return mime;
    } catch {
      // ignore unsupported check
    }
  }
  return '';
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const commaIdx = result.indexOf(',');
      if (commaIdx < 0) {
        reject(new Error('Failed to encode audio recording.'));
        return;
      }
      resolve(result.slice(commaIdx + 1));
    };
    reader.onerror = () => reject(new Error('Failed to read audio recording.'));
    reader.readAsDataURL(blob);
  });
}

function planAssistantUpdates(
  current: PaperSheetData,
  data: AssistantApiResponse
): {
  nextSheet: PaperSheetData;
  changes: string[];
  changed: boolean;
  conflicts: ConflictFieldPatch[];
} {
  const next = clonePaperSheet(current);
  const changes: string[] = [];
  const conflicts: ConflictFieldPatch[] = [];

  const header = data.headerUpdates;
  if (header && typeof header === 'object') {
    if (typeof header.employee === 'string' && header.employee.trim()) {
      const val = header.employee.trim().slice(0, 80);
      if (val !== next.employee) {
        next.employee = val;
        changes.push(`Employee: ${val}`);
      }
    }
    if (typeof header.foreman === 'string' && header.foreman.trim()) {
      const val = header.foreman.trim().slice(0, 80);
      if (val !== next.foreman) {
        next.foreman = val;
        changes.push(`Foreman: ${val}`);
      }
    }
    if (
      typeof header.weekOffset === 'number' &&
      Number.isInteger(header.weekOffset) &&
      header.weekOffset >= -3 &&
      header.weekOffset <= 0
    ) {
      const formatted = formatLongDate(getMondayIso(header.weekOffset));
      if (formatted !== next.weekCommencing) {
        next.weekCommencing = formatted;
        changes.push(`Week: ${formatted}`);
      }
    }
  }

  let touchedHoursOrLodge = false;
  const updates = Array.isArray(data.dayUpdates) ? data.dayUpdates : [];

  for (const upd of updates) {
    if (!upd || typeof upd.dayIndex !== 'number') continue;
    const idx = Math.trunc(upd.dayIndex);
    if (idx < 0 || idx > 6) continue;

    const dayLabel = PAPER_SHORT_DAYS[idx] ?? `Day ${idx + 1}`;
    const existingRow = next.days[idx];
    if (!existingRow) continue;

    if (upd.clearDay) {
      next.days[idx] = blankPaperRow();
      touchedHoursOrLodge = true;
      changes.push(`${dayLabel}: Cleared day`);
      continue;
    }

    if (upd.clearJobs) {
      next.days[idx] = {
        ...existingRow,
        location: '',
        amWork: '',
        pmWork: '',
      };
      changes.push(`${dayLabel}: Cleared site & work`);
      continue;
    }

    const row = { ...existingRow };
    const allowOverwrite = Boolean(upd.overwriteConfirmed);
    let timesModified = false;

    const tryApplyField = (
      field: keyof PaperDayRow,
      incomingVal: string,
      displayLabel?: string
    ): boolean => {
      const existingVal = row[field].trim();
      if (!incomingVal) return false;
      if (existingVal.toLowerCase() === incomingVal.toLowerCase()) return false;

      if (existingVal && !allowOverwrite) {
        conflicts.push({
          dayIndex: idx,
          dayLabel,
          field,
          fieldLabel: DAY_FIELD_SHORT_LABELS[field],
          oldValue: existingVal,
          newValue: incomingVal,
        });
        return false;
      }

      row[field] = incomingVal;
      if (displayLabel) {
        changes.push(displayLabel);
      }
      return true;
    };

    const nextStart =
      typeof upd.start === 'string' && upd.start.trim()
        ? formatTimeOnBlur(upd.start.trim())
        : '';
    if (nextStart) {
      if (tryApplyField('start', nextStart)) {
        timesModified = true;
      }
    }

    const nextFinish =
      typeof upd.finish === 'string' && upd.finish.trim()
        ? formatTimeOnBlur(upd.finish.trim())
        : '';
    if (nextFinish) {
      if (tryApplyField('finish', nextFinish)) {
        timesModified = true;
      }
    }

    if (timesModified) {
      const calcHours = calculatePaperDayHours(row.start, row.finish);
      if (calcHours) {
        row.hours = calcHours;
      }
      touchedHoursOrLodge = true;
      changes.push(
        `${dayLabel} Time: ${row.start || '—'}–${row.finish || '—'}${row.hours ? ` (${row.hours})` : ''}`
      );
    } else if (typeof upd.hours === 'string' && upd.hours.trim()) {
      const formatted = formatHoursDisplay(upd.hours.trim());
      if (formatted && tryApplyField('hours', formatted, `${dayLabel} Hours: ${formatted}`)) {
        touchedHoursOrLodge = true;
      }
    }

    if (typeof upd.lodge === 'string' && upd.lodge.trim()) {
      const formatted = formatLodgeOnBlur(upd.lodge.trim()) || upd.lodge.trim().slice(0, 16);
      if (formatted && tryApplyField('lodge', formatted, `${dayLabel} Lodge: ${formatted}`)) {
        touchedHoursOrLodge = true;
      }
    }

    if (typeof upd.location === 'string' && upd.location.trim()) {
      const val = upd.location.trim().slice(0, 180);
      tryApplyField('location', val, `${dayLabel} Site: ${val}`);
    }

    let amWasDeferredToConflict = false;
    if (typeof upd.amWork === 'string' && upd.amWork.trim()) {
      const val = upd.amWork.trim().slice(0, 350);
      const existingAm = row.amWork.trim();
      if (existingAm && existingAm.toLowerCase() !== val.toLowerCase() && !allowOverwrite) {
        amWasDeferredToConflict = true;
      }
      tryApplyField('amWork', val, `${dayLabel} AM: ${val}`);
    }

    if (typeof upd.pmWork === 'string' && upd.pmWork.trim()) {
      const val = upd.pmWork.trim().slice(0, 350);
      const isContinuedMorning = /continued with the morning/i.test(val);
      if (!isContinuedMorning || (!amWasDeferredToConflict && row.amWork.trim())) {
        tryApplyField('pmWork', val, `${dayLabel} PM: ${val}`);
      }
    }

    next.days[idx] = row;
  }

  if (touchedHoursOrLodge) {
    next.totalHours = '';
    next.totalLodge = '';
  }

  return { nextSheet: next, changes, changed: changes.length > 0, conflicts };
}

function applyConflictPatchesToSheet(
  current: PaperSheetData,
  conflicts: ConflictFieldPatch[]
): { nextSheet: PaperSheetData; changes: string[]; changed: boolean } {
  const next = clonePaperSheet(current);
  const changes: string[] = [];
  let touchedHoursOrLodge = false;
  const touchedTimeDays = new Set<number>();

  for (const c of conflicts) {
    const row = next.days[c.dayIndex];
    if (!row) continue;
    row[c.field] = c.newValue;
    if (c.field === 'start' || c.field === 'finish') {
      touchedTimeDays.add(c.dayIndex);
      touchedHoursOrLodge = true;
    } else if (c.field === 'hours' || c.field === 'lodge') {
      touchedHoursOrLodge = true;
    }
    changes.push(`${c.dayLabel} ${c.fieldLabel}: ${c.newValue}`);
  }

  for (const idx of touchedTimeDays) {
    const row = next.days[idx];
    if (!row) continue;
    const calcHours = calculatePaperDayHours(row.start, row.finish);
    if (calcHours) row.hours = calcHours;
  }

  if (touchedHoursOrLodge) {
    next.totalHours = '';
    next.totalLodge = '';
  }

  return { nextSheet: next, changes, changed: changes.length > 0 };
}

const EXAMPLE_PROMPTS = [
  'Antradienį Spar dariau duris, ketvirtadienį Icelande lubas',
  'Nukopijuok pirmadienio darbus iki penktadienio',
  'Patikrink prieš siunčiant – ar viskas užpildyta?',
];

interface QuickBannerState {
  reply: string;
  changes: string[];
  canUndo: boolean;
}

export const PaperDenzelAssistant: React.FC<PaperDenzelAssistantProps> = ({
  orbVisible,
  modalOpen,
  sheet,
  undoCount,
  sheetStatus,
  onOpenModal,
  onCloseModal,
  onUpdateSheet,
  onUndo,
  onOpenCheck,
  onSharePdf,
  onPreviewPdf,
}) => {
  // Floating Orb Position & Drag / Hold-to-Talk state
  const [pos, setPos] = useState<OrbPosition>(() => loadInitialOrbPosition());
  const [dragging, setDragging] = useState(false);
  const [orbHoldRecording, setOrbHoldRecording] = useState(false);

  // Shared Denzel Chat + Memory State
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [memory, setMemory] = useState<string[]>(() => loadDenzelMemory());
  const [memoryDrawerOpen, setMemoryDrawerOpen] = useState(false);
  const [inputText, setInputText] = useState('');
  const [busy, setBusy] = useState(false);
  const [errorText, setErrorText] = useState<string | null>(null);
  const [quickBanner, setQuickBanner] = useState<QuickBannerState | null>(null);

  // Voice recording state (shared cleanly between hold-to-talk orb and modal mic button)
  const [recording, setRecording] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const recordTimerRef = useRef<number | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);

  const sheetRef = useRef(sheet);
  sheetRef.current = sheet;
  const sheetStatusRef = useRef(sheetStatus);
  sheetStatusRef.current = sheetStatus;
  const memoryRef = useRef(memory);
  memoryRef.current = memory;
  const messagesRef = useRef(messages);
  messagesRef.current = messages;
  const modalOpenRef = useRef(modalOpen);
  modalOpenRef.current = modalOpen;

  const posRef = useRef(pos);
  posRef.current = pos;

  const dragRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    originX: number;
    originY: number;
    moved: boolean;
    holdActive: boolean;
    holdTimer: number | null;
  } | null>(null);

  const quickBannerTimerRef = useRef<number | null>(null);

  const clearQuickBanner = () => {
    if (quickBannerTimerRef.current !== null) {
      window.clearTimeout(quickBannerTimerRef.current);
      quickBannerTimerRef.current = null;
    }
    setQuickBanner(null);
  };

  const showQuickBanner = (banner: QuickBannerState) => {
    clearQuickBanner();
    setQuickBanner(banner);
    quickBannerTimerRef.current = window.setTimeout(() => {
      setQuickBanner(null);
      quickBannerTimerRef.current = null;
    }, 6500);
  };

  const stopMediaTracks = () => {
    if (recordTimerRef.current !== null) {
      window.clearInterval(recordTimerRef.current);
      recordTimerRef.current = null;
    }
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((track) => track.stop());
      mediaStreamRef.current = null;
    }
    mediaRecorderRef.current = null;
  };

  useEffect(() => {
    const onResize = () => {
      setPos((prev) => clampOrbPosition(prev));
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  useEffect(() => {
    if (!orbVisible && orbHoldRecording) {
      cancelRecordingSession();
    }
  }, [orbVisible, orbHoldRecording]);

  useEffect(() => {
    return () => {
      stopMediaTracks();
      if (quickBannerTimerRef.current !== null) {
        window.clearTimeout(quickBannerTimerRef.current);
      }
      if (dragRef.current?.holdTimer !== null && dragRef.current?.holdTimer !== undefined) {
        window.clearTimeout(dragRef.current.holdTimer);
      }
    };
  }, []);

  useEffect(() => {
    if (!modalOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCloseModal();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [modalOpen, onCloseModal]);

  useEffect(() => {
    if (!modalOpen) return;
    const el = scrollRef.current;
    if (el) {
      el.scrollTop = el.scrollHeight;
    }
  }, [modalOpen, messages, busy, errorText, memoryDrawerOpen]);

  const sendToDenzel = async (
    payload: {
      text?: string;
      audioBase64?: string;
      audioMimeType?: string;
    },
    source: 'modal' | 'orb-hold' = 'modal'
  ) => {
    if (busy) return;
    setErrorText(null);
    clearQuickBanner();
    setBusy(true);

    const isVoice = Boolean(payload.audioBase64);
    const optimisticUserId = !isVoice && payload.text ? `u-${Date.now()}` : '';
    if (optimisticUserId && payload.text) {
      setMessages((prev) => [
        ...prev,
        { id: optimisticUserId, role: 'user', text: payload.text!, isVoice: false },
      ]);
      setInputText('');
    }

    try {
      const workCategories = loadPaperWorkCategories();
      const workPresets = workCategories.flatMap((c) => c.items).slice(0, 100);
      const sitePresets = loadPaperSitePresets().slice(0, 60);
      const history = messagesRef.current.slice(-6).map((m) => ({ role: m.role, text: m.text }));

      const res = await fetch('/api/assistant/parse', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          text: payload.text,
          audioBase64: payload.audioBase64,
          audioMimeType: payload.audioMimeType,
          sheet: sheetRef.current,
          sheetStatus: sheetStatusRef.current,
          sitePresets,
          workPresets,
          memory: memoryRef.current,
          history,
        }),
      });

      const data = (await res.json().catch(() => ({}))) as AssistantApiResponse;
      if (!res.ok) {
        if (res.status === 405) {
          throw new Error(
            'Klaida 405: šioje nuorodoje dar neįjungtas /api/assistant/parse serverinis maršrutas. Jei naudojate Cloudflare Pages (sheet.ilgo.fun), įkelkite atnaujintą kodą su /functions aplanku ir nustatykite GEMINI_API_KEY.'
          );
        }
        throw new Error(data.error || `Request failed (${res.status})`);
      }

      // Persist memory updates if Denzel learned or forgot something
      const memDiff = mergeDenzelMemory(memoryRef.current, data.memorySave, data.memoryForget);
      if (memDiff.added.length > 0 || memDiff.removed.length > 0) {
        setMemory(memDiff.next);
        saveDenzelMemory(memDiff.next);
      }

      const { nextSheet, changes, changed, conflicts } = planAssistantUpdates(sheetRef.current, data);
      if (changed) {
        onUpdateSheet(nextSheet);
      }

      const action: AssistantActionType =
        data.action === 'check' || data.action === 'share' || data.action === 'preview'
          ? data.action
          : 'none';

      const replyText = data.reply || (changed ? 'Atlikta.' : 'Done.');

      setMessages((prev) => {
        const nextList: ChatMessage[] = prev.map((m) => ({ ...m, canUndo: false }));
        if (isVoice && data.transcript) {
          nextList.push({
            id: `u-${Date.now()}`,
            role: 'user',
            text: data.transcript,
            isVoice: true,
          });
        }
        nextList.push({
          id: `a-${Date.now() + 1}`,
          role: 'assistant',
          text: replyText,
          appliedChanges: changes.length > 0 ? changes : undefined,
          savedMemories: memDiff.added.length > 0 ? memDiff.added : undefined,
          removedMemories: memDiff.removed.length > 0 ? memDiff.removed : undefined,
          action,
          conflicts: conflicts.length > 0 ? conflicts : undefined,
          conflictStatus: conflicts.length > 0 ? 'pending' : undefined,
          canUndo: changed,
        });
        return nextList;
      });

      if (source === 'orb-hold' && !modalOpenRef.current) {
        if (conflicts.length > 0 || action !== 'none' || !changed) {
          // Open Denzel modal for conflict approval, Check/Share buttons, or Q&A reply
          onOpenModal();
        } else {
          showQuickBanner({
            reply: replyText,
            changes,
            canUndo: changed,
          });
        }
      }
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Something went wrong talking to Denzel.';
      setErrorText(msg);
      if (source === 'orb-hold' && !modalOpenRef.current) {
        onOpenModal();
      }
    } finally {
      setBusy(false);
    }
  };

  const startRecordingSession = async (fromOrbHold: boolean): Promise<boolean> => {
    if (busy || recording) return false;
    setErrorText(null);
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      setErrorText('Microphone is not supported in this browser. You can type below.');
      if (fromOrbHold && !modalOpenRef.current) onOpenModal();
      return false;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      // If user already lifted finger while permission prompt was resolving on orb hold, abort cleanly
      if (fromOrbHold && dragRef.current && !dragRef.current.holdActive) {
        stream.getTracks().forEach((t) => t.stop());
        return false;
      }

      const mimeType = pickSupportedAudioMimeType();
      const recorder = mimeType
        ? new MediaRecorder(stream, { mimeType })
        : new MediaRecorder(stream);

      audioChunksRef.current = [];
      mediaStreamRef.current = stream;
      mediaRecorderRef.current = recorder;

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          audioChunksRef.current.push(ev.data);
        }
      };

      recorder.start(250);
      setRecording(true);
      if (fromOrbHold) setOrbHoldRecording(true);
      setRecordSeconds(0);
      recordTimerRef.current = window.setInterval(() => {
        setRecordSeconds((s) => {
          if (s >= 59) {
            void stopAndSendRecordingSession(fromOrbHold ? 'orb-hold' : 'modal');
            return 60;
          }
          return s + 1;
        });
      }, 1000);
      return true;
    } catch {
      stopMediaTracks();
      setOrbHoldRecording(false);
      setRecording(false);
      setErrorText(
        fromOrbHold
          ? 'Paspauskite mikrofono mygtuką apačioje ir leiskite naudoti mikrofoną.'
          : 'Microphone permission denied. Allow mic access or type your message.'
      );
      if (fromOrbHold && !modalOpenRef.current) onOpenModal();
      return false;
    }
  };

  const cancelRecordingSession = () => {
    const rec = mediaRecorderRef.current;
    if (rec && rec.state !== 'inactive') {
      rec.onstop = null;
      try {
        rec.stop();
      } catch {
        // ignore
      }
    }
    stopMediaTracks();
    audioChunksRef.current = [];
    setRecording(false);
    setOrbHoldRecording(false);
    setRecordSeconds(0);
  };

  const stopAndSendRecordingSession = async (source: 'modal' | 'orb-hold') => {
    const rec = mediaRecorderRef.current;
    if (!rec) {
      cancelRecordingSession();
      return;
    }

    const finalMime = rec.mimeType || 'audio/webm';
    setRecording(false);
    setOrbHoldRecording(false);

    const blob = await new Promise<Blob>((resolve) => {
      if (rec.state === 'inactive') {
        resolve(new Blob(audioChunksRef.current, { type: finalMime }));
        return;
      }
      rec.onstop = () => {
        resolve(new Blob(audioChunksRef.current, { type: finalMime }));
      };
      try {
        rec.stop();
      } catch {
        resolve(new Blob(audioChunksRef.current, { type: finalMime }));
      }
    });

    stopMediaTracks();
    audioChunksRef.current = [];
    setRecordSeconds(0);

    if (blob.size < 256) {
      setErrorText('Įrašas per trumpas – laikykite ir kalbėkite bent 1 sekundę.');
      if (source === 'orb-hold' && !modalOpenRef.current) {
        onOpenModal();
      }
      return;
    }

    try {
      const base64 = await blobToBase64(blob);
      await sendToDenzel(
        {
          audioBase64: base64,
          audioMimeType: finalMime,
        },
        source
      );
    } catch (err) {
      setErrorText(err instanceof Error ? err.message : 'Failed to process voice recording.');
      if (source === 'orb-hold' && !modalOpenRef.current) {
        onOpenModal();
      }
    }
  };

  const handleResolveConflict = (msgId: string, overwrite: boolean) => {
    const targetMsg = messages.find((m) => m.id === msgId);
    if (!targetMsg || !targetMsg.conflicts || targetMsg.conflictStatus !== 'pending') return;

    if (overwrite) {
      const { nextSheet, changes, changed } = applyConflictPatchesToSheet(
        sheetRef.current,
        targetMsg.conflicts
      );
      if (changed) {
        onUpdateSheet(nextSheet);
      }
      setMessages((prev) =>
        prev.map((m) =>
          m.id === msgId
            ? {
                ...m,
                conflictStatus: 'overwritten',
                appliedChanges: [...(m.appliedChanges ?? []), ...changes],
                canUndo: m.canUndo || changed,
              }
            : { ...m, canUndo: false }
        )
      );
    } else {
      setMessages((prev) =>
        prev.map((m) => (m.id === msgId ? { ...m, conflictStatus: 'kept' } : m))
      );
    }
  };

  const formatTimer = (secs: number) =>
    `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}`;

  return (
    <>
      {/* Draggable Hold-to-Talk Floating Denzel Orb */}
      {orbVisible && (
        <>
          {(orbHoldRecording || (busy && !modalOpen)) && (
            <div
              className="fixed left-1/2 -translate-x-1/2 bottom-[calc(70px+env(safe-area-inset-bottom,0px))] z-40 px-3.5 py-2 rounded-2xl shadow-2xl border flex items-center gap-2 text-xs font-bold whitespace-nowrap bg-[#162d4b] dark:bg-slate-900 text-white border-white/20 dark:border-slate-700"
            >
              {orbHoldRecording ? (
                <>
                  <span className="w-2.5 h-2.5 rounded-full bg-rose-500 animate-pulse shrink-0" />
                  <span>Denzel klausosi · {formatTimer(recordSeconds)} · Atleiskite siųsti</span>
                </>
              ) : (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-amber-400 shrink-0" />
                  <span>Denzel pildo…</span>
                </>
              )}
            </div>
          )}

          {quickBanner && !orbHoldRecording && !busy && !modalOpen && (
            <div className="fixed inset-x-3 sm:left-auto sm:right-4 sm:max-w-sm bottom-[calc(72px+env(safe-area-inset-bottom,0px))] z-40 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-2xl p-3 space-y-2">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-[11px] font-extrabold uppercase tracking-wide text-[#162d4b] dark:text-amber-400">
                    Denzel
                  </div>
                  <p className="text-xs font-semibold text-slate-800 dark:text-slate-100 leading-snug">
                    {quickBanner.reply}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={clearQuickBanner}
                  aria-label="Close summary"
                  className="min-h-[28px] min-w-[28px] rounded-lg flex items-center justify-center text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer shrink-0"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
              {quickBanner.changes.length > 0 && (
                <div className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-300 space-y-0.5">
                  {quickBanner.changes.slice(0, 4).map((c, idx) => (
                    <div key={`qb-${idx}`} className="flex items-start gap-1">
                      <Check className="w-3 h-3 mt-0.5 shrink-0" />
                      <span className="truncate">{c}</span>
                    </div>
                  ))}
                </div>
              )}
              <div className="flex items-center gap-1.5">
                {quickBanner.canUndo && undoCount > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      onUndo();
                      clearQuickBanner();
                    }}
                    className="min-h-[32px] px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-[11px] font-bold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1 cursor-pointer"
                  >
                    <RotateCcw className="w-3 h-3" />
                    <span>Undo</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    clearQuickBanner();
                    onOpenModal();
                  }}
                  className="min-h-[32px] px-2.5 rounded-lg bg-[#162d4b] dark:bg-amber-500 text-white dark:text-slate-950 text-[11px] font-bold cursor-pointer"
                >
                  Atidaryti Denzel
                </button>
              </div>
            </div>
          )}

          <button
            type="button"
            aria-label="Denzel AI Voice Assistant"
            title="Tap: Open Denzel · Hold: Speak immediately · Drag: Move"
            onPointerDown={(e) => {
              if (e.pointerType === 'mouse' && e.button !== 0) return;
              if (busy) return;
              if (dragRef.current?.holdTimer !== null && dragRef.current?.holdTimer !== undefined) {
                window.clearTimeout(dragRef.current.holdTimer);
              }
              const timer = window.setTimeout(() => {
                const cur = dragRef.current;
                if (!cur || cur.moved) return;
                cur.holdActive = true;
                setDragging(false);
                if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
                  navigator.vibrate(22);
                }
                void startRecordingSession(true);
              }, HOLD_TO_TALK_MS);

              dragRef.current = {
                pointerId: e.pointerId,
                startX: e.clientX,
                startY: e.clientY,
                originX: posRef.current.x,
                originY: posRef.current.y,
                moved: false,
                holdActive: false,
                holdTimer: timer,
              };
              setDragging(true);
              try {
                e.currentTarget.setPointerCapture(e.pointerId);
              } catch {
                // ignore if unsupported
              }
            }}
            onPointerMove={(e) => {
              const d = dragRef.current;
              if (!d || d.pointerId !== e.pointerId) return;
              if (d.holdActive) return;
              const dx = e.clientX - d.startX;
              const dy = e.clientY - d.startY;
              if (!d.moved && Math.hypot(dx, dy) > 8) {
                d.moved = true;
                if (d.holdTimer !== null) {
                  window.clearTimeout(d.holdTimer);
                  d.holdTimer = null;
                }
              }
              if (d.moved) {
                setPos(clampOrbPosition({ x: d.originX + dx, y: d.originY + dy }));
              }
            }}
            onPointerUp={(e) => {
              const d = dragRef.current;
              dragRef.current = null;
              setDragging(false);
              if (d?.holdTimer !== null && d?.holdTimer !== undefined) {
                window.clearTimeout(d.holdTimer);
              }
              try {
                if (e.currentTarget.hasPointerCapture(e.pointerId)) {
                  e.currentTarget.releasePointerCapture(e.pointerId);
                }
              } catch {
                // ignore
              }
              if (!d) return;
              if (d.holdActive) {
                d.holdActive = false;
                void stopAndSendRecordingSession('orb-hold');
                return;
              }
              if (d.moved) {
                try {
                  localStorage.setItem(ORB_POS_STORAGE_KEY, JSON.stringify(posRef.current));
                } catch {
                  // ignore storage errors
                }
              } else {
                onOpenModal();
              }
            }}
            onPointerCancel={() => {
              const d = dragRef.current;
              if (d?.holdTimer !== null && d?.holdTimer !== undefined) {
                window.clearTimeout(d.holdTimer);
              }
              const wasHold = Boolean(d?.holdActive);
              dragRef.current = null;
              setDragging(false);
              if (wasHold) {
                cancelRecordingSession();
              }
            }}
            onContextMenu={(e) => {
              e.preventDefault();
            }}
            style={{
              transform: `translate3d(${pos.x}px, ${pos.y}px, 0)`,
              width: `${ORB_SIZE}px`,
              height: `${ORB_SIZE}px`,
            }}
            className={`fixed top-0 left-0 z-40 rounded-full border-2 shadow-xl flex flex-col items-center justify-center touch-none select-none cursor-grab active:cursor-grabbing ${
              orbHoldRecording
                ? 'bg-rose-600 text-white border-rose-200 ring-4 ring-rose-500/45 scale-110'
                : 'bg-[#162d4b] hover:bg-[#1e3d66] dark:bg-amber-500 dark:hover:bg-amber-400 text-white dark:text-slate-950 border-white/90 dark:border-slate-900'
            } ${dragging && !orbHoldRecording ? 'scale-105 shadow-2xl' : 'transition-transform duration-150'}`}
          >
            {busy && !modalOpen ? (
              <Loader2 className="w-[18px] h-[18px] animate-spin pointer-events-none" />
            ) : (
              <Mic className="w-[18px] h-[18px] pointer-events-none" />
            )}
            <span className="text-[9px] font-extrabold leading-none tracking-tight mt-0.5 pointer-events-none">
              {orbHoldRecording ? formatTimer(recordSeconds) : 'Denzel'}
            </span>
          </button>
        </>
      )}

      {/* Denzel Chat & Voice Modal */}
      {modalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Denzel AI Assistant"
          className="fixed inset-x-0 top-0 bottom-[calc(58px+env(safe-area-inset-bottom,0px))] z-50 flex items-end sm:items-center justify-center p-2 sm:p-4 bg-slate-950/40 backdrop-blur-[1px]"
          onClick={(e) => {
            if (e.target === e.currentTarget) {
              cancelRecordingSession();
              onCloseModal();
            }
          }}
        >
          <div className="w-full sm:max-w-md h-[min(580px,calc(100dvh-5.5rem-env(safe-area-inset-bottom,0px)))] rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl flex flex-col overflow-hidden">
            {/* Header */}
            <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2 shrink-0">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-9 h-9 rounded-xl bg-[#162d4b] dark:bg-amber-500 text-white dark:text-slate-950 flex items-center justify-center shrink-0">
                  <Mic className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <h2 className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-slate-50 truncate">
                    Denzel
                  </h2>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                    AI asistentas · LT / EN · Laikyk rutuliuką balsui
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => setMemoryDrawerOpen((v) => !v)}
                  aria-label="Denzel memory"
                  title={`Denzel atmintis (${memory.length})`}
                  className={`min-h-[38px] px-2 rounded-lg flex items-center gap-1 text-[11px] font-bold cursor-pointer ${
                    memoryDrawerOpen
                      ? 'bg-[#162d4b] text-white dark:bg-amber-500 dark:text-slate-950'
                      : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  <BookmarkCheck className="w-4 h-4" />
                  {memory.length > 0 && <span>{memory.length}</span>}
                </button>
                {messages.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setMessages([]);
                      setErrorText(null);
                    }}
                    aria-label="Clear chat"
                    title="Clear chat"
                    className="min-h-[38px] min-w-[38px] rounded-lg flex items-center justify-center text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    cancelRecordingSession();
                    onCloseModal();
                  }}
                  aria-label="Close Denzel"
                  className="min-h-[40px] min-w-[40px] rounded-xl flex items-center justify-center text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            {/* Optional Memory Drawer */}
            {memoryDrawerOpen && (
              <div className="px-3.5 py-2.5 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/60 space-y-2 shrink-0 max-h-40 overflow-y-auto">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-extrabold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                    Ką Denzel atsimena
                  </span>
                  {memory.length > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        setMemory([]);
                        saveDenzelMemory([]);
                      }}
                      className="text-[11px] font-bold text-rose-600 dark:text-rose-400 hover:underline cursor-pointer"
                    >
                      Išvalyti viską
                    </button>
                  )}
                </div>
                {memory.length === 0 ? (
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Dar nieko neįsiminta. Pvz., pasakykite: „Atsimink, kad mano vardas Jonas“ arba
                    „Atsimink, kad dirbu Spar Doncaster“.
                  </p>
                ) : (
                  <div className="space-y-1">
                    {memory.map((item, idx) => (
                      <div
                        key={`mem-${idx}`}
                        className="flex items-center justify-between gap-2 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 px-2.5 py-1.5 text-[11px] font-medium text-slate-700 dark:text-slate-200"
                      >
                        <span className="truncate">{item}</span>
                        <button
                          type="button"
                          onClick={() => {
                            const next = memory.filter((_, i) => i !== idx);
                            setMemory(next);
                            saveDenzelMemory(next);
                          }}
                          aria-label="Remove memory item"
                          className="text-slate-400 hover:text-rose-600 cursor-pointer shrink-0"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* Messages */}
            <div ref={scrollRef} className="flex-1 overflow-y-auto p-3.5 space-y-3">
              {messages.length === 0 ? (
                <div className="space-y-3 py-1">
                  <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50 p-3 text-xs leading-relaxed text-slate-700 dark:text-slate-200 space-y-1.5">
                    <p>
                      Labas, aš <strong>Denzel</strong>! Pasakykite balsu arba parašykite, ką dirbote
                      – viską išversiu į anglų kalbą ir surašysiu į reikiamus langelius.
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      Patarimas: palaikę nuspaustą <strong>Denzel</strong> rutuliuką ekrane galite
                      įrašyti balsą net neatidarę šio lango.
                    </p>
                  </div>

                  <div className="space-y-1.5">
                    <div className="text-[11px] font-bold uppercase tracking-wide text-slate-400 dark:text-slate-500 px-1">
                      Pavyzdžiai (paspauskite)
                    </div>
                    {EXAMPLE_PROMPTS.map((sample) => (
                      <button
                        key={sample}
                        type="button"
                        disabled={busy || recording}
                        onClick={() => void sendToDenzel({ text: sample }, 'modal')}
                        className="w-full text-left px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-sky-50 dark:hover:bg-slate-700/70 text-xs font-semibold text-slate-800 dark:text-slate-100 transition-colors cursor-pointer"
                      >
                        “{sample}”
                      </button>
                    ))}
                  </div>
                </div>
              ) : (
                messages.map((msg) =>
                  msg.role === 'user' ? (
                    <div key={msg.id} className="flex justify-end">
                      <div className="max-w-[85%] rounded-2xl rounded-br-sm bg-[#162d4b] dark:bg-amber-500 text-white dark:text-slate-950 px-3.5 py-2 text-xs sm:text-[13px] font-medium leading-relaxed shadow-xs">
                        {msg.isVoice && (
                          <div className="text-[10px] font-bold uppercase tracking-wide opacity-75 flex items-center gap-1 mb-0.5">
                            <Mic className="w-3 h-3" />
                            <span>Balsas</span>
                          </div>
                        )}
                        <span>{msg.text}</span>
                      </div>
                    </div>
                  ) : (
                    <div key={msg.id} className="flex justify-start">
                      <div className="max-w-[92%] rounded-2xl rounded-bl-sm border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/70 px-3.5 py-2.5 text-xs sm:text-[13px] text-slate-800 dark:text-slate-100 space-y-2">
                        <p className="leading-relaxed">{msg.text}</p>

                        {msg.appliedChanges && msg.appliedChanges.length > 0 && (
                          <div className="pt-1.5 border-t border-slate-200/80 dark:border-slate-700 space-y-1">
                            {msg.appliedChanges.map((line, i) => (
                              <div
                                key={`${msg.id}-c-${i}`}
                                className="flex items-start gap-1.5 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300"
                              >
                                <Check className="w-3.5 h-3.5 mt-0.5 shrink-0" />
                                <span>{line}</span>
                              </div>
                            ))}
                          </div>
                        )}

                        {msg.savedMemories && msg.savedMemories.length > 0 && (
                          <div className="pt-1.5 border-t border-slate-200/80 dark:border-slate-700 space-y-0.5 text-[11px] font-semibold text-sky-700 dark:text-sky-300">
                            {msg.savedMemories.map((m, i) => (
                              <div key={`${msg.id}-ms-${i}`} className="flex items-start gap-1.5">
                                <BookmarkCheck className="w-3.5 h-3.5 mt-0.5 shrink-0" />
                                <span>Įsiminta: {m}</span>
                              </div>
                            ))}
                          </div>
                        )}

                        {/* Conflict Confirmation Card */}
                        {msg.conflicts && msg.conflicts.length > 0 && (
                          <div className="rounded-xl border border-amber-300 dark:border-amber-700/70 bg-amber-50 dark:bg-amber-950/35 p-2.5 space-y-2">
                            <div className="flex items-start gap-1.5 text-[11px] font-extrabold text-amber-900 dark:text-amber-200">
                              <AlertTriangle className="w-3.5 h-3.5 mt-0.5 shrink-0" />
                              <span>
                                {msg.conflictStatus === 'overwritten'
                                  ? 'Konfliktai perrašyti'
                                  : msg.conflictStatus === 'kept'
                                    ? 'Paliktos senos reikšmės'
                                    : 'Šiuose langeliuose jau yra įrašų. Perrašyti?'}
                              </span>
                            </div>
                            <div className="space-y-1 text-[11px] text-amber-950/90 dark:text-amber-100/90">
                              {msg.conflicts.map((c, idx) => (
                                <div key={`${msg.id}-cf-${idx}`}>
                                  <strong>
                                    {c.dayLabel} {c.fieldLabel}:
                                  </strong>{' '}
                                  <span className="line-through opacity-70">{c.oldValue}</span> →{' '}
                                  <span className="font-bold">{c.newValue}</span>
                                </div>
                              ))}
                            </div>
                            {msg.conflictStatus === 'pending' && (
                              <div className="grid grid-cols-2 gap-1.5 pt-0.5">
                                <button
                                  type="button"
                                  onClick={() => handleResolveConflict(msg.id, false)}
                                  className="min-h-[34px] rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-[11px] font-bold text-slate-700 dark:text-slate-200 cursor-pointer"
                                >
                                  Palikti seną
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleResolveConflict(msg.id, true)}
                                  className="min-h-[34px] rounded-lg bg-amber-600 hover:bg-amber-500 text-white text-[11px] font-extrabold cursor-pointer"
                                >
                                  Perrašyti
                                </button>
                              </div>
                            )}
                          </div>
                        )}

                        {/* Quick Action Buttons triggered by Denzel ("check", "share", "preview") */}
                        {msg.action && msg.action !== 'none' && (
                          <div className="flex flex-wrap items-center gap-1.5 pt-1">
                            {(msg.action === 'share' || sheetStatus.isSorted) && (
                              <button
                                type="button"
                                onClick={() => {
                                  onCloseModal();
                                  onSharePdf();
                                }}
                                className="min-h-[34px] px-3 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
                              >
                                <Share2 className="w-3.5 h-3.5" />
                                <span>Share PDF</span>
                              </button>
                            )}
                            {msg.action === 'preview' && (
                              <button
                                type="button"
                                onClick={() => {
                                  onCloseModal();
                                  onPreviewPdf();
                                }}
                                className="min-h-[34px] px-3 rounded-lg bg-[#162d4b] hover:bg-[#1e3d66] text-white text-[11px] font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
                              >
                                <Eye className="w-3.5 h-3.5" />
                                <span>Peržiūrėti PDF</span>
                              </button>
                            )}
                            {(msg.action === 'check' ||
                              (msg.action === 'share' && !sheetStatus.isSorted)) && (
                              <button
                                type="button"
                                onClick={() => {
                                  onCloseModal();
                                  onOpenCheck();
                                }}
                                className="min-h-[34px] px-3 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 text-[11px] font-extrabold text-slate-800 dark:text-slate-100 inline-flex items-center gap-1.5 cursor-pointer"
                              >
                                <CheckCircle2 className="w-3.5 h-3.5" />
                                <span>
                                  {sheetStatus.isSorted
                                    ? 'Patikra (SORTED)'
                                    : `Patikra (trūksta ${sheetStatus.missingCount})`}
                                </span>
                              </button>
                            )}
                          </div>
                        )}

                        {msg.canUndo && undoCount > 0 && (
                          <button
                            type="button"
                            onClick={() => {
                              onUndo();
                              setMessages((prev) =>
                                prev.map((m) => (m.id === msg.id ? { ...m, canUndo: false } : m))
                              );
                            }}
                            className="min-h-[30px] px-2.5 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 text-[11px] font-bold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1 cursor-pointer"
                          >
                            <RotateCcw className="w-3 h-3" />
                            <span>Undo this update</span>
                          </button>
                        )}
                      </div>
                    </div>
                  )
                )
              )}

              {busy && (
                <div className="flex justify-start">
                  <div className="rounded-2xl rounded-bl-sm border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/70 px-3.5 py-2.5 text-xs font-semibold text-slate-600 dark:text-slate-300 flex items-center gap-2">
                    <Loader2 className="w-4 h-4 animate-spin text-[#162d4b] dark:text-amber-400" />
                    <span>Denzel pildo jūsų taimšytą…</span>
                  </div>
                </div>
              )}

              {errorText && (
                <div className="rounded-xl border border-rose-200 dark:border-rose-800/70 bg-rose-50 dark:bg-rose-950/35 px-3 py-2 text-xs font-medium text-rose-700 dark:text-rose-200">
                  {errorText}
                </div>
              )}
            </div>

            {/* Input / Voice Bar */}
            <div className="p-2.5 border-t border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-900 shrink-0">
              {recording ? (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={cancelRecordingSession}
                    aria-label="Cancel recording"
                    className="min-h-[44px] min-w-[44px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 flex items-center justify-center cursor-pointer shrink-0"
                  >
                    <X className="w-4 h-4" />
                  </button>
                  <div className="flex-1 min-w-0 min-h-[44px] px-3 rounded-xl border border-rose-300 dark:border-rose-700 bg-rose-50 dark:bg-rose-950/40 flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-rose-700 dark:text-rose-300 truncate">
                      Denzel klausosi…
                    </span>
                    <span className="text-xs font-extrabold tabular-nums text-rose-800 dark:text-rose-200 shrink-0">
                      {formatTimer(recordSeconds)}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => void stopAndSendRecordingSession('modal')}
                    className="min-h-[44px] px-3.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-extrabold flex items-center gap-1.5 cursor-pointer shrink-0"
                  >
                    <Square className="w-3.5 h-3.5 fill-current" />
                    <span>Siųsti</span>
                  </button>
                </div>
              ) : (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (!inputText.trim() || busy) return;
                    void sendToDenzel({ text: inputText.trim() }, 'modal');
                  }}
                  className="flex items-center gap-1.5"
                >
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void startRecordingSession(false)}
                    aria-label="Record voice message"
                    title="Tap to speak"
                    className="min-h-[44px] min-w-[44px] rounded-xl bg-[#162d4b] hover:bg-[#1e3d66] dark:bg-amber-500 dark:hover:bg-amber-400 disabled:opacity-40 text-white dark:text-slate-950 flex items-center justify-center cursor-pointer shrink-0"
                  >
                    <Mic className="w-5 h-5" />
                  </button>
                  <input
                    type="text"
                    value={inputText}
                    onChange={(e) => setInputText(e.target.value)}
                    disabled={busy}
                    maxLength={1000}
                    placeholder="Pasakykite arba parašykite Denzel…"
                    aria-label="Message Denzel"
                    className="flex-1 min-w-0 min-h-[44px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs sm:text-sm font-medium text-slate-900 dark:text-slate-100"
                  />
                  <button
                    type="submit"
                    disabled={busy || !inputText.trim()}
                    aria-label="Send message"
                    className="min-h-[44px] min-w-[44px] rounded-xl bg-[#162d4b] hover:bg-[#1e3d66] dark:bg-amber-500 dark:hover:bg-amber-400 disabled:opacity-40 text-white dark:text-slate-950 flex items-center justify-center cursor-pointer shrink-0"
                  >
                    <Send className="w-4 h-4" />
                  </button>
                </form>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
};
