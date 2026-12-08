import { useState } from 'react';
import { PaperAppLockModal, PaperTimesheetApp } from './paper-timesheet';

const SESSION_UNLOCK_KEY = 'spv-paper-standalone-unlocked';

export default function App() {
  const [unlocked, setUnlocked] = useState<boolean>(() => {
    try {
      return sessionStorage.getItem(SESSION_UNLOCK_KEY) === '1';
    } catch {
      return false;
    }
  });

  const handleUnlock = () => {
    try {
      sessionStorage.setItem(SESSION_UNLOCK_KEY, '1');
    } catch {
      // ignore storage errors
    }
    setUnlocked(true);
  };

  const handleLock = () => {
    try {
      sessionStorage.removeItem(SESSION_UNLOCK_KEY);
    } catch {
      // ignore storage errors
    }
    setUnlocked(false);
  };

  if (!unlocked) {
    return (
      <div className="min-h-dvh bg-slate-200 dark:bg-slate-950 flex items-center justify-center">
        <PaperAppLockModal
          open
          hideClose
          onClose={() => {}}
          onUnlock={handleUnlock}
        />
      </div>
    );
  }

  return <PaperTimesheetApp onLockAndExit={handleLock} />;
}
