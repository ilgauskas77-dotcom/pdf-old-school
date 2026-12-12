import React, { useEffect, useRef, useState } from 'react';
import {
  Check,
  Loader2,
  Mic,
  RotateCcw,
  Send,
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
import type { PaperSheetData } from './types';

const ORB_POS_STORAGE_KEY = 'spv-paper-app-assistant-orb-v1';
const ORB_SIZE = 52;
const TOP_SAFE = 58;
const BOTTOM_SAFE = 70;
const EDGE_MARGIN = 10;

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

interface PaperAssistantOrbProps {
  visible: boolean;
  onOpen: () => void;
}

export const PaperAssistantOrb: React.FC<PaperAssistantOrbProps> = ({ visible, onOpen }) => {
  const [pos, setPos] = useState<OrbPosition>(() => loadInitialOrbPosition());
  const [dragging, setDragging] = useState(false);
  const dragRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    originX: number;
    originY: number;
    moved: boolean;
  } | null>(null);
  const posRef = useRef(pos);
  posRef.current = pos;

  useEffect(() => {
    const onResize = () => {
      setPos((prev) => clampOrbPosition(prev));
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  if (!visible) return null;

  return (
    <button
      type="button"
      aria-label="Open AI Voice Assistant"
      title="Tap to open AI Assistant · Drag to move"
      onPointerDown={(e) => {
        if (e.pointerType === 'mouse' && e.button !== 0) return;
        dragRef.current = {
          pointerId: e.pointerId,
          startX: e.clientX,
          startY: e.clientY,
          originX: posRef.current.x,
          originY: posRef.current.y,
          moved: false,
        };
        setDragging(true);
        try {
          e.currentTarget.setPointerCapture(e.pointerId);
        } catch {
          // ignore if pointer capture is unsupported
        }
      }}
      onPointerMove={(e) => {
        const d = dragRef.current;
        if (!d || d.pointerId !== e.pointerId) return;
        const dx = e.clientX - d.startX;
        const dy = e.clientY - d.startY;
        if (!d.moved && Math.hypot(dx, dy) > 8) {
          d.moved = true;
        }
        if (d.moved) {
          setPos(clampOrbPosition({ x: d.originX + dx, y: d.originY + dy }));
        }
      }}
      onPointerUp={(e) => {
        const d = dragRef.current;
        dragRef.current = null;
        setDragging(false);
        try {
          if (e.currentTarget.hasPointerCapture(e.pointerId)) {
            e.currentTarget.releasePointerCapture(e.pointerId);
          }
        } catch {
          // ignore
        }
        if (!d) return;
        if (d.moved) {
          try {
            localStorage.setItem(ORB_POS_STORAGE_KEY, JSON.stringify(posRef.current));
          } catch {
            // ignore storage errors
          }
        } else {
          onOpen();
        }
      }}
      onPointerCancel={() => {
        dragRef.current = null;
        setDragging(false);
      }}
      onContextMenu={(e) => {
        e.preventDefault();
      }}
      style={{
        transform: `translate3d(${pos.x}px, ${pos.y}px, 0)`,
        width: `${ORB_SIZE}px`,
        height: `${ORB_SIZE}px`,
      }}
      className={`fixed top-0 left-0 z-40 rounded-full bg-[#162d4b] hover:bg-[#1e3d66] dark:bg-amber-500 dark:hover:bg-amber-400 text-white dark:text-slate-950 border-2 border-white/90 dark:border-slate-900 shadow-xl flex flex-col items-center justify-center touch-none select-none cursor-grab active:cursor-grabbing ${
        dragging ? 'scale-105 shadow-2xl' : 'transition-transform duration-150'
      }`}
    >
      <Mic className="w-[18px] h-[18px] pointer-events-none" />
      <span className="text-[9px] font-extrabold leading-none tracking-tight mt-0.5 pointer-events-none">
        AI
      </span>
    </button>
  );
};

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
}

interface AssistantApiResponse {
  transcript?: string;
  reply?: string;
  headerUpdates?: {
    employee?: string;
    foreman?: string;
    weekOffset?: number;
  };
  dayUpdates?: AssistantDayUpdate[];
  error?: string;
}

interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  isVoice?: boolean;
  appliedChanges?: string[];
  canUndo?: boolean;
}

interface PaperAssistantModalProps {
  open: boolean;
  sheet: PaperSheetData;
  undoCount: number;
  onClose: () => void;
  onUpdateSheet: (next: PaperSheetData) => void;
  onUndo: () => void;
}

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

function applyAssistantPlanToSheet(
  current: PaperSheetData,
  data: AssistantApiResponse
): { nextSheet: PaperSheetData; changes: string[]; changed: boolean } {
  const next = clonePaperSheet(current);
  const changes: string[] = [];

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
    let timesModified = false;

    if (typeof upd.start === 'string' && upd.start.trim()) {
      const formatted = formatTimeOnBlur(upd.start.trim());
      if (formatted && formatted !== row.start) {
        row.start = formatted;
        timesModified = true;
      }
    }
    if (typeof upd.finish === 'string' && upd.finish.trim()) {
      const formatted = formatTimeOnBlur(upd.finish.trim());
      if (formatted && formatted !== row.finish) {
        row.finish = formatted;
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
      if (formatted && formatted !== row.hours) {
        row.hours = formatted;
        touchedHoursOrLodge = true;
        changes.push(`${dayLabel} Hours: ${formatted}`);
      }
    }

    if (typeof upd.lodge === 'string' && upd.lodge.trim()) {
      const formatted = formatLodgeOnBlur(upd.lodge.trim()) || upd.lodge.trim().slice(0, 16);
      if (formatted && formatted !== row.lodge) {
        row.lodge = formatted;
        touchedHoursOrLodge = true;
        changes.push(`${dayLabel} Lodge: ${formatted}`);
      }
    }

    if (typeof upd.location === 'string' && upd.location.trim()) {
      const val = upd.location.trim().slice(0, 180);
      if (val !== row.location) {
        row.location = val;
        changes.push(`${dayLabel} Site: ${val}`);
      }
    }

    if (typeof upd.amWork === 'string' && upd.amWork.trim()) {
      const val = upd.amWork.trim().slice(0, 350);
      if (val !== row.amWork) {
        row.amWork = val;
        changes.push(`${dayLabel} AM: ${val}`);
      }
    }

    if (typeof upd.pmWork === 'string' && upd.pmWork.trim()) {
      const val = upd.pmWork.trim().slice(0, 350);
      const isContinuedMorning = /continued with the morning/i.test(val);
      if ((!isContinuedMorning || row.amWork.trim()) && val !== row.pmWork) {
        row.pmWork = val;
        changes.push(`${dayLabel} PM: ${val}`);
      }
    }

    next.days[idx] = row;
  }

  if (touchedHoursOrLodge) {
    next.totalHours = '';
    next.totalLodge = '';
  }

  return { nextSheet: next, changes, changed: changes.length > 0 };
}

const EXAMPLE_PROMPTS = [
  'Antradienį Spar dariau duris, ketvirtadienį Icelande lubas',
  'Pirmadienį–penktadienį nuo 7 iki 19, lodge 50',
  'Kiek dabar valandų ir ko dar trūksta?',
];

export const PaperAssistantModal: React.FC<PaperAssistantModalProps> = ({
  open,
  sheet,
  undoCount,
  onClose,
  onUpdateSheet,
  onUndo,
}) => {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [inputText, setInputText] = useState('');
  const [busy, setBusy] = useState(false);
  const [errorText, setErrorText] = useState<string | null>(null);
  const [recording, setRecording] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const recordTimerRef = useRef<number | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const sheetRef = useRef(sheet);
  sheetRef.current = sheet;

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
    if (!open) {
      stopMediaTracks();
      setRecording(false);
      setRecordSeconds(0);
    }
  }, [open]);

  useEffect(() => {
    return () => {
      stopMediaTracks();
    };
  }, []);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  useEffect(() => {
    if (!open) return;
    const el = scrollRef.current;
    if (el) {
      el.scrollTop = el.scrollHeight;
    }
  }, [open, messages, busy, errorText]);

  if (!open) return null;

  const sendToAssistant = async (payload: {
    text?: string;
    audioBase64?: string;
    audioMimeType?: string;
  }) => {
    if (busy) return;
    setErrorText(null);
    setBusy(true);

    const isVoice = Boolean(payload.audioBase64);
    const optimisticUserId = isVoice ? '' : `u-${Date.now()}`;
    if (!isVoice && payload.text) {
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
      const history = messages.slice(-6).map((m) => ({ role: m.role, text: m.text }));

      const res = await fetch('/api/assistant/parse', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          text: payload.text,
          audioBase64: payload.audioBase64,
          audioMimeType: payload.audioMimeType,
          sheet: sheetRef.current,
          sitePresets,
          workPresets,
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

      const { nextSheet, changes, changed } = applyAssistantPlanToSheet(sheetRef.current, data);
      if (changed) {
        onUpdateSheet(nextSheet);
      }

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
          text: data.reply || (changed ? 'Updated your timesheet.' : 'Done.'),
          appliedChanges: changes.length > 0 ? changes : undefined,
          canUndo: changed,
        });
        return nextList;
      });
    } catch (err) {
      setErrorText(
        err instanceof Error ? err.message : 'Something went wrong talking to AI Assistant.'
      );
    } finally {
      setBusy(false);
    }
  };

  const handleStartRecording = async () => {
    if (busy || recording) return;
    setErrorText(null);
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      setErrorText('Microphone is not supported in this browser. You can type below.');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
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
      setRecordSeconds(0);
      recordTimerRef.current = window.setInterval(() => {
        setRecordSeconds((s) => {
          if (s >= 59) {
            void handleStopAndSendRecording();
            return 60;
          }
          return s + 1;
        });
      }, 1000);
    } catch {
      stopMediaTracks();
      setErrorText('Microphone permission denied. Allow mic access or type your message.');
    }
  };

  const handleCancelRecording = () => {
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
    setRecordSeconds(0);
  };

  const handleStopAndSendRecording = async () => {
    const rec = mediaRecorderRef.current;
    if (!rec) {
      handleCancelRecording();
      return;
    }

    const finalMime = rec.mimeType || 'audio/webm';
    setRecording(false);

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
      setErrorText('Recording was too short. Hold or speak for at least 1 second.');
      return;
    }

    try {
      const base64 = await blobToBase64(blob);
      await sendToAssistant({
        audioBase64: base64,
        audioMimeType: finalMime,
      });
    } catch (err) {
      setErrorText(err instanceof Error ? err.message : 'Failed to process voice recording.');
    }
  };

  const formatTimer = (secs: number) =>
    `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}`;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="AI Voice Assistant"
      className="fixed inset-x-0 top-0 bottom-[calc(58px+env(safe-area-inset-bottom,0px))] z-50 flex items-end sm:items-center justify-center p-2 sm:p-4 bg-slate-950/35 backdrop-blur-[1px]"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full sm:max-w-md h-[min(560px,calc(100dvh-5.5rem-env(safe-area-inset-bottom,0px)))] rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-[#162d4b] dark:bg-amber-500 text-white dark:text-slate-950 flex items-center justify-center shrink-0">
              <Mic className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-slate-50 truncate">
                AI Assistant
              </h2>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                Speak or type (LT / EN) to fill your sheet
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1 shrink-0">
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
              onClick={onClose}
              aria-label="Close AI Assistant"
              className="min-h-[40px] min-w-[40px] rounded-xl flex items-center justify-center text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Messages */}
        <div ref={scrollRef} className="flex-1 overflow-y-auto p-3.5 space-y-3">
          {messages.length === 0 ? (
            <div className="space-y-3 py-1">
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50 p-3 text-xs leading-relaxed text-slate-700 dark:text-slate-200">
                Pasakykite balsu arba parašykite, ką dirbote – pvz. kurią dieną, kokį objektą, valandas
                ar darbus. Viskas bus išversta į tvarkingą anglų kalbą ir surašyta į reikiamus langelius.
              </div>

              <div className="space-y-1.5">
                <div className="text-[11px] font-bold uppercase tracking-wide text-slate-400 dark:text-slate-500 px-1">
                  Try tapping an example
                </div>
                {EXAMPLE_PROMPTS.map((sample) => (
                  <button
                    key={sample}
                    type="button"
                    disabled={busy || recording}
                    onClick={() => void sendToAssistant({ text: sample })}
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
                        <span>Voice</span>
                      </div>
                    )}
                    <span>{msg.text}</span>
                  </div>
                </div>
              ) : (
                <div key={msg.id} className="flex justify-start">
                  <div className="max-w-[90%] rounded-2xl rounded-bl-sm border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/70 px-3.5 py-2.5 text-xs sm:text-[13px] text-slate-800 dark:text-slate-100 space-y-2">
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
                <span>Working on your timesheet…</span>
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
                onClick={handleCancelRecording}
                aria-label="Cancel recording"
                className="min-h-[44px] min-w-[44px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 flex items-center justify-center cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
              <div className="flex-1 min-w-0 min-h-[44px] px-3 rounded-xl border border-rose-300 dark:border-rose-700 bg-rose-50 dark:bg-rose-950/40 flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-rose-700 dark:text-rose-300 truncate">
                  Recording voice…
                </span>
                <span className="text-xs font-extrabold tabular-nums text-rose-800 dark:text-rose-200 shrink-0">
                  {formatTimer(recordSeconds)}
                </span>
              </div>
              <button
                type="button"
                onClick={() => void handleStopAndSendRecording()}
                className="min-h-[44px] px-3.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-extrabold flex items-center gap-1.5 cursor-pointer shrink-0"
              >
                <Square className="w-3.5 h-3.5 fill-current" />
                <span>Send</span>
              </button>
            </div>
          ) : (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!inputText.trim() || busy) return;
                void sendToAssistant({ text: inputText.trim() });
              }}
              className="flex items-center gap-1.5"
            >
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleStartRecording()}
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
                placeholder="Speak or type… e.g. Antradienį dariau duris"
                aria-label="Message AI Assistant"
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
  );
};
