import { DAILY_CRON } from '../backend/lib/minder.ts';

/** Next fire time of the daily `M H * * *` UTC cron. */
export function nextDailyRun(now = new Date()): number {
  const [minute, hour] = DAILY_CRON.split(' ').map((n) => parseInt(n, 10));
  const next = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), hour, minute));
  if (next.getTime() <= now.getTime()) next.setUTCDate(next.getUTCDate() + 1);
  return next.getTime();
}

export function describeSchedule(): string {
  const [minute, hour] = DAILY_CRON.split(' ').map((n) => parseInt(n, 10));
  const utc = `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')} UTC`;
  const local = new Date(nextDailyRun()).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit', timeZoneName: 'short' });
  return `Every day at ${utc} (${local})`;
}
