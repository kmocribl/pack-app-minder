// Daily update check. Runs on the cron in config/schedules.yml (the platform POSTs to this
// endpoint) and can also be invoked over HTTP. Builds the report, stores it in the app KV store
// for the UI, and, when email is on in Settings, writes it to the app's reports dataset. The app's
// saved search for the next send time (8:00 AM or 5:00 PM Eastern) emails it (see lib/notify.ts).
import { KV, kvPut, runCheck } from './lib/minder.ts';
import { handOffReport } from './lib/notify.ts';

const API = '/api/v1';

export async function onRequest(request: Request, _context: { appId: string }): Promise<Response> {
  let body: { scheduleId?: string; trigger?: string } = {};
  try {
    body = (await request.json()) as typeof body;
  } catch {
    /* empty or non-JSON body */
  }
  const trigger = body.trigger === 'manual' ? 'manual' : 'schedule';

  try {
    const report = await runCheck(API, trigger);
    await kvPut(API, KV.report, report);
    const notify = await handOffReport(API, report);
    return json(200, {
      checkedAt: report.checkedAt,
      packUpdates: report.packs.length,
      errors: report.errors,
      notify: notify ?? null,
    });
  } catch (err) {
    return json(500, { error: (err as Error).message });
  }
}

function json(status: number, payload: unknown): Response {
  return new Response(JSON.stringify(payload), { status, headers: { 'content-type': 'application/json' } });
}
