import React, { useEffect, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  ListTodo,
  MapPin,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import {
  PAPER_SHORT_DAYS,
  loadPaperPhrases,
  loadPaperSites,
  savePaperPhrases,
  savePaperSites,
} from './storage';
import type { PaperSavedSite, PaperSheetData } from './types';

type ToolTab = 'work' | 'sites';

interface PaperToolsSheetProps {
  open: boolean;
  sheet: PaperSheetData;
  onClose: () => void;
  onUpdateSheet: (next: PaperSheetData, notice?: string) => void;
  onToast: (msg: string) => void;
}

export const PaperToolsSheet: React.FC<PaperToolsSheetProps> = ({
  open,
  sheet,
  onClose,
  onUpdateSheet,
  onToast,
}) => {
  const [tab, setTab] = useState<ToolTab>('work');
  const [targetDay, setTargetDay] = useState<number>(0);
  const [targetPeriod, setTargetPeriod] = useState<'amWork' | 'pmWork'>('amWork');

  const [phrases, setPhrases] = useState<string[]>(() => loadPaperPhrases());
  const [phrasesExpanded, setPhrasesExpanded] = useState(false);
  const [newPhrase, setNewPhrase] = useState('');

  const [sites, setSites] = useState<PaperSavedSite[]>(() => loadPaperSites());
  const [sitesExpanded, setSitesExpanded] = useState(false);
  const [newJob, setNewJob] = useState('');
  const [newSiteName, setNewSiteName] = useState('');
  const [newTown, setNewTown] = useState('');

  useEffect(() => {
    if (open) {
      setPhrasesExpanded(false);
      setSitesExpanded(false);
    }
  }, [open]);

  if (!open) return null;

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

  const tabs: Array<{ id: ToolTab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
    { id: 'work', label: 'Work list', icon: ListTodo },
    { id: 'sites', label: 'Sites', icon: MapPin },
  ];

  return (
    <>
      {/* Backdrop behind the bottom bar so bottom buttons remain visible and clickable */}
      <div
        aria-hidden="true"
        onClick={onClose}
        className="fixed inset-0 z-40 bg-slate-950/35 backdrop-blur-[1px]"
      />

      {/* Upward Tools Card right above the 5-button bottom bar */}
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Paper Timesheet Tools"
        className="fixed left-2 right-2 sm:left-1/2 sm:-translate-x-1/2 sm:w-full sm:max-w-md z-50 bottom-[calc(4.35rem+env(safe-area-inset-bottom,0px))] max-h-[calc(100dvh-5.5rem-env(safe-area-inset-bottom,0px))] rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl flex flex-col overflow-hidden"
      >
        <div className="px-3.5 py-2.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2 shrink-0">
          <div>
            <h2 className="text-sm font-extrabold text-slate-900 dark:text-slate-50">
              Paper Tools
            </h2>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Work list & saved job sites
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

        {/* Section Tabs */}
        <div className="px-3.5 pt-2 pb-2 border-b border-slate-100 dark:border-slate-800 grid grid-cols-2 gap-1.5 shrink-0">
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
        <div className="flex-1 overflow-y-auto p-3.5 space-y-3">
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

          {tab === 'work' && (
            <div className="space-y-2.5">
              <form onSubmit={handleAddPhrase} className="flex gap-2">
                <input
                  type="text"
                  maxLength={350}
                  value={newPhrase}
                  onChange={(e) => setNewPhrase(e.target.value)}
                  placeholder="Add reusable work phrase…"
                  className="flex-1 min-h-[40px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs sm:text-sm"
                />
                <button
                  type="submit"
                  className="min-h-[40px] px-3.5 rounded-xl bg-[#162d4b] hover:bg-[#1e3d66] text-white text-xs font-bold flex items-center gap-1 cursor-pointer shrink-0"
                >
                  <Plus className="w-4 h-4" />
                  Save
                </button>
              </form>

              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 overflow-hidden">
                <button
                  type="button"
                  onClick={() => setPhrasesExpanded((v) => !v)}
                  aria-expanded={phrasesExpanded}
                  className="w-full min-h-[42px] px-3 flex items-center justify-between gap-2 text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-100/80 dark:hover:bg-slate-800 cursor-pointer transition-colors"
                >
                  <span className="flex items-center gap-1.5">
                    <ListTodo className="w-3.5 h-3.5 text-[#162d4b] dark:text-amber-400" />
                    <span>Work list ({phrases.length})</span>
                  </span>
                  <span className="flex items-center gap-1 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                    <span>{phrasesExpanded ? 'Collapse' : 'Expand'}</span>
                    {phrasesExpanded ? (
                      <ChevronUp className="w-4 h-4" />
                    ) : (
                      <ChevronDown className="w-4 h-4" />
                    )}
                  </span>
                </button>

                {phrasesExpanded && (
                  <div className="p-2 space-y-1.5 border-t border-slate-200/80 dark:border-slate-800">
                    {phrases.length === 0 ? (
                      <p className="py-2 text-center text-xs text-slate-500 dark:text-slate-400">
                        No saved work phrases yet.
                      </p>
                    ) : (
                      phrases.map((phrase, idx) => (
                        <div
                          key={`${idx}-${phrase}`}
                          className="flex items-center gap-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-800/60 p-1.5"
                        >
                          <button
                            type="button"
                            onClick={() => insertPhrase(phrase)}
                            className="flex-1 min-h-[38px] text-left px-2 text-xs sm:text-sm font-medium text-slate-800 dark:text-slate-100 hover:text-[#162d4b] dark:hover:text-amber-400 cursor-pointer"
                          >
                            {phrase}
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeletePhrase(idx)}
                            aria-label="Delete phrase"
                            className="min-h-[38px] min-w-[38px] rounded-lg flex items-center justify-center text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer shrink-0"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      ))
                    )}
                  </div>
                )}
              </div>
            </div>
          )}

          {tab === 'sites' && (
            <div className="space-y-2.5">
              <form onSubmit={handleAddSite} className="grid grid-cols-3 gap-2">
                <input
                  type="text"
                  maxLength={30}
                  value={newJob}
                  onChange={(e) => setNewJob(e.target.value)}
                  placeholder="Job no."
                  className="min-h-[40px] px-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs sm:text-sm font-mono"
                />
                <input
                  type="text"
                  maxLength={80}
                  value={newSiteName}
                  onChange={(e) => setNewSiteName(e.target.value)}
                  placeholder="Site / Store"
                  className="min-h-[40px] px-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs sm:text-sm"
                />
                <div className="flex gap-1.5">
                  <input
                    type="text"
                    maxLength={60}
                    value={newTown}
                    onChange={(e) => setNewTown(e.target.value)}
                    placeholder="Town"
                    className="w-full min-h-[40px] px-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs sm:text-sm"
                  />
                  <button
                    type="submit"
                    aria-label="Save site"
                    className="min-h-[40px] px-3 rounded-xl bg-[#162d4b] hover:bg-[#1e3d66] text-white text-xs font-bold cursor-pointer shrink-0"
                  >
                    <Plus className="w-4 h-4" />
                  </button>
                </div>
              </form>

              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 overflow-hidden">
                <button
                  type="button"
                  onClick={() => setSitesExpanded((v) => !v)}
                  aria-expanded={sitesExpanded}
                  className="w-full min-h-[42px] px-3 flex items-center justify-between gap-2 text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-100/80 dark:hover:bg-slate-800 cursor-pointer transition-colors"
                >
                  <span className="flex items-center gap-1.5">
                    <MapPin className="w-3.5 h-3.5 text-[#162d4b] dark:text-amber-400" />
                    <span>Saved sites ({sites.length})</span>
                  </span>
                  <span className="flex items-center gap-1 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                    <span>{sitesExpanded ? 'Collapse' : 'Expand'}</span>
                    {sitesExpanded ? (
                      <ChevronUp className="w-4 h-4" />
                    ) : (
                      <ChevronDown className="w-4 h-4" />
                    )}
                  </span>
                </button>

                {sitesExpanded && (
                  <div className="p-2 space-y-1.5 border-t border-slate-200/80 dark:border-slate-800">
                    {sites.length === 0 ? (
                      <p className="py-2 text-center text-xs text-slate-500 dark:text-slate-400">
                        No saved sites yet.
                      </p>
                    ) : (
                      sites.map((site) => (
                        <div
                          key={site.id}
                          className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-800/60 p-2 flex items-center justify-between gap-2"
                        >
                          <div className="min-w-0">
                            <div className="text-xs sm:text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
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
                              className="min-h-[36px] px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-bold hover:bg-slate-100 dark:hover:bg-slate-700 cursor-pointer"
                            >
                              {PAPER_SHORT_DAYS[targetDay]}
                            </button>
                            <button
                              type="button"
                              onClick={() => applySiteToDays(site, 'weekdays')}
                              className="min-h-[36px] px-2.5 rounded-lg bg-[#162d4b] text-white text-xs font-bold hover:bg-[#1e3d66] cursor-pointer"
                            >
                              Mon–Fri
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteSite(site.id)}
                              aria-label="Remove site"
                              className="min-h-[36px] min-w-[36px] rounded-lg flex items-center justify-center text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                )}
              </div>
            </div>
          )}

        </div>
      </div>
    </>
  );
};
