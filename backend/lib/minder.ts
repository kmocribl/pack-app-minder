// Shared update-check logic. Imported by the backend endpoint (bundled by `apps build`) and by
// the frontend (bundled by Vite), so it must stay free of DOM- or Node-specific APIs.
//
// Every Cribl API helper takes `apiBase`: the frontend passes `window.CRIBL_API_URL`, the backend
// passes `/api/v1`. The Cribl Marketplace catalog is read with an absolute URL, routed through the
// app proxy declared in config/proxies.yml. Notifications go through Cribl itself (see notify.ts).

export const MARKETPLACE_ORIGIN = 'https://marketplace.cribl.io';

/** KV store keys (app-scoped). */
export const KV = {
  report: 'report/latest',
  settings: 'settings',
  /** Outcome of the last daily notification hand-off to Cribl. */
  lastNotify: 'notify/last',
  suggestions: 'suggestions/latest',
  /** Per-user UI preferences: `prefs/<userId>`. */
  prefs: (userId: string) => `prefs/${userId.replace(/[^A-Za-z0-9_.@-]/g, '_')}`,
} as const;

/** Default cron for the daily check — matches config/schedules.yml at install time. */
export const DAILY_CRON = '45 11 * * *';

/** Build a daily UTC cron from settings. */
export function localToUtc(hour: number, minute: number, tz: string): { hour: number; minute: number } {
  const ref = new Date();
  const local = new Date(ref.toLocaleString('en-US', { timeZone: tz }));
  const utc = new Date(ref.toLocaleString('en-US', { timeZone: 'UTC' }));
  const offsetMs = utc.getTime() - local.getTime();
  const totalMin = hour * 60 + minute + Math.round(offsetMs / 60000);
  const wrapped = ((totalMin % 1440) + 1440) % 1440;
  return { hour: Math.floor(wrapped / 60), minute: wrapped % 60 };
}

export function checkCron(settings: { checkMinute: number; checkHour: number; checkTz: string }): string {
  const utc = localToUtc(settings.checkHour, settings.checkMinute, settings.checkTz);
  return `${utc.minute} ${utc.hour} * * *`;
}

/** Only packs: Cribl doesn't let apps declare `/apps` permissions, so apps can't be checked. */
export type ItemKind = 'pack';

export type UpdateItem = {
  /** Unique row id: `pack:<group>:<packId>`. */
  id: string;
  kind: ItemKind;
  /** Pack id as installed. */
  itemId: string;
  /** Worker Group / Fleet id. */
  group?: string;
  name: string;
  currentVersion: string;
  latestVersion: string;
  /** Marketplace download URL for the latest version — passed as `source` to the upgrade PATCH. */
  source: string;
  byCribl: boolean;
  /** Products the Marketplace entry supports (stream, edge, search, lake). */
  products?: string[];
  /** How the pack was originally installed. */
  installedFrom?: InstallSource;
  /** Whether at least one of the pack's pipelines is referenced in a route. */
  inUse?: boolean;
};

export type InstallSource = 'marketplace' | 'git' | 'other';

/** An installed pack in a specific group, whether or not it has an update. */
export interface InstalledPackInfo {
  /** Pack id as installed. */
  packId: string;
  /** Canonical Marketplace name (extracted from the source URL, or packId as fallback). */
  catalogName: string;
  name: string;
  version: string;
  group: string;
  /** How the pack was installed. */
  installedFrom: InstallSource;
  /** Whether at least one of the pack's pipelines is referenced in a route. */
  inUse?: boolean;
  /** Newer version available in the Marketplace, if any. */
  latestVersion?: string;
  /** Marketplace download URL for the latest version, when one exists. */
  marketplaceSource?: string;
}

export interface CheckReport {
  checkedAt: number;
  trigger: 'schedule' | 'manual';
  packs: UpdateItem[];
  /** Every installed pack across all groups, for the Pack Locator page. */
  allPacks: InstalledPackInfo[];
  installedPacks: number;
  /** Installed pack count per Worker Group / Fleet. */
  installedPacksByGroup?: Record<string, number>;
  groupsChecked: string[];
  /** Every Worker Group / Fleet found, with names, so the UI can label packs. */
  groups?: GroupInfo[];
  errors: string[];
}

/** A Cribl Notification Target chosen for the daily report. */
export interface NotifyTarget {
  id: string;
  /** Cribl target type, e.g. smtp, slack, webhook, pager_duty, sns, bulletin_message. */
  type: string;
  /** Recipients, for email targets only. Comma-separated. */
  to?: string;
}

export interface Settings {
  notificationsEnabled: boolean;
  targets: NotifyTarget[];
  /** URL of this app in Cribl, used for the link in notifications. */
  appUrl: string;
  sendWhenUpToDate: boolean;
  frequency: EmailFrequency;
  /** Hour of day to send the report (0–23). */
  sendHour: number;
  /** IANA timezone for the send time, e.g. "America/New_York". */
  sendTz: string;
  /** Hour of day (local, 0–23) for the daily check. */
  checkHour: number;
  /** Minute (local, 0–59) for the daily check. */
  checkMinute: number;
  /** IANA timezone for the daily check, e.g. "America/New_York". */
  checkTz: string;
}

export type EmailFrequency = 'daily' | 'weekly' | 'monthly';
export const EMAIL_FREQUENCIES: EmailFrequency[] = ['daily', 'weekly', 'monthly'];

/** Outcome of handing the daily report to Cribl (written to the reports dataset). */
export interface NotifyResult {
  at: number;
  ok: boolean;
  message: string;
}

export const DEFAULT_SETTINGS: Settings = {
  notificationsEnabled: false,
  targets: [],
  appUrl: '',
  sendWhenUpToDate: false,
  frequency: 'daily',
  sendHour: 8,
  sendTz: 'America/New_York',
  checkHour: 6,
  checkMinute: 45,
  checkTz: 'America/New_York',
};

interface CatalogEntry {
  name: string;
  version: string;
  displayName?: string;
  description?: string;
  Key: string;
  byCribl?: boolean;
  date?: number;
  tags?: Record<string, string[] | undefined>;
  assets?: { productTypes?: string[] };
}

interface InstalledPack {
  id: string;
  version?: string;
  displayName?: string;
  source?: string;
  disabled?: boolean;
}

interface RouteEntry {
  id?: string;
  pipeline?: string;
  disabled?: boolean;
}

// ---------------------------------------------------------------------------------------------
// HTTP helpers

export class HttpError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export async function errorMessage(res: Response): Promise<string> {
  const text = await res.text().catch(() => '');
  try {
    const parsed = JSON.parse(text) as { message?: string; error?: string };
    if (parsed.message || parsed.error) return `${res.status}: ${parsed.message ?? parsed.error}`;
  } catch {
    /* not JSON */
  }
  return `${res.status}: ${text.slice(0, 300) || res.statusText}`;
}

export async function getJson<T>(url: string): Promise<T> {
  const res = await fetch(url, { headers: { accept: 'application/json' } });
  if (!res.ok) throw new HttpError(res.status, await errorMessage(res));
  return (await res.json()) as T;
}

export async function sendJson<T>(url: string, method: string, body: unknown): Promise<T> {
  const res = await fetch(url, {
    method,
    headers: { 'content-type': 'application/json', accept: 'application/json' },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new HttpError(res.status, await errorMessage(res));
  const text = await res.text();
  return (text ? JSON.parse(text) : undefined) as T;
}

export function itemsOf<T>(payload: unknown): T[] {
  if (Array.isArray(payload)) return payload as T[];
  const items = (payload as { items?: unknown } | null)?.items;
  return Array.isArray(items) ? (items as T[]) : [];
}

// ---------------------------------------------------------------------------------------------
// KV store

export async function kvGet<T>(apiBase: string, key: string): Promise<T | undefined> {
  const res = await fetch(`${apiBase}/kvstore/${key}`);
  if (res.status === 404) return undefined;
  if (!res.ok) throw new HttpError(res.status, await errorMessage(res));
  const text = await res.text();
  if (!text) return undefined;
  try {
    return JSON.parse(text) as T;
  } catch {
    return undefined;
  }
}

export async function kvPut(apiBase: string, key: string, value: unknown, encrypted = false): Promise<void> {
  const res = await fetch(`${apiBase}/kvstore/${key}${encrypted ? '?encrypted=true' : ''}`, {
    method: 'PUT',
    headers: { 'content-type': 'text/plain' },
    body: typeof value === 'string' ? value : JSON.stringify(value),
  });
  if (!res.ok) throw new HttpError(res.status, await errorMessage(res));
}

export async function loadSettings(apiBase: string): Promise<Settings> {
  const stored = await kvGet<Partial<Settings>>(apiBase, KV.settings);
  // Settings saved by the SendGrid version have other fields; only the current ones are kept.
  return {
    notificationsEnabled: stored?.notificationsEnabled ?? DEFAULT_SETTINGS.notificationsEnabled,
    targets: Array.isArray(stored?.targets) ? stored.targets : DEFAULT_SETTINGS.targets,
    appUrl: stored?.appUrl ?? DEFAULT_SETTINGS.appUrl,
    sendWhenUpToDate: stored?.sendWhenUpToDate ?? DEFAULT_SETTINGS.sendWhenUpToDate,
    frequency: EMAIL_FREQUENCIES.includes(stored?.frequency as EmailFrequency)
      ? (stored!.frequency as EmailFrequency)
      : DEFAULT_SETTINGS.frequency,
    sendHour: typeof stored?.sendHour === 'number' && stored.sendHour >= 0 && stored.sendHour <= 23
      ? stored.sendHour
      : DEFAULT_SETTINGS.sendHour,
    sendTz: stored?.sendTz ?? DEFAULT_SETTINGS.sendTz,
    checkHour: typeof stored?.checkHour === 'number' && stored.checkHour >= 0 && stored.checkHour <= 23
      ? stored.checkHour
      : DEFAULT_SETTINGS.checkHour,
    checkMinute: typeof stored?.checkMinute === 'number' && stored.checkMinute >= 0 && stored.checkMinute <= 59
      ? stored.checkMinute
      : DEFAULT_SETTINGS.checkMinute,
    checkTz: stored?.checkTz ?? DEFAULT_SETTINGS.checkTz,
  };
}

// ---------------------------------------------------------------------------------------------
// Versions

/** Compares two semver-ish strings. Returns >0 when `a` is newer than `b`. */
export function compareVersions(a: string, b: string): number {
  const parse = (v: string) => {
    const [core, pre] = v.trim().replace(/^v/i, '').split(/-(.*)/s, 2);
    return { nums: core.split('.').map((n) => parseInt(n, 10) || 0), pre: pre ?? '' };
  };
  const pa = parse(a);
  const pb = parse(b);
  for (let i = 0; i < Math.max(pa.nums.length, pb.nums.length); i++) {
    const diff = (pa.nums[i] ?? 0) - (pb.nums[i] ?? 0);
    if (diff !== 0) return diff;
  }
  // A release outranks its pre-releases (1.0.0 > 1.0.0-beta).
  if (pa.pre === pb.pre) return 0;
  if (!pa.pre) return 1;
  if (!pb.pre) return -1;
  return pa.pre.localeCompare(pb.pre, undefined, { numeric: true });
}

// ---------------------------------------------------------------------------------------------
// Catalog + inventory

async function fetchCatalog(kind: ItemKind): Promise<Map<string, CatalogEntry>> {
  const payload = await getJson<unknown>(`${MARKETPLACE_ORIGIN}/api/v1/${kind}s/dispensary`);
  const map = new Map<string, CatalogEntry>();
  for (const entry of itemsOf<CatalogEntry>(payload)) {
    if (!entry?.name || !entry.version || !entry.Key) continue;
    const existing = map.get(entry.name);
    if (!existing || compareVersions(entry.version, existing.version) > 0) map.set(entry.name, entry);
  }
  return map;
}

export function installSource(source: string | undefined): InstallSource {
  if (source?.startsWith('git+')) return 'git';
  if (source?.match(/^https?:\/\/[a-z0-9.-]*cribl\.io\/dl\//i)) return 'marketplace';
  return 'other';
}

/**
 * Resolves the Marketplace catalog name for an installed item. Items installed from the
 * Marketplace carry a download URL such as `https://marketplace.cribl.io/dl/<name>/<ver>/...`;
 * otherwise fall back to the installed id, which matches the catalog name by default.
 */
function catalogName(id: string, source: string | undefined): string | undefined {
  if (source?.startsWith('git+')) return undefined; // Git-sourced items do not upgrade from the Marketplace.
  const match = source?.match(/^https?:\/\/[a-z0-9.-]*cribl\.io\/dl\/([^/]+)\//i);
  return match?.[1] ?? id;
}

/** Like catalogName but always attempts a lookup, even for git-sourced packs. */
function catalogNameForLocator(id: string, source: string | undefined): string {
  const match = source?.match(/^https?:\/\/[a-z0-9.-]*cribl\.io\/dl\/([^/]+)\//i);
  return match?.[1] ?? id;
}

function toUpdate(
  kind: ItemKind,
  installed: { id: string; version?: string; displayName?: string; source?: string },
  catalog: Map<string, CatalogEntry>,
  group?: string,
): UpdateItem | undefined {
  if (!installed.version) return undefined;
  const name = catalogName(installed.id, installed.source);
  const entry = name ? catalog.get(name) : undefined;
  if (!entry || compareVersions(entry.version, installed.version) <= 0) return undefined;
  return {
    id: `${kind}:${group}:${installed.id}`,
    kind,
    itemId: installed.id,
    group,
    name: installed.displayName || entry.displayName || installed.id,
    currentVersion: installed.version,
    latestVersion: entry.version,
    source: `${MARKETPLACE_ORIGIN}/${entry.Key.replace(/^\//, '')}`,
    byCribl: Boolean(entry.byCribl),
    products: entry.tags?.product ?? entry.assets?.productTypes,
  };
}

export interface GroupInfo {
  id: string;
  name?: string;
  product: Product;
}

/** Worker Groups, Edge Fleets, and the Search group, for the group picker. */
type RawGroup = { id?: string; name?: string; type?: string; isFleet?: boolean; isSearch?: boolean };

/** Group types that don't host packs, Sources, or Destinations this app works with. */
const SKIPPED_GROUP_TYPES = new Set(['outpost', 'lake_access', 'stream_ai']);

function productOfGroup(g: RawGroup & { id: string }): Product {
  if (g.type === 'search' || g.type === 'local_search' || g.isSearch || g.id === 'default_search') return 'search';
  if (g.type === 'edge' || g.isFleet) return 'edge';
  return 'stream';
}

/**
 * Lists every Worker Group and Edge Fleet, plus the Search group. Some Leaders return only
 * Stream groups from an unfiltered `/master/groups`, so Stream and Edge are also asked for
 * explicitly and the results merged. Throws only when every request fails.
 */
export async function listGroups(apiBase: string): Promise<GroupInfo[]> {
  const urls = [`${apiBase}/master/groups`, `${apiBase}/master/groups?product=stream`, `${apiBase}/master/groups?product=edge`];
  const results = await Promise.allSettled(urls.map((u) => getJson<unknown>(u)));
  if (results.every((r) => r.status === 'rejected')) throw (results[0] as PromiseRejectedResult).reason;

  const byId = new Map<string, GroupInfo>();
  results.forEach((r, i) => {
    if (r.status !== 'fulfilled') return;
    for (const g of itemsOf<RawGroup>(r.value)) {
      if (!g?.id || (g.type && SKIPPED_GROUP_TYPES.has(g.type))) continue;
      // The ?product=edge request only returns Fleets, even when the entry omits isFleet,
      // so it overrides what the unfiltered list said about the same group.
      const product = i === 2 && !g.type ? 'edge' : productOfGroup(g as RawGroup & { id: string });
      const existing = byId.get(g.id);
      if (existing) {
        if (i === 2) existing.product = product;
        existing.name ??= g.name;
        continue;
      }
      byId.set(g.id, { id: g.id, name: g.name, product });
    }
  });
  if (!byId.has('default_search')) byId.set('default_search', { id: 'default_search', product: 'search' });
  const order: Product[] = ['stream', 'edge', 'search', 'lake'];
  return [...byId.values()].sort(
    (a, b) => order.indexOf(a.product) - order.indexOf(b.product) || (a.name ?? a.id).localeCompare(b.name ?? b.id),
  );
}

/** Runs a full check against the Cribl Marketplace. Never throws for partial failures. */
export async function runCheck(apiBase: string, trigger: CheckReport['trigger']): Promise<CheckReport> {
  const report: CheckReport = {
    checkedAt: Date.now(),
    trigger,
    packs: [],
    allPacks: [],
    installedPacks: 0,
    installedPacksByGroup: {},
    groupsChecked: [],
    errors: [],
  };

  const packCatalog = await fetchCatalog('pack').catch((err: Error) => {
    report.errors.push(`Could not read the Cribl Marketplace pack catalog (${err.message}).`);
    return undefined;
  });

  if (packCatalog) {
    let groups: GroupInfo[] = [{ id: 'default_search', product: 'search' }];
    try {
      groups = await listGroups(apiBase);
    } catch (err) {
      report.errors.push(`Could not list Worker Groups and Fleets (${(err as Error).message}).`);
    }
    report.groups = groups;
    for (const gid of groups.map((g) => g.id)) {
      try {
        const base = `${apiBase}/m/${encodeURIComponent(gid)}`;
        const [packs, routesData] = await Promise.all([
          getJson<unknown>(`${base}/packs`).then(itemsOf<InstalledPack>),
          getJson<unknown>(`${base}/routes`)
            .then((data) => {
              const routeTables = itemsOf<{ routes?: RouteEntry[] }>(data);
              const entries: RouteEntry[] = [];
              for (const t of routeTables) if (t.routes) entries.push(...t.routes);
              return entries;
            })
            .catch(() => [] as RouteEntry[]),
        ]);

        // Build a set of installed pack IDs so we can recognize direct pack references in routes.
        const installedPackIds = new Set(packs.map((p) => p.id));

        // Collect all pack IDs referenced in non-disabled routes.
        // Routes reference packs in three formats:
        //   "pack:packId"              — direct pack reference (the pack's own routes handle the data)
        //   "packId:pipelineName"      — specific pipeline within a pack
        //   "packId"                   — bare pack ID (rare)
        const packsInRoutes = new Set<string>();
        for (const route of routesData) {
          if (route.disabled) continue;
          const ref = route.pipeline;
          if (!ref) continue;
          if (ref.startsWith('pack:')) {
            const packId = ref.slice(5);
            if (installedPackIds.has(packId)) packsInRoutes.add(packId);
          } else if (installedPackIds.has(ref)) {
            packsInRoutes.add(ref);
          } else {
            const colonIdx = ref.lastIndexOf(':');
            if (colonIdx > 0) {
              const packId = ref.slice(0, colonIdx);
              if (installedPackIds.has(packId)) packsInRoutes.add(packId);
            }
          }
        }

        report.groupsChecked.push(gid);
        report.installedPacks += packs.length;
        report.installedPacksByGroup![gid] = packs.length;
        for (const pack of packs) {
          const from = installSource(pack.source);
          const inUse = packsInRoutes.has(pack.id);
          const update = toUpdate('pack', pack, packCatalog, gid);
          if (update) {
            update.installedFrom = from;
            update.inUse = inUse;
            report.packs.push(update);
          } else if (from !== 'marketplace' && pack.version) {
            const locatorName = catalogNameForLocator(pack.id, pack.source);
            const catEntry = packCatalog.get(locatorName);
            if (catEntry) {
              report.packs.push({
                id: `pack:${gid}:${pack.id}`,
                kind: 'pack',
                itemId: pack.id,
                group: gid,
                name: pack.displayName || catEntry.displayName || pack.id,
                currentVersion: pack.version,
                latestVersion: catEntry.version,
                source: `${MARKETPLACE_ORIGIN}/${catEntry.Key.replace(/^\//, '')}`,
                byCribl: Boolean(catEntry.byCribl),
                products: catEntry.tags?.product ?? catEntry.assets?.productTypes,
                installedFrom: from,
                inUse,
              });
            }
          }
          const locatorName = catalogNameForLocator(pack.id, pack.source);
          const catEntry = packCatalog.get(locatorName);
          const hasNewer = !!(catEntry && pack.version && compareVersions(catEntry.version, pack.version) > 0);
          report.allPacks.push({
            packId: pack.id,
            catalogName: locatorName,
            name: pack.displayName || catEntry?.displayName || pack.id,
            version: pack.version ?? 'unknown',
            group: gid,
            installedFrom: from,
            inUse,
            latestVersion: hasNewer ? catEntry!.version : undefined,
            marketplaceSource: hasNewer ? `${MARKETPLACE_ORIGIN}/${catEntry!.Key.replace(/^\//, '')}` : undefined,
          });
        }
      } catch (err) {
        // Some groups (e.g. Outposts) don't host packs, and the Search group is probed
        // speculatively, so "not found / not supported" is not worth reporting.
        const status = (err as HttpError).status;
        if (status === 400 || status === 404 || (gid === 'default_search' && status === 403)) continue;
        report.errors.push(`Could not list packs in ${gid} (${(err as Error).message}).`);
      }
    }
  }

  const byName = (a: UpdateItem, b: UpdateItem) =>
    a.name.localeCompare(b.name) || (a.group ?? '').localeCompare(b.group ?? '');
  report.packs.sort(byName);
  report.allPacks.sort((a, b) => a.name.localeCompare(b.name) || a.group.localeCompare(b.group));
  return report;
}

// ---------------------------------------------------------------------------------------------
// Upgrades — the same API calls the Cribl UI makes from the ⋯ > Upgrade menu.

export async function upgradeItem(apiBase: string, item: UpdateItem): Promise<void> {
  await sendJson(
    `${apiBase}/m/${encodeURIComponent(item.group ?? '')}/packs/${encodeURIComponent(item.itemId)}`,
    'PATCH',
    { source: item.source },
  );
}

export async function installPack(apiBase: string, groupId: string, source: string): Promise<void> {
  await sendJson(`${apiBase}/m/${encodeURIComponent(groupId)}/packs`, 'POST', { source });
}

const SCHEDULE_ID = 'daily-check';

export async function updateCheckSchedule(apiBase: string, cronSchedule: string): Promise<void> {
  await sendJson(`${apiBase}/backend-schedules/${SCHEDULE_ID}`, 'PATCH', { endpoint: SCHEDULE_ID, cronSchedule });
}

// ---------------------------------------------------------------------------------------------
// Labels and recipients

export function parseRecipients(raw: string): string[] {
  return raw
    .split(/[\s,;]+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

export function isValidEmail(value: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

export function joinUrl(base: string, path: string): string {
  return `${base.replace(/\/+$/, '')}${path}`;
}

const GROUP_KIND_LABELS: Record<Product, string> = { stream: 'Worker Group', edge: 'Fleet', search: 'Search', lake: 'Lake' };

/** "Worker Group: Name" or "Fleet: Name" for a group id. */
export function groupLabel(id: string, groups: GroupInfo[] = []): string {
  const g = groups.find((x) => x.id === id);
  const product: Product = g?.product ?? (id === 'default_search' ? 'search' : 'stream');
  return `${GROUP_KIND_LABELS[product]}: ${g?.name || id}`;
}

// ---------------------------------------------------------------------------------------------
// Suggestions — Marketplace packs that match the org's configured Sources,
// Destinations, and datasets. The catalog has no explicit "works with" field, so matching is
// keyword based: each configured item yields vendor/technology keywords (from its type, id, and
// description), which are scored against each catalog entry's name, tags, and description.

export type Product = 'stream' | 'edge' | 'search' | 'lake';

export type Suggestion = {
  id: string;
  kind: ItemKind;
  catalogName: string;
  name: string;
  description: string;
  version: string;
  byCribl: boolean;
  score: number;
  /** Marketplace download URL — passed as `source` to the install POST. */
  source: string;
  /** Products this pack supports (stream, edge, search). */
  products?: string[];
  /** Matched keywords, e.g. "Palo Alto". */
  matched: string[];
  /** Human-readable configured items that triggered the match. */
  reasons: string[];
  /** Group of the strongest matching Source/Destination (packs only). */
  group?: string;
  /** Every Worker Group / Fleet whose configured items matched. */
  groups: string[];
};

export interface SuggestionReport {
  generatedAt: number;
  packs: Suggestion[];
  /** Configured Sources, Destinations, and datasets considered. */
  configsScanned: number;
  errors: string[];
}

interface Signal {
  /** e.g. `Source "in_pan" (Syslog) in default`. */
  label: string;
  product: Product;
  group?: string;
  /** Concept (e.g. "palo alto") → catalog phrases that express it, and how much a match counts. */
  concepts: Map<string, Concept>;
}

interface Concept {
  phrases: string[];
  weight: number;
}

const MAX_SUGGESTIONS = 6;
const MIN_SCORE = 3;
const SPECIFIC = 3;
const GENERIC = 1;

/** Words that say nothing about the data's vendor or technology. */
const STOPWORDS = new Set(
  (
    'in out input inputs output outputs src source sources dest destination destinations default cribl criblmetrics ' +
    'http https hec tcp udp raw collection collector collectors data logs log events event test testing dev prod main ' +
    'new my the and for to from via api rest webhook push pull internal devnull router expression filesystem file files ' +
    'spool disk exec datagen system state metrics metric mgmt service services msg trace traces amqp lb ha local remote ' +
    'stream edge search lake dataset datasets provider json csv format v1 v2 sink forwarder agent server client ' +
    'storage object bucket http_raw otlp grpc syslog_in traffic threat threats audit access activity alerts alert ' +
    'monitoring analytics events_to logging cloud_logs'
  ).split(' '),
);

/** Built-in or plumbing Source/Destination types that never imply a pack. */
const IGNORED_TYPES = new Set([
  'cribl', 'cribl_http', 'cribl_tcp', 'criblmetrics', 'datagen', 'devnull', 'default', 'router', 'expression',
  'disk_spool', 'file_out_dev', 'secret', 'cribl_lake_http', 'local_search_storage', 'cribl_search_engine',
  'customer_metrics_storage', 'exec',
]);

/** Low-signal technologies: they match many catalog entries, so they only count a little. */
const GENERIC_TERMS = new Set([
  'syslog', 'windows', 'aws', 'azure', 'gcp', 'google', 'microsoft', 'linux', 'json', 's3', 'kafka', 'network',
  'security', 'cloud', 'otel', 'opentelemetry', 'prometheus', 'firewall', 'identity',
]);

/** Token → phrases as they appear in catalog text. Unlisted tokens match themselves. */
const ALIASES: Record<string, string[]> = {
  palo: ['palo alto', 'paloalto', 'pan os', 'panos'],
  paloalto: ['palo alto', 'paloalto', 'pan os', 'panos'],
  pan: ['palo alto', 'paloalto', 'pan os', 'panos'],
  panos: ['palo alto', 'paloalto', 'pan os', 'panos'],
  alto: [],
  crowdstrike: ['crowdstrike', 'falcon'],
  falcon: ['crowdstrike', 'falcon'],
  office365: ['office 365', 'office365', 'o365', 'microsoft 365', 'm365'],
  o365: ['office 365', 'office365', 'o365', 'microsoft 365', 'm365'],
  m365: ['office 365', 'office365', 'o365', 'microsoft 365', 'm365'],
  wef: ['windows'],
  win: ['windows'],
  winevent: ['windows'],
  windows: ['windows'],
  kube: ['kubernetes', 'k8s'],
  k8s: ['kubernetes', 'k8s'],
  kubernetes: ['kubernetes', 'k8s'],
  open_telemetry: ['opentelemetry', 'otel', 'open telemetry'],
  otel: ['opentelemetry', 'otel', 'open telemetry'],
  netflow: ['netflow', 'ipfix', 'sflow'],
  ipfix: ['netflow', 'ipfix'],
  sflow: ['netflow', 'sflow'],
  chronicle: ['chronicle', 'secops'],
  secops: ['chronicle', 'secops'],
  fortigate: ['fortinet', 'fortigate'],
  fortinet: ['fortinet', 'fortigate'],
  fortisiem: ['fortinet', 'fortisiem'],
  f5: ['f5', 'big ip', 'bigip'],
  bigip: ['f5', 'big ip', 'bigip'],
  big: [],
  ip: [],
  esxi: ['vmware', 'esxi', 'vcenter'],
  vcenter: ['vmware', 'esxi', 'vcenter'],
  vmware: ['vmware', 'esxi', 'vcenter'],
  sentinelone: ['sentinelone', 'sentinel one'],
  sentinel: ['sentinel'],
  elastic: ['elastic', 'elasticsearch'],
  elasticsearch: ['elastic', 'elasticsearch'],
  elastic_cloud: ['elastic', 'elasticsearch'],
  splunk: ['splunk'],
  splunk_hec: ['splunk'],
  splunk_lb: ['splunk'],
  splunk_search: ['splunk'],
  eventhub: ['azure', 'event hub', 'eventhub'],
  azure_logs: ['azure'],
  cloudtrail: ['cloudtrail', 'aws'],
  guardduty: ['guardduty', 'aws'],
  vpc: ['vpc flow', 'aws'],
  firehose: ['aws', 'firehose'],
  cloudwatch: ['aws', 'cloudwatch'],
  lambda: ['lambda', 'serverless'],
  sumo: ['sumo logic', 'sumologic'],
  sumo_logic: ['sumo logic', 'sumologic'],
  newrelic: ['new relic', 'newrelic'],
  servicenow: ['servicenow'],
  service_now: ['servicenow'],
  google_chronicle: ['chronicle', 'secops'],
  xsiam: ['xsiam', 'cortex'],
  zscaler: ['zscaler'],
  netskope: ['netskope'],
  okta: ['okta'],
  mysql: ['database', 'mysql'],
  postgres: ['database', 'postgres', 'postgresql'],
  postgresql: ['database', 'postgres', 'postgresql'],
  oracle: ['oracle'],
  mssql: ['database', 'sql server'],
  database: ['database'],
  db: ['database'],
  llm: ['llm', 'ai'],
  openai: ['openai', 'llm'],
  anthropic: ['anthropic', 'claude', 'llm'],
  litellm: ['litellm', 'llm'],
  bedrock: ['bedrock', 'llm'],
  gpu: ['gpu'],
  nvidia: ['nvidia', 'gpu'],
  uf: ['universal forwarder'],
  dns: ['dns'],
  dhcp: ['dhcp'],
};

function normalize(text: string): string {
  return ` ${text
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()} `;
}

/** Generic-sounding Source types that still identify the data precisely. */
const SPECIFIC_TYPES = new Set(['win_event_logs', 'wef', 'windows_metrics', 'kube_logs', 'kube_events', 'kube_metrics', 'netflow', 'open_telemetry']);

/** Destination products. A catalog item named for one is only useful if the org sends data there. */
const DESTINATION_VENDORS = [
  'elastic', 'splunk', 'sentinel', 'chronicle', 'secops', 'exabeam', 'datadog', 'sumo logic', 'new relic', 'dynatrace',
  'securonix', 'xsiam', 'qradar', 'snowflake', 'databricks', 'honeycomb', 'signalfx', 'wavefront', 'influxdb', 'fortisiem',
  'logscale', 'humio', 'bigquery', 'google secops', 'sumologic', 'newrelic',
];

function conceptsFor(type: string, id: string, description: string, vocab: Set<string>): Map<string, Concept> {
  const concepts = new Map<string, Concept>();
  const add = (token: string, forceSpecific: boolean) => {
    const phrases = ALIASES[token] ?? [token];
    if (phrases.length === 0) return;
    const key = phrases[0];
    const generic = !forceSpecific && phrases.some((ph) => GENERIC_TERMS.has(ph) || GENERIC_TERMS.has(ph.replace(/ /g, '')));
    const weight = generic ? GENERIC : SPECIFIC;
    const existing = concepts.get(key);
    if (!existing || existing.weight < weight) concepts.set(key, { phrases, weight });
  };
  const tokensOf = (text: string) =>
    normalize(text)
      .trim()
      .split(' ')
      .filter((t) => t.length >= 2 && !/^\d+$/.test(t) && !STOPWORDS.has(t));

  // The type is the strongest signal: a vendor-specific type (e.g. `crowdstrike`) names the data outright.
  if (type) {
    if (ALIASES[type]) add(type, SPECIFIC_TYPES.has(type));
    for (const t of tokensOf(type)) if (ALIASES[t] || t.length >= 3) add(t, SPECIFIC_TYPES.has(type));
  }
  // Ids are free text, so only words the Marketplace itself uses as technology tags count
  // (`pan_firewall` → Palo Alto, but `traffic` or `prod` don't).
  for (const t of tokensOf(id)) if (ALIASES[t] || vocab.has(t)) add(t, false);
  // Descriptions are noisy prose, so only known vendor/technology words count.
  for (const t of tokensOf(description)) if (ALIASES[t] || GENERIC_TERMS.has(t)) add(t, false);
  return concepts;
}


function humanType(type: string): string {
  return type.replace(/_/g, ' ');
}

async function collectSignals(
  apiBase: string,
  errors: string[],
  vocab: Set<string>,
): Promise<{ signals: Signal[]; installedPacks: Set<string>; products: Set<Product>; scanned: number }> {
  const signals: Signal[] = [];
  const installedPacks = new Set<string>();
  const products = new Set<Product>();
  let scanned = 0;

  let groups: GroupInfo[] = [{ id: 'default_search', product: 'search' }];
  try {
    groups = await listGroups(apiBase);
  } catch (err) {
    errors.push(`Could not list Worker Groups and Fleets (${(err as Error).message}).`);
  }

  const tolerable = (err: unknown) => [400, 403, 404].includes((err as HttpError).status);

  for (const g of groups) {
    const product = g.product;
    const base = `${apiBase}/m/${encodeURIComponent(g.id)}`;
    const [packs, inputs, outputs] = await Promise.all([
      getJson<unknown>(`${base}/packs`).then(itemsOf<InstalledPack>, () => []),
      product === 'search'
        ? Promise.resolve([])
        : getJson<unknown>(`${base}/system/inputs`).then(itemsOf<ConfigItem>, (err) => {
            if (!tolerable(err)) errors.push(`Could not list Sources in ${g.id} (${(err as Error).message}).`);
            return [];
          }),
      product === 'search'
        ? Promise.resolve([])
        : getJson<unknown>(`${base}/system/outputs`).then(itemsOf<ConfigItem>, (err) => {
            if (!tolerable(err)) errors.push(`Could not list Destinations in ${g.id} (${(err as Error).message}).`);
            return [];
          }),
    ]);
    for (const p of packs) {
      const name = catalogName(p.id, p.source);
      if (name) installedPacks.add(name);
      installedPacks.add(p.id);
    }
    if (product !== 'search' && (inputs.length || outputs.length)) products.add(product);
    for (const [kind, list] of [['Source', inputs], ['Destination', outputs]] as const) {
      for (const item of list) {
        if (!item?.id || !item.type || item.disabled || IGNORED_TYPES.has(item.type)) continue;
        scanned++;
        signals.push({
          label: `${kind} "${item.id}" (${humanType(item.type)}) in ${g.id}`,
          product,
          group: g.id,
          concepts: conceptsFor(item.type, item.id, item.description ?? '', vocab),
        });
      }
    }
  }

  // Cribl Search datasets and Cribl Lake datasets are data sources too.
  const datasetSources: [Product, string, string][] = [
    ['search', `${apiBase}/m/default_search/search/datasets`, 'Search dataset'],
    ['lake', `${apiBase}/products/lake/lakes/default/datasets`, 'Lake dataset'],
  ];
  for (const [product, url, kind] of datasetSources) {
    try {
      const datasets = itemsOf<ConfigItem & { provider?: string }>(await getJson<unknown>(url));
      if (datasets.length) products.add(product);
      for (const ds of datasets) {
        if (!ds?.id || ds.id.startsWith('cribl_') || ds.id === 'default_logs' || ds.id === 'default_metrics') continue;
        scanned++;
        const type = ds.type ?? ds.provider ?? '';
        signals.push({
          label: `${kind} "${ds.id}"${type ? ` (${humanType(type)})` : ''}`,
          product,
          group: product === 'search' ? 'default_search' : undefined,
          concepts: conceptsFor(IGNORED_TYPES.has(type) ? '' : type, ds.id, ds.description ?? '', vocab),
        });
      }
    } catch (err) {
      if (!tolerable(err)) errors.push(`Could not list ${kind}s (${(err as Error).message}).`);
    }
  }

  return { signals, installedPacks, products, scanned };
}

interface ConfigItem {
  id: string;
  type?: string;
  description?: string;
  disabled?: boolean;
}

function scoreEntries(
  kind: ItemKind,
  catalog: Map<string, CatalogEntry>,
  signals: Signal[],
  installed: Set<string>,
): Suggestion[] {
  const orgConcepts = new Set<string>();
  for (const sig of signals) for (const c of sig.concepts.values()) c.phrases.forEach((ph) => orgConcepts.add(ph));
  const results: Suggestion[] = [];
  for (const entry of catalog.values()) {
    if (installed.has(entry.name)) continue;
    const productsOk = new Set<string>(entry.assets?.productTypes ?? []);
    const title = normalize(
      `${entry.name} ${entry.displayName ?? ''} ${Object.entries(entry.tags ?? {})
        .filter(([k]) => k !== 'useCase' && k !== 'dataType' && k !== 'product')
        .flatMap(([, v]) => v ?? [])
        .join(' ')}`,
    );
    const body = normalize(entry.description ?? '');
    const named = normalize(`${entry.name} ${entry.displayName ?? ''}`);

    const conceptScores = new Map<string, number>();
    const signalScores = new Map<Signal, number>();
    const inName = new Set<string>();
    for (const signal of signals) {
      // A pack built for one product doesn't help data in another.
      if (productsOk.size && !productsOk.has(signal.product)) continue;
      let signalScore = 0;
      for (const [key, concept] of signal.concepts) {
        const inTitle = concept.phrases.some((ph) => title.includes(` ${ph} `));
        const inBody = !inTitle && concept.phrases.some((ph) => body.includes(` ${ph} `));
        const hit = inTitle ? concept.weight * 3 : inBody ? concept.weight : 0;
        if (!hit) continue;
        signalScore += hit;
        conceptScores.set(key, Math.max(conceptScores.get(key) ?? 0, hit));
      }
      if (signalScore) signalScores.set(signal, signalScore);
      for (const [key, concept] of signal.concepts) {
        if (conceptScores.has(key) && concept.phrases.some((ph) => named.includes(` ${ph} `))) inName.add(key);
      }
    }
    // Each concept counts once, so 50 syslog Sources don't outweigh one CrowdStrike Source. The
    // strongest match carries the score; others add a little, so a pack built for one of the org's
    // technologies beats a broad pack that merely mentions several of them.
    const hits = [...conceptScores.values()].sort((a, b) => b - a);
    let score = (hits[0] ?? 0) + hits.slice(1).reduce((a, b) => a + b, 0) * 0.25;
    // An item named for a specific technology the org uses ("Palo Alto Networks") is the best fit.
    const namedSpecific = [...inName].some((key) =>
      signals.some((sig) => (sig.concepts.get(key)?.weight ?? 0) >= SPECIFIC),
    );
    if (namedSpecific) score += SPECIFIC + 1;
    if (score < MIN_SCORE) continue;
    // Skip items named for a destination the org doesn't use (e.g. "Exabeam Pack for Palo Alto").
    if (DESTINATION_VENDORS.some((v) => title.includes(` ${v} `) && !orgConcepts.has(v))) continue;

    const matched = [...conceptScores.entries()]
      .sort((a, b) => Number(inName.has(b[0])) - Number(inName.has(a[0])) || b[1] - a[1])
      .map(([p]) => p);
    // Cite the configured items behind the lead technology first.
    const ranked = [...signalScores.entries()]
      .sort((a, b) => Number(b[0].concepts.has(matched[0])) - Number(a[0].concepts.has(matched[0])) || b[1] - a[1])
      .map(([sig]) => sig);
    results.push({
      id: `${kind}:${entry.name}`,
      kind,
      catalogName: entry.name,
      name: entry.displayName || entry.name,
      description: entry.description ?? '',
      version: entry.version,
      byCribl: Boolean(entry.byCribl),
      source: `${MARKETPLACE_ORIGIN}/${entry.Key.replace(/^\//, '')}`,
      products: entry.assets?.productTypes ?? entry.tags?.product ?? ['stream'],
      score: Math.round(score * 100) / 100,
      // Lead with the technology the item is named for (e.g. "Zscaler"), then by strength.
      matched,
      reasons: ranked.slice(0, 3).map((s) => s.label),
      group: ranked.find((s) => s.group)?.group,
      groups: [...new Set(ranked.map((sig) => sig.group).filter((g): g is string => !!g))],
    });
  }
  results.sort((a, b) => b.score - a.score || Number(b.byCribl) - Number(a.byCribl) || a.name.localeCompare(b.name));
  // Keep the list varied: one suggestion per lead technology, so a technology with many
  // near-identical packs doesn't crowd out the rest.
  const leads = new Set<string>();
  const picked: Suggestion[] = [];
  for (const r of results) {
    const lead = r.matched[0] ?? '';
    if (leads.has(lead)) continue;
    leads.add(lead);
    picked.push(r);
    if (picked.length === MAX_SUGGESTIONS) break;
  }
  return picked;
}

/** Suggests Marketplace packs that fit the org's configured data. Read-only. */
export async function runSuggestions(apiBase: string): Promise<SuggestionReport> {
  const errors: string[] = [];
  const packCatalog = await fetchCatalog('pack').catch((err: Error) => {
    errors.push(`Could not read the Cribl Marketplace pack catalog (${err.message}).`);
    return new Map<string, CatalogEntry>();
  });
  const vocab = new Set<string>();
  for (const entry of packCatalog.values()) {
    for (const tag of [...(entry.tags?.technology ?? []), ...(entry.tags?.streamtags ?? [])]) {
      for (const t of normalize(tag).trim().split(' ')) if (t.length >= 3 && !STOPWORDS.has(t) && !t.startsWith('mitre')) vocab.add(t);
    }
  }
  const { signals, installedPacks, scanned } = await collectSignals(apiBase, errors, vocab);

  return {
    generatedAt: Date.now(),
    packs: scoreEntries('pack', packCatalog, signals, installedPacks),
    configsScanned: scanned,
    errors,
  };
}
