import { createContext, useContext } from 'react';
import { groupLabel, type GroupInfo, type Product } from '../backend/lib/minder.ts';

export { groupLabel };

/** `ALL_GROUPS` or a Worker Group / Fleet id. */
export const ALL_GROUPS = '__all__';

export interface GroupState {
  groups: GroupInfo[];
  isLoading: boolean;
  /** Selected group id, or ALL_GROUPS. */
  selected: string;
  /** The selected group, when one is chosen. */
  selectedGroup?: GroupInfo;
  setSelected: (id: string) => void;
  /** Set when the Worker Group list could not be read. */
  loadError?: string;
}

export const GroupContext = createContext<GroupState | null>(null);

export function useGroup(): GroupState {
  const ctx = useContext(GroupContext);
  if (!ctx) throw new Error('useGroup must be used within GroupProvider');
  return ctx;
}

export const PRODUCT_LABELS: Record<Product, string> = {
  stream: 'Stream Worker Group',
  edge: 'Edge Fleet',
  search: 'Cribl Search',
  lake: 'Cribl Lake',
};

export const PRODUCT_NAMES: Record<Product, string> = {
  stream: 'Cribl Stream',
  edge: 'Cribl Edge',
  search: 'Cribl Search',
  lake: 'Cribl Lake',
};

/** Joins labels for several groups, e.g. "Worker Group: prod, Fleet: laptops". */
export function groupLabels(ids: string[], groups: GroupInfo[]): string {
  return ids.map((id) => groupLabel(id, groups)).join(', ');
}
