import { useEffect, useMemo, useState } from 'react';
import {
  Alert,
  Breadcrumb,
  Breadcrumbs,
  Button,
  Card,
  Modal,
  Label,
  PageHeader,
  Radio,
  RadioGroup,
  SelectField,
  SkeletonGroup,
  Switch,
  TabNav,
  Text,
  TextField,
  Toast,
} from '@capra/core';
import {
  DEFAULT_SETTINGS,
  EMAIL_FREQUENCIES,
  KV,
  isValidEmail,
  kvGet,
  kvPut,
  loadSettings,
  checkCron,
  updateCheckSchedule,
  parseRecipients,
  type EmailFrequency,
  type NotifyResult,
  type NotifyTarget,
  type Settings,
} from '../../backend/lib/minder.ts';
import {
  FREQUENCY_LABELS,
  TIMEZONES,
  formatTzLabel,
  REPORT_SEARCH_ID,
  describeFrequency,
  SYSTEM_EMAIL_TARGET,
  applyPlan,
  checkSystemEmail,
  planNotifications,
  testNotificationTarget,
  type PlanStep,
} from '../../backend/lib/notify.ts';
import { API, formatDateTime, useReport } from '../report';
import { nextDailyRun } from '../schedule';

type Tab = 'email' | 'schedule';

/** Best guess at this app's URL in Cribl, from the parent page that embedded the iframe. */
function guessAppUrl(): string {
  try {
    if (!document.referrer) return '';
    const url = new URL(document.referrer);
    const path = url.pathname.replace(/\/(packs|settings(\/schedule)?|documentation)\/?$/, '').replace(/\/+$/, '');
    return `${url.origin}${path}`;
  } catch {
    return '';
  }
}

/** The app always sends through Cribl.Cloud's managed email target; only the recipients are set here. */
function emailTarget(settings: Settings): NotifyTarget {
  return settings.targets.find((t) => t.id === SYSTEM_EMAIL_TARGET) ?? { id: SYSTEM_EMAIL_TARGET, type: 'smtp', to: '' };
}

/** Settings with system_email as the only target, carrying these recipients. */
function withRecipients(settings: Settings, to: string): Settings {
  return { ...settings, targets: [{ ...emailTarget(settings), to }] };
}

function validate(form: Settings) {
  const errors: Partial<Record<'recipients' | 'appUrl', string>> = {};
  const to = parseRecipients(emailTarget(form).to ?? '');
  const bad = to.filter((r) => !isValidEmail(r));
  if (bad.length) errors.recipients = `Not a valid email address: ${bad.join(', ')}`;
  else if (form.notificationsEnabled && to.length === 0) errors.recipients = 'Add at least one recipient.';
  if (form.appUrl && !/^https:\/\/\S+$/.test(form.appUrl)) errors.appUrl = 'Enter a full https:// URL.';
  if (form.notificationsEnabled && !form.appUrl) errors.appUrl = 'Enter the app URL so the email can link back to it.';
  return errors;
}

function NotificationSettings() {
  const [saved, setSaved] = useState<Settings>();
  const [form, setForm] = useState<Settings>(DEFAULT_SETTINGS);
  /** undefined while checking; false when system_email isn't available in this organization. */
  const [hasSystemEmail, setHasSystemEmail] = useState<boolean>();
  const [seenTargets, setSeenTargets] = useState<string[]>([]);
  const [targetsError, setTargetsError] = useState<string>();
  const [lastNotify, setLastNotify] = useState<NotifyResult>();
  const [loadError, setLoadError] = useState<string>();
  const [showErrors, setShowErrors] = useState(false);
  const [isPlanning, setIsPlanning] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [plan, setPlan] = useState<PlanStep[] | null>(null);
  const [isTesting, setIsTesting] = useState(false);

  useEffect(() => {
    (async () => {
      try {
        const [settings, last] = await Promise.all([loadSettings(API()), kvGet<NotifyResult>(API(), KV.lastNotify)]);
        // Settings from the version with a target picker can name other targets; this version uses
        // system_email only, so the form starts from just that (saving removes the others, after confirmation).
        const normalized = withRecipients(settings, emailTarget(settings).to ?? '');
        setSaved(settings);
        setForm({ ...normalized, appUrl: settings.appUrl || guessAppUrl() });
        setLastNotify(last);
      } catch (err) {
        setLoadError((err as Error).message);
        setSaved(DEFAULT_SETTINGS);
      }
    })();
    void checkSystemEmail(API()).then((check) => {
      setHasSystemEmail(check.found);
      setSeenTargets(check.seen.map((t) => t.id));
      if (check.problems.length > 0) setTargetsError(check.problems.join(' '));
    });
  }, []);

  const errors = useMemo(() => validate(form), [form]);
  const hasErrors = Object.keys(errors).length > 0;
  const isDirty = !!saved && JSON.stringify(saved) !== JSON.stringify(form);
  const shown = showErrors ? errors : {};
  const set = <K extends keyof Settings>(key: K, value: Settings[K]) => setForm((f) => ({ ...f, [key]: value }));
  const recipients = emailTarget(form).to ?? '';
  const setRecipients = (to: string) => setForm((f) => withRecipients(f, to));

  const finishSave = async (next: Settings) => {
    await kvPut(API(), KV.settings, next);
    setSaved(next);
    setForm(next);
    setShowErrors(false);
  };

  const onSave = async () => {
    setShowErrors(true);
    if (hasErrors) return;
    const next = withRecipients(form, parseRecipients(recipients).join(', '));
    setIsPlanning(true);
    try {
      const steps = await planNotifications(API(), next);
      if (steps.length === 0) {
        await finishSave(next);
        Toast.success('Email settings saved.');
      } else {
        setForm(next);
        setPlan(steps);
      }
    } catch (err) {
      Toast.error(`Could not check the email setup in Cribl: ${(err as Error).message}`, { duration: 0 });
    } finally {
      setIsPlanning(false);
    }
  };

  const onConfirm = async () => {
    const steps = plan ?? [];
    setPlan(null);
    setIsSaving(true);
    try {
      await applyPlan(API(), form, steps);
      await finishSave(form);
      Toast.success(
        form.notificationsEnabled
          ? `Email is set up. Cribl emails the report ${describeFrequency(form)} when packs need an update.`
          : 'The email report is turned off.',
      );
    } catch (err) {
      Toast.error(`Could not finish setting up email. ${(err as Error).message}`, { duration: 0 });
    } finally {
      setIsSaving(false);
    }
  };

  const onCancel = () => {
    if (saved) setForm({ ...withRecipients(saved, emailTarget(saved).to ?? ''), appUrl: saved.appUrl || guessAppUrl() });
    setShowErrors(false);
  };

  const onTest = async () => {
    const to = parseRecipients(recipients);
    if (errors.recipients || to.length === 0) {
      setShowErrors(true);
      if (!errors.recipients) Toast.error('Add at least one recipient to send a test email.');
      return;
    }
    setIsTesting(true);
    try {
      await testNotificationTarget(API(), emailTarget(form));
      Toast.success(`Cribl sent a test email to ${to.join(', ')}. Check your Spam folder if it doesn't arrive.`);
    } catch (err) {
      Toast.error(`The test email failed: ${(err as Error).message}`, { duration: 0 });
    } finally {
      setIsTesting(false);
    }
  };

  if (!saved) {
    return (
      <div className="span-8">
        <SkeletonGroup.Input />
      </div>
    );
  }

  return (
    <div className="span-8 stack-lg">
      {loadError && (
        <Alert appearance="danger" title="Could not load saved settings">
          {loadError}
        </Alert>
      )}
      {hasSystemEmail === false && (
        <Alert appearance="warning" title="The app can't see Cribl.Cloud email (system_email)">
          {`Cribl didn't return a Notification Target named system_email to the app. ${
            seenTargets.length > 0
              ? `The targets the app can see are: ${seenTargets.join(', ')}.`
              : 'The app can see no Notification Targets at all.'
          } Select Send test email to find out whether Cribl can send through it anyway. If the test fails, check Cribl Search > Settings > Notification Targets for system_email; it's available on Cribl.Cloud Enterprise plans, and Cribl Support can turn it on.`}
        </Alert>
      )}
      {targetsError && (
        <Alert appearance="warning" title="Could not check for Cribl.Cloud email">
          {targetsError}
        </Alert>
      )}
      <Card>
        <Card.Header>
          <Card.Title>Email report</Card.Title>
          <Card.Description>
            Emails the pack report through Cribl.Cloud's built-in email (the system_email Notification Target) at 8:00 AM Eastern Time, with a link back to this app. It covers the check that runs every morning just before, and is sent only when packs need an update.
          </Card.Description>
        </Card.Header>
        <Card.Content>
          <div className="stack-lg">
            <label className="switch-row">
              <Switch
                aria-label="Send the report by email"
                checked={form.notificationsEnabled}
                onChange={(e) => set('notificationsEnabled', e.target.checked)}
              />
              <Text>Send the report by email</Text>
            </label>
            <div className="stack-xs">
              <Label id="email-frequency-label">Frequency</Label>
              <RadioGroup
                aria-labelledby="email-frequency-label"
                name="email-frequency"
                layout="vertical"
                value={form.frequency}
                onChange={(e) => set('frequency', e.target.value as EmailFrequency)}
              >
                {EMAIL_FREQUENCIES.map((f) => (
                  <Radio key={f} value={f}>
                    {FREQUENCY_LABELS[f]}
                  </Radio>
                ))}
              </RadioGroup>
            </div>
            <div className="send-time-row">
              <SelectField
                label="Send time"
                items={Array.from({ length: 24 }, (_, i) => ({
                  id: String(i),
                  label: `${i % 12 || 12}:00 ${i < 12 ? 'AM' : 'PM'}`,
                }))}
                value={String(form.sendHour)}
                onChange={(v) => v != null && set('sendHour', Number(v))}
              />
              <SelectField
                label="Timezone"
                items={TIMEZONES}
                value={form.sendTz}
                onChange={(v) => v != null && set('sendTz', String(v))}
              />
            </div>
            <TextField
              label="Recipients"
              helperText={shown.recipients ?? 'Separate addresses with commas.'}
              appearance={shown.recipients ? 'danger' : 'default'}
              placeholder="admin@example.com, platform-team@example.com"
              value={recipients}
              onChange={setRecipients}
            />
            <TextField
              label="App URL"
              helperText={
                shown.appUrl ??
                "Used for the link in the email. Open this app in Cribl, then copy the URL from your browser's address bar."
              }
              appearance={shown.appUrl ? 'danger' : 'default'}
              placeholder="https://main-yourorg.cribl.cloud/apps/pack-app-minder"
              value={form.appUrl}
              onChange={(v) => set('appUrl', v)}
            />
            <label className="switch-row">
              <Switch
                aria-label="Also send when everything is up to date"
                checked={form.sendWhenUpToDate}
                onChange={(e) => set('sendWhenUpToDate', e.target.checked)}
              />
              <Text>Also send when everything is up to date</Text>
            </label>
          </div>
        </Card.Content>
      </Card>

      <Card>
        <Card.Header>
          <Card.Title>Test email</Card.Title>
          <Card.Description>
            Cribl sends its standard test message to the recipients above, through system_email. It doesn't include the
            report.
          </Card.Description>
          <Card.Action>
            <Button size="sm" pending={isTesting} onClick={() => void onTest()}>
              Send test email
            </Button>
          </Card.Action>
        </Card.Header>
        <Card.Content>
          <Text color={lastNotify && !lastNotify.ok ? 'attention' : 'subtle'}>
            {lastNotify
              ? `Last report: ${formatDateTime(lastNotify.at)}. ${lastNotify.message}`
              : 'No report has been handed to Cribl yet.'}
          </Text>
        </Card.Content>
      </Card>

      <div className="row-end">
        <Button variant="secondary" disabled={!isDirty || isSaving || isPlanning} onClick={onCancel}>
          Cancel
        </Button>
        <Button variant="primary" pending={isSaving || isPlanning} disabled={!isDirty} onClick={() => void onSave()}>
          Save
        </Button>
      </div>

      <Modal
        isOpen={plan !== null}
        onIsOpenChange={(open) => !open && setPlan(null)}
        title="Change the email setup in Cribl?"
        confirmButtonText="Save and apply"
        onClose={() => setPlan(null)}
        onConfirm={() => void onConfirm()}
      >
        <div className="stack">
          <Text>Saving makes these changes in your Cribl.Cloud organization:</Text>
          <ul className="stack bullets">
            {plan?.map((step) => (
              <li key={step.label}>
                <Text variant={step.kind === 'deleteNotification' ? 'body-md-semibold' : 'body-md-normal'}>{step.label}</Text>
              </li>
            ))}
          </ul>
          <Text color="subtle">
            {`The app changes only its own saved search (${REPORT_SEARCH_ID}) and its notifications.`}
          </Text>
        </div>
      </Modal>
    </div>
  );
}

const CHECK_HOURS = Array.from({ length: 24 }, (_, i) => ({
  id: String(i),
  label: `${String(i === 0 ? 12 : i > 12 ? i - 12 : i).padStart(2, '0')}:00 ${i < 12 ? 'AM' : 'PM'}`,
}));

const CHECK_MINUTES = [
  { id: '0', label: ':00' },
  { id: '15', label: ':15' },
  { id: '30', label: ':30' },
  { id: '45', label: ':45' },
];

function ScheduleSettings() {
  const { report } = useReport();
  const [settings, setSettings] = useState<Settings>();
  const [hour, setHour] = useState(DEFAULT_SETTINGS.checkHour);
  const [minute, setMinute] = useState(DEFAULT_SETTINGS.checkMinute);
  const [tz, setTz] = useState(DEFAULT_SETTINGS.checkTz);
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    loadSettings(API()).then((s) => {
      setSettings(s);
      setHour(s.checkHour);
      setMinute(s.checkMinute);
      setTz(s.checkTz);
    }, () => undefined);
  }, []);

  const isDirty = settings != null && (hour !== settings.checkHour || minute !== settings.checkMinute || tz !== settings.checkTz);

  const onSave = async () => {
    setIsSaving(true);
    try {
      const cron = checkCron({ checkHour: hour, checkMinute: minute, checkTz: tz });
      await updateCheckSchedule(API(), cron);
      const updated = { ...settings!, checkHour: hour, checkMinute: minute, checkTz: tz };
      await kvPut(API(), KV.settings, updated);
      setSettings(updated);
      const display = `${String(hour === 0 ? 12 : hour > 12 ? hour - 12 : hour)}:${String(minute).padStart(2, '0')} ${hour < 12 ? 'AM' : 'PM'}`;
      Toast.success(`Daily check rescheduled to ${display} ${formatTzLabel(tz)}.`);
    } catch (err) {
      Toast.error(`Could not update the schedule. ${(err as Error).message}`, { duration: 0 });
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="span-8 stack-lg">
      <Card>
        <Card.Header>
          <Card.Title>Update check schedule</Card.Title>
          <Card.Description>
            The daily check runs as a scheduled backend function. Choose when it runs.
          </Card.Description>
        </Card.Header>
        <Card.Content>
          <div className="stack-lg">
            <div className="send-time-row">
              <SelectField
                label="Hour"
                items={CHECK_HOURS}
                value={String(hour)}
                onChange={(v) => v != null && setHour(Number(v))}
              />
              <SelectField
                label="Minute"
                items={CHECK_MINUTES}
                value={String(minute)}
                onChange={(v) => v != null && setMinute(Number(v))}
              />
            </div>
            <SelectField
              label="Timezone"
              items={TIMEZONES}
              value={tz}
              onChange={(v) => v != null && setTz(String(v))}
            />
            <TextField label="Next scheduled check" value={formatDateTime(nextDailyRun({ checkHour: hour, checkMinute: minute, checkTz: tz }))} readOnly />
            <TextField
              label="Last check"
              value={report ? `${formatDateTime(report.checkedAt)} (${report.trigger === 'manual' ? 'Check now' : 'scheduled'})` : 'Never'}
              readOnly
            />
          </div>
        </Card.Content>
      </Card>
      <div className="row-end">
        <Button variant="secondary" disabled={!isDirty || isSaving} onClick={() => { if (settings) { setHour(settings.checkHour); setMinute(settings.checkMinute); setTz(settings.checkTz); } }}>
          Cancel
        </Button>
        <Button variant="primary" pending={isSaving} disabled={!isDirty} onClick={() => void onSave()}>
          Save
        </Button>
      </div>
    </div>
  );
}

export default function SettingsPage({ tab }: { tab: Tab }) {
  return (
    <>
      <div className="page-header">
        <PageHeader
          breadcrumbs={
            <Breadcrumbs>
              <Breadcrumb>Settings</Breadcrumb>
            </Breadcrumbs>
          }
          navigation={
            <TabNav
              aria-label="Settings sections"
              activeKey={tab}
              items={[
                { key: 'email', name: 'Email', href: '/settings' },
                { key: 'schedule', name: 'Schedule', href: '/settings/schedule' },
              ]}
            />
          }
        />
      </div>
      <div className="page-grid">{tab === 'email' ? <NotificationSettings /> : <ScheduleSettings />}</div>
    </>
  );
}
