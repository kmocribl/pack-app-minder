import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Alert,
  Breadcrumb,
  Breadcrumbs,
  Button,
  ButtonLink,
  Card,
  EmptyState,
  ListItem,
  PageHeader,
  Skeleton,
  Table,
  Tag,
  Text,
  defineColumns,
} from '@capra/core';
import { ReloadOutlined } from '@capra/icons';
import { loadSettings, type Settings, type Suggestion, type UpdateItem } from '../../backend/lib/minder.ts';
import { API, formatDateTime, useReport } from '../report';
import { useHostTheme } from '../host-theme';
import { nextDailyRun } from '../schedule';
import { groupLabel, groupLabels, useGroup } from '../group';

type PreviewColumn = 'name' | 'group' | 'currentVersion' | 'latestVersion';

function Metric({ label, value, isLoading }: { label: string; value: string; isLoading: boolean }) {
  return (
    <Card>
      <Card.Content>
        <Text variant="body-sm-normal" color="subtle">
          {label}
        </Text>
        <div className="metric-value">{isLoading ? <Skeleton /> : <Text variant="metric-md">{value}</Text>}</div>
      </Card.Content>
    </Card>
  );
}

function UpdatesPreview({
  title,
  items,
  href,
  isLoading,
  showGroup = false,
}: {
  title: string;
  items: UpdateItem[];
  href: string;
  isLoading: boolean;
  showGroup?: boolean;
}) {
  const theme = useHostTheme();
  const { groups } = useGroup();
  const columns = useMemo(
    () =>
      defineColumns<UpdateItem>([
        { id: 'name', label: 'Name' },
        {
          id: 'group',
          label: 'Worker Group / Fleet',
          render: (_value, item) => (item.group ? groupLabel(item.group, groups) : ''),
        },
        { id: 'currentVersion', label: 'Current version' },
        { id: 'latestVersion', label: 'Latest version' },
      ]),
    [groups],
  );
  const visibleColumns: PreviewColumn[] = showGroup
    ? ['name', 'group', 'currentVersion', 'latestVersion']
    : ['name', 'currentVersion', 'latestVersion'];
  return (
    <Card>
      <Card.Header>
        <Card.Title>{title}</Card.Title>
        <Card.Action>
          <ButtonLink href={href} variant="tertiary" size="sm">
            View all
          </ButtonLink>
        </Card.Action>
      </Card.Header>
      <Card.Content>
        {!isLoading && items.length === 0 ? (
          <EmptyState
            illustration="Celebration"
            theme={theme}
            title="Everything is up to date"
            description="No newer versions are available in the Cribl Marketplace."
          />
        ) : (
          <Table
            aria-label={title}
            columns={columns}
            visibleColumns={visibleColumns}
            items={items.slice(0, 5)}
            density="compact"
            isLoading={isLoading}
          />
        )}
      </Card.Content>
    </Card>
  );
}

const KEYWORD_LABELS: Record<string, string> = {
  aws: 'AWS', gcp: 'GCP', netflow: 'NetFlow', 'office 365': 'Office 365', opentelemetry: 'OpenTelemetry', otel: 'OpenTelemetry',
  cloudtrail: 'CloudTrail', crowdstrike: 'CrowdStrike', sentinelone: 'SentinelOne', 'big ip': 'BIG-IP', f5: 'F5',
  servicenow: 'ServiceNow', openai: 'OpenAI', llm: 'LLM', dns: 'DNS', dhcp: 'DHCP', ocsf: 'OCSF', vmware: 'VMware',
  'new relic': 'New Relic', 'sumo logic': 'Sumo Logic', xsiam: 'XSIAM', mysql: 'MySQL', postgres: 'PostgreSQL',
  gpu: 'GPU', 'universal forwarder': 'Universal Forwarder', guardduty: 'GuardDuty',
};

function keywordLabel(phrase: string): string {
  return KEYWORD_LABELS[phrase] ?? phrase.replace(/\b[a-z]/g, (c) => c.toUpperCase());
}

function SuggestionsCard({
  title,
  noun,
  items,
  isLoading,
  emptyDescription,
  showGroups = false,
}: {
  title: string;
  noun: string;
  items: Suggestion[];
  isLoading: boolean;
  emptyDescription: string;
  showGroups?: boolean;
}) {
  const theme = useHostTheme();
  const { groups } = useGroup();
  return (
    <Card>
      <Card.Header>
        <Card.Title>{title}</Card.Title>
        <Card.Description>{`Marketplace ${noun} that match your configured Sources, Destinations, and datasets.`}</Card.Description>
      </Card.Header>
      <Card.Content>
        {isLoading && items.length === 0 ? (
          <div className="stack">
            <Skeleton />
            <Skeleton />
            <Skeleton />
          </div>
        ) : items.length === 0 ? (
          <EmptyState illustration="PottedPlant" theme={theme} title={`No suggested ${noun}`} description={emptyDescription} />
        ) : (
          <ul className="suggestion-list">
            {items.map((item) => (
              <ListItem key={item.id}>
                <ListItem.Content>
                  <ListItem.Label>{item.name}</ListItem.Label>
                  <ListItem.Description>
                    {showGroups && item.groups.length > 0 && (
                      <span className="suggestion-text">{`(${groupLabels(item.groups, groups)})`}</span>
                    )}
                    {item.description && <span className="suggestion-text suggestion-clamp">{item.description}</span>}
                    <span className="suggestion-text">
                      Based on {item.reasons[0]}
                      {item.reasons.length > 1 ? ` and ${item.reasons.length - 1} more` : ''}.
                    </span>
                  </ListItem.Description>
                </ListItem.Content>
                <ListItem.Trailing>
                  <div className="row">
                    {item.matched.slice(0, 2).map((m) => (
                      <Tag key={m} size="sm">
                        {keywordLabel(m)}
                      </Tag>
                    ))}
                    {item.byCribl && (
                      <Tag size="sm" color="criblTeal">
                        By Cribl
                      </Tag>
                    )}
                  </div>
                </ListItem.Trailing>
              </ListItem>
            ))}
          </ul>
        )}
      </Card.Content>
    </Card>
  );
}

export default function OverviewPage() {
  const navigate = useNavigate();
  const { report, isLoading, isChecking, loadError, checkNow, suggestions, isSuggesting } = useReport();
  const [settings, setSettings] = useState<Settings>();

  useEffect(() => {
    loadSettings(API()).then(setSettings, () => undefined);
  }, []);

  const busy = isLoading || (isChecking && !report);
  // The Overview always covers every Worker Group and Fleet.
  const packs = report?.packs ?? [];

  return (
    <>
      <div className="page-header">
        <PageHeader
          breadcrumbs={
            <Breadcrumbs>
              <Breadcrumb>Overview</Breadcrumb>
            </Breadcrumbs>
          }
          actions={
            <>
              <Text variant="body-sm-normal" color="subtle">
                Last checked {formatDateTime(report?.checkedAt)}
              </Text>
              <Button size="sm" variant="primary" leadingIcon={ReloadOutlined} pending={isChecking} onClick={() => void checkNow()}>
                Check now
              </Button>
            </>
          }
        />
      </div>
      <div className="page-grid">
        {settings && !settings.notificationsEnabled && (
          <div className="span-12">
            <Alert
              appearance="info"
              title="The email report is off"
              action={{ label: 'Set up email', onClick: () => navigate('/settings') }}
            >
              Get this report by email every day, with a link straight back to this app.
            </Alert>
          </div>
        )}
        {loadError && (
          <div className="span-12">
            <Alert appearance="danger" title="The check could not finish">
              {loadError}
            </Alert>
          </div>
        )}
        {report && report.errors.length > 0 && (
          <div className="span-12">
            <Alert appearance="warning" title="Some items could not be checked">
              {report.errors.join(' ')}
            </Alert>
          </div>
        )}

        <div className="span-4">
          <Metric label="Pack updates available" value={String(packs.length)} isLoading={busy} />
        </div>
        <div className="span-4">
          <Metric label="Installed packs checked" value={String(report?.installedPacks ?? 0)} isLoading={busy} />
        </div>
        <div className="span-4">
          <Metric label="Next scheduled check" value={formatDateTime(nextDailyRun())} isLoading={false} />
        </div>

        <div className="span-12">
          <UpdatesPreview title="Packs with updates" items={packs} href="/packs" isLoading={busy} showGroup />
        </div>
        <div className="span-12">
          <SuggestionsCard
            title="Suggested packs"
            noun="packs"
            items={suggestions?.packs ?? []}
            showGroups
            isLoading={isSuggesting || !suggestions}
            emptyDescription="None of the Marketplace packs you haven't installed match your Sources, Destinations, or datasets."
          />
        </div>
        {suggestions && suggestions.errors.length > 0 && (
          <div className="span-12">
            <Alert appearance="warning" title="Suggestions may be incomplete">
              {suggestions.errors.join(' ')}
            </Alert>
          </div>
        )}
      </div>
    </>
  );
}
