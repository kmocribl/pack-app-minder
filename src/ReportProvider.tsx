import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  KV,
  kvGet,
  kvPut,
  runCheck,
  runSuggestions,
  upgradeItem,
  type CheckReport,
  type SuggestionReport,
  type UpdateItem,
} from '../backend/lib/minder.ts';
import { API, ReportContext } from './report';

export function ReportProvider({ children }: { children: ReactNode }) {
  const [report, setReport] = useState<CheckReport>();
  const [isLoading, setIsLoading] = useState(true);
  const [isChecking, setIsChecking] = useState(false);
  const [loadError, setLoadError] = useState<string>();
  const [suggestions, setSuggestions] = useState<SuggestionReport>();
  const [isSuggesting, setIsSuggesting] = useState(false);
  const reportRef = useRef<CheckReport | undefined>(undefined);
  useEffect(() => {
    reportRef.current = report;
  }, [report]);

  const refreshSuggestions = useCallback(async () => {
    setIsSuggesting(true);
    try {
      const fresh = await runSuggestions(API());
      setSuggestions(fresh);
      await kvPut(API(), KV.suggestions, fresh).catch(() => undefined);
    } catch (err) {
      setSuggestions({ generatedAt: Date.now(), packs: [], configsScanned: 0, errors: [(err as Error).message] });
    } finally {
      setIsSuggesting(false);
    }
  }, []);

  const checkNow = useCallback(async () => {
    setIsChecking(true);
    setLoadError(undefined);
    try {
      void refreshSuggestions();
      const fresh = await runCheck(API(), 'manual');
      setReport(fresh);
      await kvPut(API(), KV.report, fresh).catch(() => undefined);
      return fresh;
    } catch (err) {
      setLoadError((err as Error).message);
      return undefined;
    } finally {
      setIsChecking(false);
    }
  }, [refreshSuggestions]);

  // Suggestions are read-only and cached for a day; recompute when missing or stale.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const stored = await kvGet<SuggestionReport>(API(), KV.suggestions).catch(() => undefined);
      if (cancelled) return;
      if (stored) setSuggestions(stored);
      // Older cached suggestions lack per-group info, which the group picker filters on.
      const outdated = (stored?.packs ?? []).some((s) => !Array.isArray(s.groups));
      if (!stored || outdated || Date.now() - stored.generatedAt > 24 * 60 * 60 * 1000) await refreshSuggestions();
    })();
    return () => {
      cancelled = true;
    };
  }, [refreshSuggestions]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const stored = await kvGet<CheckReport>(API(), KV.report);
        if (cancelled) return;
        if (stored) {
          setReport(stored);
        } else {
          // First run: nothing stored yet, so run a read-only check right away.
          setIsChecking(true);
          try {
            const fresh = await runCheck(API(), 'manual');
            if (!cancelled) setReport(fresh);
            await kvPut(API(), KV.report, fresh).catch(() => undefined);
          } finally {
            setIsChecking(false);
          }
        }
      } catch (err) {
        if (!cancelled) setLoadError((err as Error).message);
      } finally {
        if (!cancelled) setIsLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const upgrade = useCallback(async (item: UpdateItem) => {
    await upgradeItem(API(), item);
    const base = reportRef.current;
    if (!base) return;
    const next: CheckReport = {
      ...base,
      packs: base.packs.filter((p) => p.id !== item.id),
      allPacks: (base.allPacks ?? []).map((p) =>
        p.packId === item.itemId && p.group === item.group
          ? { ...p, version: item.latestVersion, latestVersion: undefined, marketplaceSource: undefined, installedFrom: 'marketplace' as const }
          : p,
      ),
    };
    reportRef.current = next;
    setReport(next);
    await kvPut(API(), KV.report, next).catch(() => undefined);
  }, []);

  const value = useMemo(
    () => ({ report, isLoading, isChecking, loadError, checkNow, upgrade, suggestions, isSuggesting, refreshSuggestions }),
    [report, isLoading, isChecking, loadError, checkNow, upgrade, suggestions, isSuggesting, refreshSuggestions],
  );
  return <ReportContext.Provider value={value}>{children}</ReportContext.Provider>;
}
