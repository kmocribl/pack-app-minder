import { DAILY_CRON, localToUtc, type Settings } from '../backend/lib/minder.ts';

/** Next fire time of the daily check cron. Settings are local time + tz; fallback is DAILY_CRON (UTC). */
export function nextDailyRun(settings?: Pick<Settings, 'checkHour' | 'checkMinute' | 'checkTz'>, now = new Date()): number {
  let utcHour: number;
  let utcMinute: number;
  if (settings) {
    const utc = localToUtc(settings.checkHour, settings.checkMinute, settings.checkTz);
    utcHour = utc.hour;
    utcMinute = utc.minute;
  } else {
    const [m, h] = DAILY_CRON.split(' ').map((n) => parseInt(n, 10));
    utcHour = h;
    utcMinute = m;
  }
  const next = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), utcHour, utcMinute));
  if (next.getTime() <= now.getTime()) next.setUTCDate(next.getUTCDate() + 1);
  return next.getTime();
}

export function describeSchedule(settings?: Pick<Settings, 'checkHour' | 'checkMinute' | 'checkTz'>): string {
  if (settings) {
    const h = settings.checkHour;
    const display = `${h === 0 ? 12 : h > 12 ? h - 12 : h}:${String(settings.checkMinute).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`;
    return `Every day at ${display}`;
  }
  const [minute, hour] = DAILY_CRON.split(' ').map((n) => parseInt(n, 10));
  return `Every day at ${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')} UTC`;
}
