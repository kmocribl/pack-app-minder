import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { KV, kvGet, kvPut, listGroups, type GroupInfo } from '../backend/lib/minder.ts';
import { API, useReport } from './report';
import { ALL_GROUPS, GroupContext } from './group';

interface Prefs {
  group?: string;
}

/** Resolves a per-user KV key so each user keeps their own group choice. */
async function prefsKey(): Promise<string> {
  try {
    const user = await window.getCriblUser?.();
    if (user?.id) return KV.prefs(user.id);
  } catch {
    /* fall through */
  }
  return KV.prefs('shared');
}

export function GroupProvider({ children }: { children: ReactNode }) {
  const [groups, setGroups] = useState<GroupInfo[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [selected, setSelectedState] = useState<string>(ALL_GROUPS);
  const [loadError, setLoadError] = useState<string>();
  const { report } = useReport();

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const [list, prefs] = await Promise.all([
        listGroups(API()).catch((err: Error) => {
          setLoadError(err.message);
          return [] as GroupInfo[];
        }),
        prefsKey().then((key) => kvGet<Prefs>(API(), key)).catch(() => undefined),
      ]);
      if (cancelled) return;
      setGroups(list);
      // Ignore a saved group that no longer exists.
      if (prefs?.group && (prefs.group === ALL_GROUPS || !list.length || list.some((g) => g.id === prefs.group))) {
        setSelectedState(prefs.group);
      }
      setIsLoading(false);
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const setSelected = useCallback((id: string) => {
    setSelectedState(id);
    // A UI preference for this user only — saved quietly, no confirmation needed.
    void prefsKey()
      .then((key) => kvPut(API(), key, { group: id } satisfies Prefs))
      .catch(() => undefined);
  }, []);

  // If the live list can't be read, fall back to the groups the last check found.
  const reportGroups = report?.groups;
  const effectiveGroups = useMemo(() => (groups.length ? groups : (reportGroups ?? [])), [groups, reportGroups]);

  const value = useMemo(
    () => ({
      groups: effectiveGroups,
      loadError,
      isLoading,
      selected,
      selectedGroup: effectiveGroups.find((g) => g.id === selected),
      setSelected,
    }),
    [effectiveGroups, loadError, isLoading, selected, setSelected],
  );
  return <GroupContext.Provider value={value}>{children}</GroupContext.Provider>;
}
