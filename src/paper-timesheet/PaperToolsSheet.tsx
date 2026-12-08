import React, { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  Calculator,
  CheckCircle2,
  Copy,
  Download,
  ListTodo,
  Lock,
  LogOut,
  MapPin,
  PenTool,
  Plus,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  PAPER_SHORT_DAYS,
  computePaperAppTotals,
  loadPaperHourlyRate,
  loadPaperPhrases,
  loadPaperSites,
  normalisePaperAppSheet,
  savePaperHourlyRate,
  savePaperPhrases,
  savePaperSites,
} from './storage';
import type { PaperSavedSite, PaperSheetData, PenInkColor } from './types';
import { PaperAppLockModal } from './PaperAppLockModal';

type ToolTab = 'work' | 'sites' | 'summary' | 'sheet';

interface PaperToolsSheetProps {
  open: boolean;
  sheet: PaperSheetData;
  hasExternalPull: boolean;
  onClose: () => void;
  onUpdateSheet: (next: PaperSheetData, notice?: string) => void;
  onOpenSignature: () => void;
  onPullExternal?: () => void;
  onDownloadZip?: () => void;
  onExit?: () => void;
  onLockAndExit?: () => void;
  onToast: (msg: string) => void;
}

export const PaperToolsSheet: React.FC<PaperToolsSheetProps> = ({
  open,
  sheet,
  hasExternalPull,
  onClose,
  onUpdateSheet,
  onOpenSignature,
  onPullExternal,
  onDownloadZip,
  onExit,
  onLockAndExit,
  onToast,
}) => {
  const [tab, setTab] = useState<ToolTab>('work');
  const [targetDay, setTargetDay] = useState<number>(0);
  const [targetPeriod, setTargetPeriod] = useState<'amWork' | 'pmWork'>('amWork');

  const [phrases, setPhrases] = useState<string[]>(() => loadPaperPhrases());
  const [newPhrase, setNewPhrase] = useState('');

  const [sites, setSites] = useState<PaperSavedSite[]>(() => loadPaperSites());
  const [newJob, setNewJob] = useState('');
  const [newSiteName, setNewSiteName] = useState('');
  const [newTown, setNewTown] = useState('');

  const [hourlyRate, setHourlyRate] = useState<number>(() => loadPaperHourlyRate());
  const [zipLockOpen, setZipLockOpen] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const totals = useMemo(() => computePaperAppTotals(sheet), [sheet]);

  const missingList = useMemo(() => {
    const items: string[] = [];
    if (!sheet.employee.trim()) items.push('Employee name');
    if (!sheet.weekCommencing.trim()) items.push('Week commencing date');
    if (!sheet.foreman.trim()) items.push('Foreman name');
    if (!sheet.signature) items.push('Foreman signature');
    sheet.days.forEach((row, idx) => {
      const active = Boolean(
        row.start.trim() ||
          row.finish.trim() ||
          row.hours.trim() ||
          row.location.trim() ||
          row.amWork.trim() ||
          row.pmWork.trim()
      );
      if (!active) return;
      if (!row.start.trim() || !row.finish.trim()) items.push(`${PAPER_SHORT_DAYS[idx]} start/finish`);
      if (!row.location.trim()) items.push(`${PAPER_SHORT_DAYS[idx]} job site`);
      if (!row.amWork.trim() && !row.pmWork.trim()) items.push(`${PAPER_SHORT_DAYS[idx]} work description`);
    });
    return items;
  }, [sheet]);

  if (!open) return null;

  const applyInkColor = (color: PenInkColor) => {
    onUpdateSheet({ ...sheet, inkColor: color }, `Pen changed to ${color} biro.`);
  };

  const insertPhrase = (phrase: string) => {
    const days = sheet.days.map((row, i) => {
      if (i !== targetDay) return row;
      const existing = row[targetPeriod].trim();
      const nextText = existing ? `${existing}; ${phrase}`.slice(0, 350) : phrase.slice(0, 350);
      return { ...row, [targetPeriod]: nextText };
    });
    onUpdateSheet(
      { ...sheet, days },
      `Added to ${PAPER_SHORT_DAYS[targetDay]} ${targetPeriod === 'amWork' ? 'AM' : 'PM'}.`
    );
  };

  const handleAddPhrase = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = newPhrase.trim().slice(0, 350);
    if (!clean) return;
    if (phrases.some((p) => p.toLowerCase() === clean.toLowerCase())) {
      onToast('Phrase already exists.');
      return;
    }
    const next = [clean, ...phrases];
    savePaperPhrases(next);
    setPhrases(next);
    setNewPhrase('');
    onToast('Work phrase saved.');
  };

  const handleDeletePhrase = (idx: number) => {
    const next = phrases.filter((_, i) => i !== idx);
    savePaperPhrases(next);
    setPhrases(next);
  };

  const applySiteToDays = (site: PaperSavedSite, mode: 'single' | 'weekdays') => {
    const formatted = [site.job, site.site, site.town].filter(Boolean).join('\n');
    const days = sheet.days.map((row, i) => {
      if (mode === 'single' && i !== targetDay) return row;
      if (mode === 'weekdays' && i > 4) return row;
      return { ...row, location: formatted };
    });
    onUpdateSheet(
      { ...sheet, days },
      mode === 'single'
        ? `Site added to ${PAPER_SHORT_DAYS[targetDay]}.`
        : 'Site filled across Mon–Fri.'
    );
  };

  const handleAddSite = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newJob.trim() && !newSiteName.trim() && !newTown.trim()) {
      onToast('Enter at least a job number or site name.');
      return;
    }
    const item: PaperSavedSite = {
      id: `site-${Date.now()}`,
      job: newJob.trim().slice(0, 30),
      site: newSiteName.trim().slice(0, 80),
      town: newTown.trim().slice(0, 60),
    };
    const next = [item, ...sites];
    savePaperSites(next);
    setSites(next);
    setNewJob('');
    setNewSiteName('');
    setNewTown('');
    onToast('Job site saved.');
  };

  const handleDeleteSite = (id: string) => {
    const next = sites.filter((s) => s.id !== id);
    savePaperSites(next);
    setSites(next);
  };

  const handleExportJson = () => {
    const blob = new Blob([JSON.stringify(sheet, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `paper-timesheet-${(sheet.employee || 'draft').replace(/[^a-z0-9_-]+/gi, '_')}.json`;
    document.body.append(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 15000);
    onToast('Paper sheet JSON backup saved.');
  };

  const handleImportJson = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = normalisePaperAppSheet(JSON.parse(text));
      onUpdateSheet(parsed, 'Backup restored onto paper sheet.');
      onClose();
    } catch {
      onToast('Could not read that JSON file.');
    }
  };

  const weekdayPay = totals.weekdayHours * hourlyRate;
  const weekendPay = (totals.saturdayHours + totals.sundayHours) * hourlyRate * 1.5;
  const grossPay = weekdayPay + weekendPay;
  const cisDeduction = grossPay * 0.2;
  const netEstimated = grossPay - cisDeduction + totals.lodgeTotal;

  const tabs: Array<{ id: ToolTab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
    { id: 'work', label: 'Work list', icon: ListTodo },
    { id: 'sites', label: 'Sites', icon: MapPin },
    { id: 'summary', label: 'Pay & Check', icon: Calculator },
    { id: 'sheet', label: 'Sheet', icon: PenTool },
  ];

  return (
    <>
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Paper Timesheet Tools"
      className="fixed inset-0 z-[60] flex items-end sm:items-center justify-center p-0 sm:p-4 bg-slate-950/60 backdrop-blur-xs"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full sm:max-w-xl max-h-[88dvh] rounded-t-3xl sm:rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl flex flex-col overflow-hidden pb-safe">
        <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2 shrink-0">
          <div>
            <h2 className="text-base font-extrabold text-slate-900 dark:text-slate-50">
              Paper Tools
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Phrases, job sites, pay check & pen settings
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close tools"
            className="min-h-[44px] min-w-[44px] rounded-xl flex items-center justify-center text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Section Tabs */}
        <div className="px-4 pt-2.5 pb-2 border-b border-slate-100 dark:border-slate-800 grid grid-cols-4 gap-1.5 shrink-0">
          {tabs.map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`min-h-[40px] px-2 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors ${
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
        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          {(tab === 'work' || tab === 'sites') && (
            <div className="space-y-2 rounded-xl bg-slate-50 dark:bg-slate-800/60 p-2.5 border border-slate-200 dark:border-slate-700">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-slate-700 dark:text-slate-200">
                  Target day
                </span>
                {tab === 'work' && (
                  <div className="inline-flex rounded-lg bg-white dark:bg-slate-900 p-0.5 border border-slate-200 dark:border-slate-700">
                    <button
                      type="button"
                      onClick={() => setTargetPeriod('amWork')}
                      className={`px-2.5 py-1 rounded-md text-xs font-bold cursor-pointer ${
                        targetPeriod === 'amWork'
                          ? 'bg-[#162d4b] text-white dark:bg-amber-500 dark:text-slate-950'
                          : 'text-slate-600 dark:text-slate-400'
                      }`}
                    >
                      AM
                    </button>
                    <button
                      type="button"
                      onClick={() => setTargetPeriod('pmWork')}
                      className={`px-2.5 py-1 rounded-md text-xs font-bold cursor-pointer ${
                        targetPeriod === 'pmWork'
                          ? 'bg-[#162d4b] text-white dark:bg-amber-500 dark:text-slate-950'
                          : 'text-slate-600 dark:text-slate-400'
                      }`}
                    >
                      PM
                    </button>
                  </div>
                )}
              </div>
              <div className="grid grid-cols-7 gap-1">
                {PAPER_SHORT_DAYS.map((d, idx) => (
                  <button
                    key={d}
                    type="button"
                    onClick={() => setTargetDay(idx)}
                    className={`min-h-[36px] rounded-lg text-xs font-bold cursor-pointer transition-colors ${
                      targetDay === idx
                        ? 'bg-[#162d4b] text-white dark:bg-amber-500 dark:text-slate-950'
                        : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    {d}
                  </button>
                ))}
              </div>
            </div>
          )}

          {tab === 'work' && (
            <div className="space-y-3">
              <form onSubmit={handleAddPhrase} className="flex gap-2">
                <input
                  type="text"
                  maxLength={350}
                  value={newPhrase}
                  onChange={(e) => setNewPhrase(e.target.value)}
                  placeholder="Add reusable work phrase…"
                  className="flex-1 min-h-[44px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                />
                <button
                  type="submit"
                  className="min-h-[44px] px-3.5 rounded-xl bg-[#162d4b] hover:bg-[#1e3d66] text-white text-xs font-bold flex items-center gap-1 cursor-pointer shrink-0"
                >
                  <Plus className="w-4 h-4" />
                  Save
                </button>
              </form>

              <div className="space-y-1.5">
                {phrases.map((phrase, idx) => (
                  <div
                    key={`${idx}-${phrase}`}
                    className="flex items-center gap-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-800/40 p-2"
                  >
                    <button
                      type="button"
                      onClick={() => insertPhrase(phrase)}
                      className="flex-1 min-h-[40px] text-left px-2 text-sm font-medium text-slate-800 dark:text-slate-100 hover:text-[#162d4b] dark:hover:text-amber-400 cursor-pointer"
                    >
                      {phrase}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeletePhrase(idx)}
                      aria-label="Delete phrase"
                      className="min-h-[40px] min-w-[40px] rounded-lg flex items-center justify-center text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer shrink-0"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {tab === 'sites' && (
            <div className="space-y-3">
              <form onSubmit={handleAddSite} className="grid grid-cols-3 gap-2">
                <input
                  type="text"
                  maxLength={30}
                  value={newJob}
                  onChange={(e) => setNewJob(e.target.value)}
                  placeholder="Job no."
                  className="min-h-[42px] px-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm font-mono"
                />
                <input
                  type="text"
                  maxLength={80}
                  value={newSiteName}
                  onChange={(e) => setNewSiteName(e.target.value)}
                  placeholder="Site / Store"
                  className="min-h-[42px] px-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                />
                <div className="flex gap-1.5">
                  <input
                    type="text"
                    maxLength={60}
                    value={newTown}
                    onChange={(e) => setNewTown(e.target.value)}
                    placeholder="Town"
                    className="w-full min-h-[42px] px-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                  />
                  <button
                    type="submit"
                    aria-label="Save site"
                    className="min-h-[42px] px-3 rounded-xl bg-[#162d4b] hover:bg-[#1e3d66] text-white text-xs font-bold cursor-pointer shrink-0"
                  >
                    <Plus className="w-4 h-4" />
                  </button>
                </div>
              </form>

              <div className="space-y-2">
                {sites.map((site) => (
                  <div
                    key={site.id}
                    className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-800/40 p-2.5 flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <div className="text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
                        {[site.job, site.site].filter(Boolean).join(' · ') || 'Saved site'}
                      </div>
                      {site.town && (
                        <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
                          {site.town}
                        </div>
                      )}
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => applySiteToDays(site, 'single')}
                        className="min-h-[38px] px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-bold hover:bg-slate-100 dark:hover:bg-slate-700 cursor-pointer"
                      >
                        {PAPER_SHORT_DAYS[targetDay]}
                      </button>
                      <button
                        type="button"
                        onClick={() => applySiteToDays(site, 'weekdays')}
                        className="min-h-[38px] px-2.5 rounded-lg bg-[#162d4b] text-white text-xs font-bold hover:bg-[#1e3d66] cursor-pointer"
                      >
                        Mon–Fri
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteSite(site.id)}
                        aria-label="Remove site"
                        className="min-h-[38px] min-w-[38px] rounded-lg flex items-center justify-center text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {tab === 'summary' && (
            <div className="space-y-4">
              <div className="grid grid-cols-3 gap-2">
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50 p-3">
                  <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                    Worked days
                  </div>
                  <div className="text-lg font-extrabold tabular-nums text-slate-900 dark:text-white">
                    {totals.workedDays}
                  </div>
                </div>
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50 p-3">
                  <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                    Total hours
                  </div>
                  <div className="text-lg font-extrabold tabular-nums text-slate-900 dark:text-white">
                    {sheet.totalHours.trim() || totals.autoHours || '0'}
                  </div>
                </div>
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50 p-3">
                  <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                    Total lodge
                  </div>
                  <div className="text-lg font-extrabold tabular-nums text-slate-900 dark:text-white">
                    {sheet.totalLodge.trim() || totals.autoLodge || '£0.00'}
                  </div>
                </div>
              </div>

              <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3.5 space-y-2.5">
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
                    className="w-24 min-h-[38px] px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-right text-sm font-bold tabular-nums"
                  />
                </div>
                <div className="pt-2 border-t border-slate-100 dark:border-slate-800 grid grid-cols-2 gap-y-1.5 text-xs">
                  <span className="text-slate-500 dark:text-slate-400">Weekday ({totals.weekdayHours.toFixed(1)}h)</span>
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

              <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3.5 space-y-2">
                <div className="flex items-center gap-2 text-xs font-bold text-slate-800 dark:text-slate-100">
                  {missingList.length === 0 ? (
                    <>
                      <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                      <span>All checked fields look complete</span>
                    </>
                  ) : (
                    <>
                      <AlertTriangle className="w-4 h-4 text-amber-600" />
                      <span>{missingList.length} missing or empty fields</span>
                    </>
                  )}
                </div>
                {missingList.length > 0 && (
                  <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                    {missingList.join(' · ')}
                  </p>
                )}
              </div>
            </div>
          )}

          {tab === 'sheet' && (
            <div className="space-y-3">
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3.5 space-y-2.5">
                <div className="text-xs font-bold text-slate-700 dark:text-slate-200">
                  Pen ink color
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => applyInkColor('blue')}
                    className={`min-h-[44px] rounded-xl border text-xs font-bold flex items-center justify-center gap-2 cursor-pointer ${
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
                    className={`min-h-[44px] rounded-xl border text-xs font-bold flex items-center justify-center gap-2 cursor-pointer ${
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

              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenSignature();
                }}
                className="w-full min-h-[46px] px-4 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 hover:bg-slate-100 dark:hover:bg-slate-800 text-sm font-bold flex items-center justify-between cursor-pointer"
              >
                <span className="flex items-center gap-2">
                  <PenTool className="w-4 h-4 text-[#162d4b] dark:text-amber-400" />
                  {sheet.signature ? 'Update foreman signature' : 'Sign foreman signature'}
                </span>
                <span className="text-xs text-slate-500">
                  {sheet.signature ? 'Signed' : 'Empty'}
                </span>
              </button>

              {hasExternalPull && onPullExternal && (
                <button
                  type="button"
                  onClick={() => {
                    onPullExternal();
                    onClose();
                  }}
                  className="w-full min-h-[46px] px-4 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 hover:bg-slate-100 dark:hover:bg-slate-800 text-sm font-bold flex items-center justify-between cursor-pointer"
                >
                  <span className="flex items-center gap-2">
                    <Copy className="w-4 h-4 text-[#162d4b] dark:text-amber-400" />
                    Import from Smart mode
                  </span>
                  <span className="text-xs text-slate-500">Copy current week</span>
                </button>
              )}

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={handleExportJson}
                  className="min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-bold flex items-center justify-center gap-1.5 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                >
                  <Download className="w-4 h-4" />
                  Export JSON
                </button>
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-bold flex items-center justify-center gap-1.5 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                >
                  <Upload className="w-4 h-4" />
                  Import JSON
                </button>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".json,application/json"
                  onChange={handleImportJson}
                  className="hidden"
                />
              </div>

              {onDownloadZip && (
                <button
                  type="button"
                  onClick={() => setZipLockOpen(true)}
                  className="w-full min-h-[46px] px-4 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs sm:text-sm font-bold flex items-center justify-between cursor-pointer"
                >
                  <span className="flex items-center gap-2">
                    <Archive className="w-4 h-4 text-[#162d4b] dark:text-amber-400" />
                    Download Standalone ZIP
                  </span>
                  <span className="text-[11px] text-slate-500">GitHub / Cloudflare</span>
                </button>
              )}

              {(onExit || onLockAndExit) && (
                <div className="pt-2 border-t border-slate-200 dark:border-slate-800 grid grid-cols-2 gap-2">
                  {onExit && (
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onExit();
                      }}
                      className="min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-bold flex items-center justify-center gap-1.5 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                    >
                      <LogOut className="w-4 h-4" />
                      Main Tools
                    </button>
                  )}
                  {onLockAndExit && (
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onLockAndExit();
                      }}
                      className="min-h-[44px] px-3 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <Lock className="w-4 h-4" />
                      Lock & Exit
                    </button>
                  )}
                </div>
              )}

              <div className="flex items-center gap-2 text-[11px] text-slate-500 dark:text-slate-400 pt-1">
                <Archive className="w-3.5 h-3.5 shrink-0" />
                <span>Saved locally on this device — no server database needed.</span>
              </div>
            </div>
          )}
        </div>
      </div>
      </div>

      <PaperAppLockModal
        open={zipLockOpen}
        onClose={() => setZipLockOpen(false)}
        onUnlock={() => {
          setZipLockOpen(false);
          onDownloadZip?.();
        }}
      />
    </>
  );
};
