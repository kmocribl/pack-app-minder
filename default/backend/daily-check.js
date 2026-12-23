var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);

// backend/daily-check.ts
var daily_check_exports = {};
__export(daily_check_exports, {
  onRequest: () => onRequest
});
module.exports = __toCommonJS(daily_check_exports);

// backend/lib/minder.ts
var MARKETPLACE_ORIGIN = "https://marketplace.cribl.io";
var KV = {
  report: "report/latest",
  settings: "settings",
  /** Outcome of the last daily notification hand-off to Cribl. */
  lastNotify: "notify/last",
  suggestions: "suggestions/latest",
  /** Per-user UI preferences: `prefs/<userId>`. */
  prefs: (userId) => `prefs/${userId.replace(/[^A-Za-z0-9_.@-]/g, "_")}`
};
var EMAIL_FREQUENCIES = ["daily", "weekly", "monthly"];
var DEFAULT_SETTINGS = {
  notificationsEnabled: false,
  targets: [],
  appUrl: "",
  sendWhenUpToDate: false,
  frequency: "daily",
  sendHour: 8,
  sendTz: "America/New_York",
  checkHour: 6,
  checkMinute: 45,
  checkTz: "America/New_York"
};
var HttpError = class extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
};
async function errorMessage(res) {
  const text = await res.text().catch(() => "");
  try {
    const parsed = JSON.parse(text);
    if (parsed.message || parsed.error)
      return `${res.status}: ${parsed.message ?? parsed.error}`;
  } catch {
  }
  return `${res.status}: ${text.slice(0, 300) || res.statusText}`;
}
async function getJson(url) {
  const res = await fetch(url, { headers: { accept: "application/json" } });
  if (!res.ok)
    throw new HttpError(res.status, await errorMessage(res));
  return await res.json();
}
async function sendJson(url, method, body) {
  const res = await fetch(url, {
    method,
    headers: { "content-type": "application/json", accept: "application/json" },
    body: JSON.stringify(body)
  });
  if (!res.ok)
    throw new HttpError(res.status, await errorMessage(res));
  const text = await res.text();
  return text ? JSON.parse(text) : void 0;
}
function itemsOf(payload) {
  if (Array.isArray(payload))
    return payload;
  const items = payload?.items;
  return Array.isArray(items) ? items : [];
}
async function kvGet(apiBase, key) {
  const res = await fetch(`${apiBase}/kvstore/${key}`);
  if (res.status === 404)
    return void 0;
  if (!res.ok)
    throw new HttpError(res.status, await errorMessage(res));
  const text = await res.text();
  if (!text)
    return void 0;
  try {
    return JSON.parse(text);
  } catch {
    return void 0;
  }
}
async function kvPut(apiBase, key, value, encrypted = false) {
  const res = await fetch(`${apiBase}/kvstore/${key}${encrypted ? "?encrypted=true" : ""}`, {
    method: "PUT",
    headers: { "content-type": "text/plain" },
    body: typeof value === "string" ? value : JSON.stringify(value)
  });
  if (!res.ok)
    throw new HttpError(res.status, await errorMessage(res));
}
async function loadSettings(apiBase) {
  const stored = await kvGet(apiBase, KV.settings);
  return {
    notificationsEnabled: stored?.notificationsEnabled ?? DEFAULT_SETTINGS.notificationsEnabled,
    targets: Array.isArray(stored?.targets) ? stored.targets : DEFAULT_SETTINGS.targets,
    appUrl: stored?.appUrl ?? DEFAULT_SETTINGS.appUrl,
    sendWhenUpToDate: stored?.sendWhenUpToDate ?? DEFAULT_SETTINGS.sendWhenUpToDate,
    frequency: EMAIL_FREQUENCIES.includes(stored?.frequency) ? stored.frequency : DEFAULT_SETTINGS.frequency,
    sendHour: typeof stored?.sendHour === "number" && stored.sendHour >= 0 && stored.sendHour <= 23 ? stored.sendHour : DEFAULT_SETTINGS.sendHour,
    sendTz: stored?.sendTz ?? DEFAULT_SETTINGS.sendTz,
    checkHour: typeof stored?.checkHour === "number" && stored.checkHour >= 0 && stored.checkHour <= 23 ? stored.checkHour : DEFAULT_SETTINGS.checkHour,
    checkMinute: typeof stored?.checkMinute === "number" && stored.checkMinute >= 0 && stored.checkMinute <= 59 ? stored.checkMinute : DEFAULT_SETTINGS.checkMinute,
    checkTz: stored?.checkTz ?? DEFAULT_SETTINGS.checkTz
  };
}
function compareVersions(a, b) {
  const parse = (v) => {
    const [core, pre] = v.trim().replace(/^v/i, "").split(/-(.*)/s, 2);
    return { nums: core.split(".").map((n) => parseInt(n, 10) || 0), pre: pre ?? "" };
  };
  const pa = parse(a);
  const pb = parse(b);
  for (let i = 0; i < Math.max(pa.nums.length, pb.nums.length); i++) {
    const diff = (pa.nums[i] ?? 0) - (pb.nums[i] ?? 0);
    if (diff !== 0)
      return diff;
  }
  if (pa.pre === pb.pre)
    return 0;
  if (!pa.pre)
    return 1;
  if (!pb.pre)
    return -1;
  return pa.pre.localeCompare(pb.pre, void 0, { numeric: true });
}
async function fetchCatalog(kind) {
  const payload = await getJson(`${MARKETPLACE_ORIGIN}/api/v1/${kind}s/dispensary`);
  const map = /* @__PURE__ */ new Map();
  for (const entry of itemsOf(payload)) {
    if (!entry?.name || !entry.version || !entry.Key)
      continue;
    const existing = map.get(entry.name);
    if (!existing || compareVersions(entry.version, existing.version) > 0)
      map.set(entry.name, entry);
  }
  return map;
}
function installSource(source) {
  if (source?.startsWith("git+"))
    return "git";
  if (source?.match(/^https?:\/\/[a-z0-9.-]*cribl\.io\/dl\//i))
    return "marketplace";
  return "other";
}
function catalogName(id, source) {
  if (source?.startsWith("git+"))
    return void 0;
  const match = source?.match(/^https?:\/\/[a-z0-9.-]*cribl\.io\/dl\/([^/]+)\//i);
  return match?.[1] ?? id;
}
function catalogNameForLocator(id, source) {
  const match = source?.match(/^https?:\/\/[a-z0-9.-]*cribl\.io\/dl\/([^/]+)\//i);
  return match?.[1] ?? id;
}
function toUpdate(kind, installed, catalog, group) {
  if (!installed.version)
    return void 0;
  const name = catalogName(installed.id, installed.source);
  const entry = name ? catalog.get(name) : void 0;
  if (!entry || compareVersions(entry.version, installed.version) <= 0)
    return void 0;
  return {
    id: `${kind}:${group}:${installed.id}`,
    kind,
    itemId: installed.id,
    group,
    name: installed.displayName || entry.displayName || installed.id,
    currentVersion: installed.version,
    latestVersion: entry.version,
    source: `${MARKETPLACE_ORIGIN}/${entry.Key.replace(/^\//, "")}`,
    byCribl: Boolean(entry.byCribl),
    products: entry.tags?.product ?? entry.assets?.productTypes
  };
}
var SKIPPED_GROUP_TYPES = /* @__PURE__ */ new Set(["outpost", "lake_access", "stream_ai"]);
function productOfGroup(g) {
  if (g.type === "search" || g.type === "local_search" || g.isSearch || g.id === "default_search")
    return "search";
  if (g.type === "edge" || g.isFleet)
    return "edge";
  return "stream";
}
async function listGroups(apiBase) {
  const urls = [`${apiBase}/master/groups`, `${apiBase}/master/groups?product=stream`, `${apiBase}/master/groups?product=edge`];
  const results = await Promise.allSettled(urls.map((u) => getJson(u)));
  if (results.every((r) => r.status === "rejected"))
    throw results[0].reason;
  const byId = /* @__PURE__ */ new Map();
  results.forEach((r, i) => {
    if (r.status !== "fulfilled")
      return;
    for (const g of itemsOf(r.value)) {
      if (!g?.id || g.type && SKIPPED_GROUP_TYPES.has(g.type))
        continue;
      const product = i === 2 && !g.type ? "edge" : productOfGroup(g);
      const existing = byId.get(g.id);
      if (existing) {
        if (i === 2)
          existing.product = product;
        existing.name ??= g.name;
        continue;
      }
      byId.set(g.id, { id: g.id, name: g.name, product });
    }
  });
  if (!byId.has("default_search"))
    byId.set("default_search", { id: "default_search", product: "search" });
  const order = ["stream", "edge", "search", "lake"];
  return [...byId.values()].sort(
    (a, b) => order.indexOf(a.product) - order.indexOf(b.product) || (a.name ?? a.id).localeCompare(b.name ?? b.id)
  );
}
async function runCheck(apiBase, trigger) {
  const report = {
    checkedAt: Date.now(),
    trigger,
    packs: [],
    allPacks: [],
    installedPacks: 0,
    installedPacksByGroup: {},
    groupsChecked: [],
    errors: []
  };
  const packCatalog = await fetchCatalog("pack").catch((err) => {
    report.errors.push(`Could not read the Cribl Marketplace pack catalog (${err.message}).`);
    return void 0;
  });
  if (packCatalog) {
    let groups = [{ id: "default_search", product: "search" }];
    try {
      groups = await listGroups(apiBase);
    } catch (err) {
      report.errors.push(`Could not list Worker Groups and Fleets (${err.message}).`);
    }
    report.groups = groups;
    for (const gid of groups.map((g) => g.id)) {
      try {
        const base = `${apiBase}/m/${encodeURIComponent(gid)}`;
        const [packs, routesData] = await Promise.all([
          getJson(`${base}/packs`).then(itemsOf),
          getJson(`${base}/routes`).then((data) => {
            const routeTables = itemsOf(data);
            const entries = [];
            for (const t of routeTables)
              if (t.routes)
                entries.push(...t.routes);
            return entries;
          }).catch(() => [])
        ]);
        const installedPackIds = new Set(packs.map((p) => p.id));
        const packsInRoutes = /* @__PURE__ */ new Set();
        for (const route of routesData) {
          if (route.disabled)
            continue;
          const ref = route.pipeline;
          if (!ref)
            continue;
          if (ref.startsWith("pack:")) {
            const packId = ref.slice(5);
            if (installedPackIds.has(packId))
              packsInRoutes.add(packId);
          } else if (installedPackIds.has(ref)) {
            packsInRoutes.add(ref);
          } else {
            const colonIdx = ref.lastIndexOf(":");
            if (colonIdx > 0) {
              const packId = ref.slice(0, colonIdx);
              if (installedPackIds.has(packId))
                packsInRoutes.add(packId);
            }
          }
        }
        report.groupsChecked.push(gid);
        report.installedPacks += packs.length;
        report.installedPacksByGroup[gid] = packs.length;
        for (const pack of packs) {
          const from = installSource(pack.source);
          const inUse = packsInRoutes.has(pack.id);
          const update = toUpdate("pack", pack, packCatalog, gid);
          if (update) {
            update.installedFrom = from;
            update.inUse = inUse;
            report.packs.push(update);
          } else if (from !== "marketplace" && pack.version) {
            const locatorName2 = catalogNameForLocator(pack.id, pack.source);
            const catEntry2 = packCatalog.get(locatorName2);
            if (catEntry2) {
              report.packs.push({
                id: `pack:${gid}:${pack.id}`,
                kind: "pack",
                itemId: pack.id,
                group: gid,
                name: pack.displayName || catEntry2.displayName || pack.id,
                currentVersion: pack.version,
                latestVersion: catEntry2.version,
                source: `${MARKETPLACE_ORIGIN}/${catEntry2.Key.replace(/^\//, "")}`,
                byCribl: Boolean(catEntry2.byCribl),
                products: catEntry2.tags?.product ?? catEntry2.assets?.productTypes,
                installedFrom: from,
                inUse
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
            version: pack.version ?? "unknown",
            group: gid,
            installedFrom: from,
            inUse,
            latestVersion: hasNewer ? catEntry.version : void 0,
            marketplaceSource: hasNewer ? `${MARKETPLACE_ORIGIN}/${catEntry.Key.replace(/^\//, "")}` : void 0
          });
        }
      } catch (err) {
        const status = err.status;
        if (status === 400 || status === 404 || gid === "default_search" && status === 403)
          continue;
        report.errors.push(`Could not list packs in ${gid} (${err.message}).`);
      }
    }
  }
  const byName = (a, b) => a.name.localeCompare(b.name) || (a.group ?? "").localeCompare(b.group ?? "");
  report.packs.sort(byName);
  report.allPacks.sort((a, b) => a.name.localeCompare(b.name) || a.group.localeCompare(b.group));
  return report;
}
var GROUP_KIND_LABELS = { stream: "Worker Group", edge: "Fleet", search: "Search", lake: "Lake" };
function groupLabel(id, groups = []) {
  const g = groups.find((x) => x.id === id);
  const product = g?.product ?? (id === "default_search" ? "search" : "stream");
  return `${GROUP_KIND_LABELS[product]}: ${g?.name || id}`;
}
var STOPWORDS = new Set(
  "in out input inputs output outputs src source sources dest destination destinations default cribl criblmetrics http https hec tcp udp raw collection collector collectors data logs log events event test testing dev prod main new my the and for to from via api rest webhook push pull internal devnull router expression filesystem file files spool disk exec datagen system state metrics metric mgmt service services msg trace traces amqp lb ha local remote stream edge search lake dataset datasets provider json csv format v1 v2 sink forwarder agent server client storage object bucket http_raw otlp grpc syslog_in traffic threat threats audit access activity alerts alert monitoring analytics events_to logging cloud_logs".split(" ")
);

// backend/lib/notify.ts
var SEARCH_GROUP = "default_search";
var REPORT_DATASET = "pack_app_minder_reports";
var REPORT_SEARCH_ID = "pack_app_minder_daily_report";
var LEGACY_PM_SEARCH_ID = `${REPORT_SEARCH_ID}_pm`;
var FREQUENCY_LABELS = {
  daily: "Daily",
  weekly: "Weekly",
  monthly: "Monthly"
};
function formatHour(hour) {
  const h = hour % 12 || 12;
  const ampm = hour < 12 ? "AM" : "PM";
  return `${h}:00 ${ampm}`;
}
function buildFrequencyOption(freq, hour, tz) {
  const time = formatHour(hour);
  const tzShort = formatTzLabel(tz);
  const crons = {
    daily: `0 ${hour} * * *`,
    weekly: `0 ${hour} * * 1`,
    monthly: `0 ${hour} 1 * *`
  };
  const whens = {
    daily: `every day at ${time} ${tzShort}`,
    weekly: `every Monday at ${time} ${tzShort}`,
    monthly: `on the 1st of every month at ${time} ${tzShort}`
  };
  return { label: FREQUENCY_LABELS[freq], when: whens[freq], cron: crons[freq] };
}
function describeFrequency(settings) {
  return buildFrequencyOption(settings.frequency, settings.sendHour, settings.sendTz).when;
}
var TIMEZONES = [
  { id: "America/New_York", label: "Eastern (America/New_York)" },
  { id: "America/Chicago", label: "Central (America/Chicago)" },
  { id: "America/Denver", label: "Mountain (America/Denver)" },
  { id: "America/Los_Angeles", label: "Pacific (America/Los_Angeles)" },
  { id: "America/Anchorage", label: "Alaska (America/Anchorage)" },
  { id: "Pacific/Honolulu", label: "Hawaii (Pacific/Honolulu)" },
  { id: "America/Phoenix", label: "Arizona (America/Phoenix)" },
  { id: "UTC", label: "UTC" },
  { id: "Europe/London", label: "London (Europe/London)" },
  { id: "Europe/Paris", label: "Paris (Europe/Paris)" },
  { id: "Europe/Berlin", label: "Berlin (Europe/Berlin)" },
  { id: "Asia/Dubai", label: "Dubai (Asia/Dubai)" },
  { id: "Asia/Kolkata", label: "India (Asia/Kolkata)" },
  { id: "Asia/Shanghai", label: "China (Asia/Shanghai)" },
  { id: "Asia/Tokyo", label: "Tokyo (Asia/Tokyo)" },
  { id: "Australia/Sydney", label: "Sydney (Australia/Sydney)" },
  { id: "Pacific/Auckland", label: "Auckland (Pacific/Auckland)" }
];
function formatTzLabel(tz) {
  const entry = TIMEZONES.find((t) => t.id === tz);
  return entry ? entry.label : tz;
}
var searchBase = (apiBase) => `${apiBase}/m/${SEARCH_GROUP}/search`;
var kql = (value) => JSON.stringify(value);
function reportSummary(report) {
  if (report.packs.length === 0)
    return "All installed packs are up to date.";
  return report.packs.map((p) => `${p.name}${p.group ? ` (${groupLabel(p.group, report.groups)})` : ""}: ${p.currentVersion} -> ${p.latestVersion}`).join("; ");
}
function shouldSend(report, settings) {
  return report.packs.length > 0 || settings.sendWhenUpToDate;
}
async function writeReportEvent(apiBase, report, send) {
  const nowSec = Math.floor(Date.now() / 1e3);
  const fields = [
    `_time=${nowSec}`,
    `report=${kql(report.trigger)}`,
    `send=${kql(send ? "yes" : "no")}`,
    `checked=${kql(new Date(report.checkedAt).toISOString())}`,
    `updates=${report.packs.length}`,
    `summary=${kql(reportSummary(report))}`,
    `problems=${kql(report.errors.join(" "))}`
  ];
  await sendJson(`${searchBase(apiBase)}/jobs`, "POST", {
    query: `print ${fields.join(", ")} | export to lake ${REPORT_DATASET}`,
    earliest: nowSec - 60,
    latest: nowSec
  });
}
async function handOffReport(apiBase, report) {
  const settings = await loadSettings(apiBase);
  if (!settings.notificationsEnabled || settings.targets.length === 0)
    return void 0;
  const send = shouldSend(report, settings);
  let result;
  try {
    await writeReportEvent(apiBase, report, send);
    result = {
      at: Date.now(),
      ok: true,
      message: send ? `Report handed to Cribl. Email goes out ${describeFrequency(settings)}, with that morning's check.` : "No pack needs an update, so this check won't be emailed."
    };
  } catch (err) {
    result = { at: Date.now(), ok: false, message: `Could not write the report for Cribl to send: ${err.message}` };
  }
  await kvPut(apiBase, KV.lastNotify, result).catch(() => void 0);
  return result;
}

// backend/daily-check.ts
var API = "/api/v1";
async function onRequest(request, _context) {
  let body = {};
  try {
    body = await request.json();
  } catch {
  }
  const trigger = body.trigger === "manual" ? "manual" : "schedule";
  try {
    const report = await runCheck(API, trigger);
    await kvPut(API, KV.report, report);
    const notify = await handOffReport(API, report);
    return json(200, {
      checkedAt: report.checkedAt,
      packUpdates: report.packs.length,
      errors: report.errors,
      notify: notify ?? null
    });
  } catch (err) {
    return json(500, { error: err.message });
  }
}
function json(status, payload) {
  return new Response(JSON.stringify(payload), { status, headers: { "content-type": "application/json" } });
}
// Annotate the CommonJS export names for ESM import in node:
0 && (module.exports = {
  onRequest
});
//# sourceMappingURL=daily-check.js.map
