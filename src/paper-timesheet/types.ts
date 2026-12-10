export type PenInkColor = 'blue' | 'black';

export type PaperThemeMode = 'light' | 'auto' | 'dark';

export interface PaperDayRow {
  start: string;
  finish: string;
  lodge: string;
  hours: string;
  location: string;
  amWork: string;
  pmWork: string;
}

export interface PaperSheetData {
  employee: string;
  weekCommencing: string;
  foreman: string;
  signature: string | null;
  inkColor: PenInkColor;
  totalLodge: string;
  totalHours: string;
  days: PaperDayRow[];
}

export interface PaperSavedWeek {
  id: string;
  savedAt: string;
  weekCommencing: string;
  employee: string;
  totalHours: string;
  totalLodge: string;
  sheet: PaperSheetData;
}

export interface PaperWorkCategory {
  id: string;
  title: string;
  items: string[];
}

export interface PaperPdfLayout {
  width: number;
  height: number;
  columns: number[];
  rowTop: number;
  rowHeight: number;
  totalsY: number;
  header: {
    employee: [number, number];
    week: [number, number];
    foreman: [number, number];
    signature: [number, number];
  };
}

export interface RenderedPaperPdfPage {
  dataUrl: string;
  width: number;
  height: number;
}

export interface PaperMissingItem {
  key: string;
  label: string;
  kind: 'basics' | 'day' | 'signature';
  target?: 'employee' | 'week' | 'foreman';
  day?: number;
  field?: keyof PaperDayRow;
  isEmptyRow?: boolean;
}

export interface PaperTimesheetAppProps {
  /** Render inside a host layout below a parent header (standalone full-viewport when false) */
  embedded?: boolean;
  /** Optional exit handler when embedded inside another app */
  onExit?: () => void;
  /** Optional handler to lock & return to host app */
  onLockAndExit?: () => void;
  /** Optional bridge to pull initial/current data from a parent sheet */
  onPullExternalSheet?: () => PaperSheetData | null;
  /** Optional handler to export standalone GitHub/Cloudflare ZIP bundle */
  onDownloadZip?: () => void;
}
