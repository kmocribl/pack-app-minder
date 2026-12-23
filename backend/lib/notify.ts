// Report emails through Cribl's own Notification Targets, the same mechanism the Chunker app uses:
// each check is written as one event to a small Cribl Lake dataset, and a saved search in Cribl
// Search reads it on a schedule and fires the notification. The daily check runs shortly before
// 8:00 AM Eastern; the saved search runs at 8:00 AM daily, on Mondays, or on the 1st of the month,
// as chosen in Settings, and emails that morning's report.
//
// Unlike Chunker, which creates and later deletes a saved search per alert, this app keeps one saved
// search of its own. It's created or changed only when a user saves Settings and confirms, so
// nothing in Cribl is ever changed or deleted automatically. A check only writes its event.
//
// Shared by the frontend (Settings) and the backend (daily-check), like minder.ts.

import {
  HttpError,
  KV,
  getJson,
  groupLabel,
  itemsOf,
  joinUrl,
  kvPut,
  loadSettings,
  parseRecipients,
  sendJson,
  type CheckReport,
  type EmailFrequency,
  type NotifyResult,
  type NotifyTarget,
  type Settings,
} from './minder.ts';

export const SEARCH_GROUP = 'default_search';
export const REPORT_LAKE = 'default';
export const REPORT_DATASET = 'pack_app_minder_reports';
export const REPORT_RETENTION_DAYS = 30;
export const REPORT_SEARCH_ID = 'pack_app_minder_daily_report';

/**
 * The 5:00 PM saved search an earlier version created. Saving Settings offers to delete it (with
 * confirmation); the app never creates it again.
 */
export const LEGACY_PM_SEARCH_ID = `${REPORT_SEARCH_ID}_pm`;

export const FREQUENCY_LABELS: Record<EmailFrequency, string> = {
  daily: 'Daily',
  weekly: 'Weekly',
  monthly: 'Monthly',
};

function formatHour(hour: number): string {
  const h = hour % 12 || 12;
  const ampm = hour < 12 ? 'AM' : 'PM';
  return `${h}:00 ${ampm}`;
}

export function buildFrequencyOption(freq: EmailFrequency, hour: number, tz: string): { label: string; when: string; cron: string } {
  const time = formatHour(hour);
  const tzShort = formatTzLabel(tz);
  const crons: Record<EmailFrequency, string> = {
    daily: `0 ${hour} * * *`,
    weekly: `0 ${hour} * * 1`,
    monthly: `0 ${hour} 1 * *`,
  };
  const whens: Record<EmailFrequency, string> = {
    daily: `every day at ${time} ${tzShort}`,
    weekly: `every Monday at ${time} ${tzShort}`,
    monthly: `on the 1st of every month at ${time} ${tzShort}`,
  };
  return { label: FREQUENCY_LABELS[freq], when: whens[freq], cron: crons[freq] };
}

export function describeFrequency(settings: { frequency: EmailFrequency; sendHour: number; sendTz: string }): string {
  return buildFrequencyOption(settings.frequency, settings.sendHour, settings.sendTz).when;
}

export const TIMEZONES: { id: string; label: string }[] = [
  { id: 'America/New_York', label: 'Eastern (America/New_York)' },
  { id: 'America/Chicago', label: 'Central (America/Chicago)' },
  { id: 'America/Denver', label: 'Mountain (America/Denver)' },
  { id: 'America/Los_Angeles', label: 'Pacific (America/Los_Angeles)' },
  { id: 'America/Anchorage', label: 'Alaska (America/Anchorage)' },
  { id: 'Pacific/Honolulu', label: 'Hawaii (Pacific/Honolulu)' },
  { id: 'America/Phoenix', label: 'Arizona (America/Phoenix)' },
  { id: 'UTC', label: 'UTC' },
  { id: 'Europe/London', label: 'London (Europe/London)' },
  { id: 'Europe/Paris', label: 'Paris (Europe/Paris)' },
  { id: 'Europe/Berlin', label: 'Berlin (Europe/Berlin)' },
  { id: 'Asia/Dubai', label: 'Dubai (Asia/Dubai)' },
  { id: 'Asia/Kolkata', label: 'India (Asia/Kolkata)' },
  { id: 'Asia/Shanghai', label: 'China (Asia/Shanghai)' },
  { id: 'Asia/Tokyo', label: 'Tokyo (Asia/Tokyo)' },
  { id: 'Australia/Sydney', label: 'Sydney (Australia/Sydney)' },
  { id: 'Pacific/Auckland', label: 'Auckland (Pacific/Auckland)' },
];

export function formatTzLabel(tz: string): string {
  const entry = TIMEZONES.find((t) => t.id === tz);
  return entry ? entry.label : tz;
}

/** Target types the app can send to, with their names in the Cribl UI. */
export const TARGET_TYPES: Record<string, string> = {
  smtp: 'Email',
  slack: 'Slack',
  webhook: 'Webhook',
  pager_duty: 'PagerDuty',
  sns: 'Amazon SNS',
  bulletin_message: 'System Messages',
};

/** Cribl.Cloud's managed email target, on Enterprise plans. Takes recipients like an email target. */
export const SYSTEM_EMAIL_TARGET = 'system_email';

export function isEmailTarget(t: { id: string; type: string }): boolean {
  return t.type === 'smtp' || t.id === SYSTEM_EMAIL_TARGET;
}

export function describeTarget(t: { id: string; type: string }): string {
  if (t.type === 'bulletin_message') return `System Messages (${t.id})`;
  if (t.id === SYSTEM_EMAIL_TARGET) return 'Cribl.Cloud email (system_email)';
  return `${TARGET_TYPES[t.type] ?? (t.type || 'Target')}: ${t.id}`;
}

const searchBase = (apiBase: string) => `${apiBase}/m/${SEARCH_GROUP}/search`;
const savedUrl = (apiBase: string, id = '') =>
  `${searchBase(apiBase)}/saved${id ? `/${encodeURIComponent(id)}` : ''}`;
const datasetsUrl = (apiBase: string) => `${apiBase}/products/lake/lakes/${REPORT_LAKE}/datasets`;

export type TargetInfo = { id: string; type: string };

export function isUsableTarget(t: TargetInfo): boolean {
  return t.type in TARGET_TYPES || t.id === SYSTEM_EMAIL_TARGET;
}

function toTargets(payload: unknown): TargetInfo[] {
  return itemsOf<{ id?: unknown; type?: unknown }>(payload)
    .map((t) => ({ id: String(t.id ?? ''), type: String(t.type ?? '') }))
    .filter((t) => t.id)
    .sort((a, b) => a.id.localeCompare(b.id));
}

async function readTargets(url: string): Promise<TargetInfo[]> {
  try {
    return toTargets(await getJson<unknown>(url));
  } catch (err) {
    if ((err as HttpError).status === 404) return [];
    throw err;
  }
}

/**
 * Every Notification Target that Cribl Search notifications can use: the organization-wide ones
 * and those set up in Cribl Search itself (the default_search group). Includes types the app can't
 * send through, so the UI can explain why they can't be picked.
 */
export async function listNotificationTargets(apiBase: string): Promise<TargetInfo[]> {
  const [global, search] = await Promise.allSettled([
    readTargets(`${apiBase}/notification-targets`),
    readTargets(`${apiBase}/m/${SEARCH_GROUP}/notification-targets`),
  ]);
  if (global.status === 'rejected' && search.status === 'rejected') throw global.reason;
  const byId = new Map<string, TargetInfo>();
  for (const r of [global, search]) if (r.status === 'fulfilled') for (const t of r.value) if (!byId.has(t.id)) byId.set(t.id, t);
  return [...byId.values()].sort((x, y) => x.id.localeCompare(y.id));
}

export type SystemEmailCheck = {
  /** Whether Cribl returned system_email, from a list or looked up by id. */
  found: boolean;
  /** Every target the app could see, to show when system_email isn't among them. */
  seen: TargetInfo[];
  /** Why a lookup failed, other than "not found". */
  problems: string[];
};

/**
 * Looks for system_email in the target lists and, since Cribl may leave its managed target out of
 * a list, by id in both the organization-wide and Cribl Search scopes. Read-only.
 */
export async function checkSystemEmail(apiBase: string): Promise<SystemEmailCheck> {
  const problems: string[] = [];
  let seen: TargetInfo[] = [];
  try {
    seen = await listNotificationTargets(apiBase);
  } catch (err) {
    problems.push(`Listing Notification Targets: ${(err as Error).message}`);
  }
  if (seen.some((t) => t.id === SYSTEM_EMAIL_TARGET)) return { found: true, seen, problems };
  for (const scope of ['', `/m/${SEARCH_GROUP}`]) {
    try {
      // Any 2xx means Cribl has it; the body's shape doesn't matter.
      await getJson<unknown>(`${apiBase}${scope}/notification-targets/${SYSTEM_EMAIL_TARGET}`);
      return { found: true, seen, problems };
    } catch (err) {
      const status = (err as HttpError).status;
      if (status !== 404) problems.push(`Looking up ${scope || 'organization'} ${SYSTEM_EMAIL_TARGET}: ${(err as Error).message}`);
    }
  }
  return { found: false, seen, problems };
}

/** Cribl's Test Target: sends its standard test message through the target right away. */
export async function testNotificationTarget(apiBase: string, target: NotifyTarget): Promise<void> {
  const body = { testEmails: parseRecipients(target.to ?? '').join(',') };
  const path = `/notification-targets/${encodeURIComponent(target.id)}/test`;
  try {
    await sendJson(`${apiBase}${path}`, 'POST', body);
  } catch (err) {
    // A target set up in Cribl Search isn't in the organization-wide list; test it through Search.
    if ((err as HttpError).status !== 404) throw err;
    await sendJson(`${apiBase}/m/${SEARCH_GROUP}${path}`, 'POST', body);
  }
}

// ---------------------------------------------------------------------------------------------
// Cribl objects the app owns

/** The app's own notifications on a saved search start with this. Others are never touched. */
const notificationPrefix = (searchId: string) => `${searchId}__`;

function notificationId(searchId: string, t: NotifyTarget): string {
  const slug = t.id.toLowerCase().replace(/[^a-z0-9_]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 60) || 'target';
  return `${notificationPrefix(searchId)}${slug}`;
}

function savedSearchBody(settings: Settings) {
  const opt = buildFrequencyOption(settings.frequency, settings.sendHour, settings.sendTz);
  return {
    id: REPORT_SEARCH_ID,
    name: 'Pack Minder report',
    description:
      `Created by the Pack Minder app. ${capitalize(opt.when)} it reads the ` +
      "daily pack check and, when packs need an update, emails it to the recipients set in the app. " +
      'Change it from the app (Settings > Email).',
    query:
      `dataset="${REPORT_DATASET}" | where report == "schedule" | sort by _time desc | limit 1 ` +
      '| where send == "yes" | project checked, updates, summary, problems',
    earliest: '-24h',
    latest: 'now',
    schedule: {
      enabled: settings.notificationsEnabled,
      cronSchedule: opt.cron,
      tz: settings.sendTz,
      jitterPercent: 0,
      keepLastN: 1,
      notifications: { disabled: false },
    },
  };
}

const capitalize = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

function notificationBody(t: NotifyTarget, settings: Settings) {
  const link = settings.appUrl ? joinUrl(settings.appUrl, '/packs') : '';
  const label = FREQUENCY_LABELS[settings.frequency].toLowerCase();
  const message = `Pack Minder ${label} pack update report.${link ? ` Review and upgrade: ${link}` : ''}`;
  const email = {
    includeResults: true,
    emailRecipient: { to: parseRecipients(t.to ?? '').join(',') },
    subject: `Pack Minder: ${label} pack update report`,
    body: [
      'Pack Minder checked the packs installed in your Cribl.Cloud organization this morning.',
      'The result is below: the number of packs with a newer version, and each one with its Worker Group or Fleet.',
      '',
      link ? `Review and upgrade them in Cribl: ${link}` : 'Open Pack Minder in Cribl to review and upgrade them.',
    ].join('\n'),
  };
  return {
    id: notificationId(REPORT_SEARCH_ID, t),
    condition: 'search',
    disabled: false,
    conf: {
      savedQueryId: REPORT_SEARCH_ID,
      triggerType: 'resultsCount',
      triggerComparator: '>',
      triggerCount: 0,
      message,
    },
    targets: [t.id],
    targetConfigs: [{ id: t.id, conf: isEmailTarget(t) ? email : { includeResults: true } }],
  };
}

export type PlanStep =
  | { kind: 'createDataset'; label: string }
  | { kind: 'createSearch'; label: string }
  | { kind: 'updateSearch'; label: string }
  | { kind: 'deleteSearch'; label: string; searchId: string }
  | { kind: 'createNotification'; label: string; target: NotifyTarget }
  | { kind: 'updateNotification'; label: string; target: NotifyTarget }
  | { kind: 'deleteNotification'; label: string; notificationId: string };

/**
 * Works out the changes needed in Cribl for these settings, without changing anything. The UI shows
 * this list for confirmation before applyPlan runs it.
 */
export async function planNotifications(apiBase: string, settings: Settings): Promise<PlanStep[]> {
  const [existing, legacyPm] = await Promise.all([
    getSavedSearch(apiBase, REPORT_SEARCH_ID),
    getSavedSearch(apiBase, LEGACY_PM_SEARCH_ID),
  ]);
  const steps: PlanStep[] = [];

  if (settings.notificationsEnabled) {
    const datasets = itemsOf<{ id?: string }>(await getJson<unknown>(datasetsUrl(apiBase)));
    if (!datasets.some((d) => d.id === REPORT_DATASET)) {
      steps.push({
        kind: 'createDataset',
        label: `Create the Cribl Lake dataset ${REPORT_DATASET} (keeps ${REPORT_RETENTION_DAYS} days of reports).`,
      });
    }
  }

  const when = describeFrequency(settings);
  if (!existing) {
    if (settings.notificationsEnabled) {
      steps.push({ kind: 'createSearch', label: `Create the saved search ${REPORT_SEARCH_ID} in Cribl Search, scheduled ${when}.` });
    }
  } else {
    steps.push({
      kind: 'updateSearch',
      label: settings.notificationsEnabled
        ? `Update the saved search ${REPORT_SEARCH_ID}, scheduled ${when}.`
        : `Turn off the schedule of the saved search ${REPORT_SEARCH_ID}. Its notifications stay, but don't send.`,
    });
  }

  if (settings.notificationsEnabled) {
    const current = new Set(existing ? existingNotificationIds(existing, REPORT_SEARCH_ID) : []);
    const wanted = new Set<string>();
    for (const t of settings.targets) {
      const nid = notificationId(REPORT_SEARCH_ID, t);
      wanted.add(nid);
      const to = isEmailTarget(t) ? ` to ${parseRecipients(t.to ?? '').join(', ')}` : '';
      const what = `the notification for ${describeTarget(t)}${to}`;
      steps.push(
        current.has(nid)
          ? { kind: 'updateNotification', label: `Update ${what}.`, target: t }
          : { kind: 'createNotification', label: `Add ${what}.`, target: t },
      );
    }
    for (const nid of current) {
      if (!wanted.has(nid)) {
        steps.push({
          kind: 'deleteNotification',
          label: `Delete the notification ${nid} from the saved search ${REPORT_SEARCH_ID}. This can't be undone.`,
          notificationId: nid,
        });
      }
    }
  }

  if (legacyPm) {
    steps.push({
      kind: 'deleteSearch',
      searchId: LEGACY_PM_SEARCH_ID,
      label: `Delete the 5:00 PM saved search ${LEGACY_PM_SEARCH_ID} and its notifications, which an earlier version of this app created. This can't be undone.`,
    });
  }
  return steps;
}

/** Runs the confirmed plan. Stops at the first failure and reports which step failed. */
export async function applyPlan(apiBase: string, settings: Settings, steps: PlanStep[]): Promise<void> {
  const search = savedUrl(apiBase, REPORT_SEARCH_ID);
  for (const step of steps) {
    try {
      switch (step.kind) {
        case 'createDataset':
          await createDataset(apiBase);
          break;
        case 'createSearch':
          await sendJson(savedUrl(apiBase), 'POST', savedSearchBody(settings));
          break;
        case 'updateSearch':
          await sendJson(search, 'PATCH', savedSearchBody(settings));
          break;
        case 'deleteSearch':
          await sendJson(savedUrl(apiBase, step.searchId), 'DELETE', undefined);
          break;
        case 'createNotification':
          await sendJson(`${search}/notifications`, 'POST', notificationBody(step.target, settings));
          break;
        case 'updateNotification': {
          const body = notificationBody(step.target, settings);
          await sendJson(`${search}/notifications/${encodeURIComponent(body.id)}`, 'PATCH', body);
          break;
        }
        case 'deleteNotification':
          await sendJson(`${search}/notifications/${encodeURIComponent(step.notificationId)}`, 'DELETE', undefined);
          break;
      }
    } catch (err) {
      throw new Error(`${step.label} failed: ${(err as Error).message}`);
    }
  }
}

type SavedSearch = { schedule?: { notifications?: { items?: { id?: string }[] } } };

async function getSavedSearch(apiBase: string, searchId: string): Promise<SavedSearch | undefined> {
  try {
    const body = await getJson<{ items?: SavedSearch[] } & SavedSearch>(savedUrl(apiBase, searchId));
    return body?.items?.[0] ?? body;
  } catch (err) {
    if ((err as HttpError).status === 404) return undefined;
    throw err;
  }
}

function existingNotificationIds(saved: SavedSearch, searchId: string): string[] {
  return (saved.schedule?.notifications?.items ?? [])
    .map((n) => String(n.id ?? ''))
    .filter((id) => id.startsWith(notificationPrefix(searchId)));
}

async function createDataset(apiBase: string): Promise<void> {
  try {
    await sendJson(datasetsUrl(apiBase), 'POST', {
      id: REPORT_DATASET,
      retentionPeriodInDays: REPORT_RETENTION_DAYS,
      description: 'Daily pack update reports from the Pack Minder app, read by its saved search.',
    });
  } catch (err) {
    if ((err as HttpError).status === 409) return; // Already there.
    throw err;
  }
}

// ---------------------------------------------------------------------------------------------
// Report hand-off (scheduled check and Check now)

/** KQL string literal. */
const kql = (value: string) => JSON.stringify(value);

/** One line per pack update, e.g. "F5 (Worker Group: default): 0.0.3 -> 0.1.0". */
export function reportSummary(report: CheckReport): string {
  if (report.packs.length === 0) return 'All installed packs are up to date.';
  return report.packs
    .map((p) => `${p.name}${p.group ? ` (${groupLabel(p.group, report.groups)})` : ''}: ${p.currentVersion} -> ${p.latestVersion}`)
    .join('; ');
}

/**
 * Whether this report should be emailed: when packs need an update, or always when "Also send when
 * everything is up to date" is on.
 */
export function shouldSend(report: CheckReport, settings: Settings): boolean {
  return report.packs.length > 0 || settings.sendWhenUpToDate;
}

/**
 * Writes the scheduled check's report as one event to the reports dataset. At the send time the
 * app's saved search emails the newest one. Adds data only; changes no configuration.
 */
export async function writeReportEvent(apiBase: string, report: CheckReport, send: boolean): Promise<void> {
  const nowSec = Math.floor(Date.now() / 1000);
  const fields = [
    `_time=${nowSec}`,
    `report=${kql(report.trigger)}`,
    `send=${kql(send ? 'yes' : 'no')}`,
    `checked=${kql(new Date(report.checkedAt).toISOString())}`,
    `updates=${report.packs.length}`,
    `summary=${kql(reportSummary(report))}`,
    `problems=${kql(report.errors.join(' '))}`,
  ];
  await sendJson(`${searchBase(apiBase)}/jobs`, 'POST', {
    query: `print ${fields.join(', ')} | export to lake ${REPORT_DATASET}`,
    earliest: nowSec - 60,
    latest: nowSec,
  });
}

/**
 * Hands the scheduled check to Cribl for emailing, when email is on, and records the outcome for
 * Settings. Written every day, even with nothing to send, so the send-time search always reads
 * that morning's result rather than an older one.
 */
export async function handOffReport(apiBase: string, report: CheckReport): Promise<NotifyResult | undefined> {
  const settings = await loadSettings(apiBase);
  if (!settings.notificationsEnabled || settings.targets.length === 0) return undefined;
  const send = shouldSend(report, settings);
  let result: NotifyResult;
  try {
    await writeReportEvent(apiBase, report, send);
    result = {
      at: Date.now(),
      ok: true,
      message: send
        ? `Report handed to Cribl. Email goes out ${describeFrequency(settings)}, with that morning's check.`
        : 'No pack needs an update, so this check won\'t be emailed.',
    };
  } catch (err) {
    result = { at: Date.now(), ok: false, message: `Could not write the report for Cribl to send: ${(err as Error).message}` };
  }
  await kvPut(apiBase, KV.lastNotify, result).catch(() => undefined);
  return result;
}
