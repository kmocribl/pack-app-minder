import { createContext, useContext } from 'react';
import type { CheckReport, SuggestionReport, UpdateItem } from '../backend/lib/minder.ts';

export const API = () => window.CRIBL_API_URL;

export interface ReportState {
  report?: CheckReport;
  isLoading: boolean;
  isChecking: boolean;
  loadError?: string;
  /** Runs a fresh check in the browser and stores it as the latest report. */
  checkNow: () => Promise<CheckReport | undefined>;
  suggestions?: SuggestionReport;
  isSuggesting: boolean;
  /** Recomputes suggested packs from the configured Sources, Destinations, and datasets. */
  refreshSuggestions: () => Promise<void>;
  /** Upgrades one item and removes it from the stored report on success. */
  upgrade: (item: UpdateItem) => Promise<void>;
}

export const ReportContext = createContext<ReportState | null>(null);

export function useReport(): ReportState {
  const ctx = useContext(ReportContext);
  if (!ctx) throw new Error('useReport must be used within ReportProvider');
  return ctx;
}

export function formatDateTime(ms: number | undefined): string {
  if (!ms) return 'Never';
  return new Date(ms).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
}
