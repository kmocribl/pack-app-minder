import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Alert,
  Breadcrumb,
  Breadcrumbs,
  Button,
  Card,
  EmptyState,
  Modal,
  PageHeader,
  SelectField,
  Skeleton,
  Tag,
  Text,
  Toast,
} from '@capra/core';
import { Edge, ReloadOutlined, Search, Stream } from '@capra/icons';
import { installPack, loadSettings, type Product, type Settings, type Suggestion } from '../../backend/lib/minder.ts';
import { API, formatDateTime, useReport } from '../report';
import { useHostTheme } from '../host-theme';
import { nextDailyRun } from '../schedule';
import { groupLabel, groupLabels, useGroup } from '../group';

function Metric({ label, value, isLoading, onClick }: { label: string; value: string; isLoading: boolean; onClick?: () => void }) {
  return (
    <Card>
      <Card.Content>
        <div className={onClick ? 'metric-clickable' : undefined} onClick={onClick} role={onClick ? 'button' : undefined} tabIndex={onClick ? 0 : undefined} onKeyDown={onClick ? (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onClick(); } } : undefined}>
          <Text variant="body-sm-normal" color="subtle">
            {label}
          </Text>
          <div className="metric-value">{isLoading ? <Skeleton /> : <Text variant="metric-md">{value}</Text>}</div>
        </div>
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

const PRODUCT_ICONS: Record<Product, React.ComponentType> = { stream: Stream, edge: Edge, search: Search, lake: Search };
const PRODUCT_ORDER: Product[] = ['stream', 'edge', 'search'];

function SuggestionsCard({
  title,
  noun,
  items,
  isLoading,
  emptyDescription,
  showGroups = false,
  onInstall,
  installing,
}: {
  title: string;
  noun: string;
  items: Suggestion[];
  isLoading: boolean;
  emptyDescription: string;
  showGroups?: boolean;
  onInstall: (item: Suggestion) => void;
  installing: Set<string>;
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
              <li key={item.id} className="suggestion-row">
                <div className="suggestion-content">
                  <div className="suggestion-header">
                    <Text variant="body-md-semibold">{item.name}</Text>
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
                      <Button size="sm" variant="secondary" pending={installing.has(item.id)} onClick={() => onInstall(item)}>
                        Install
                      </Button>
                    </div>
                  </div>
                  {showGroups && item.groups.length > 0 && (
                    <span className="suggestion-text">{`(${groupLabels(item.groups, groups)})`}</span>
                  )}
                  {item.description && <span className="suggestion-text suggestion-clamp">{item.description}</span>}
                  <div className="suggestion-footer">
                    <span className="suggestion-text">
                      Based on {item.reasons[0]}
                      {item.reasons.length > 1 ? ` and ${item.reasons.length - 1} more` : ''}.
                    </span>
                    {item.products && item.products.length > 0 && (
                      <div className="row">
                        {PRODUCT_ORDER.filter((p) => item.products!.includes(p)).map((p) => {
                          const Icon = PRODUCT_ICONS[p];
                          return <span key={p} className="product-icon"><Icon /></span>;
                        })}
                      </div>
                    )}
                  </div>
                </div>
              </li>
            ))}
          </ul>
        )}
      </Card.Content>
    </Card>
  );
}

export default function OverviewPage() {
  const navigate = useNavigate();
  const { report, isLoading, isChecking, loadError, checkNow, suggestions, isSuggesting, refreshSuggestions } = useReport();
  const [settings, setSettings] = useState<Settings>();
  const { groups } = useGroup();

  useEffect(() => {
    loadSettings(API()).then(setSettings, () => undefined);
  }, []);

  const busy = isLoading || (isChecking && !report);
  const packs = useMemo(() => report?.packs ?? [], [report?.packs]);

  const updatesByGroup = useMemo(() => {
    const counts = new Map<string, number>();
    for (const p of packs) {
      const key = p.group ?? '';
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    const knownGroups = groups.length ? groups : report?.groups ?? [];
    const allGroupIds = new Set([...counts.keys(), ...knownGroups.map((g) => g.id)]);
    const productOrder: Record<string, number> = { stream: 0, edge: 1, search: 2, lake: 3 };
    return [...allGroupIds]
      .map((id) => {
        const g = knownGroups.find((x) => x.id === id);
        return { id, label: groupLabel(id, knownGroups), count: counts.get(id) ?? 0, product: g?.product ?? 'stream' };
      })
      .filter((g) => g.count > 0)
      .sort((a, b) => (productOrder[a.product] ?? 9) - (productOrder[b.product] ?? 9) || a.label.localeCompare(b.label));
  }, [packs, report?.groups, groups]);

  const sortedSuggestions = useMemo(() => {
    const items = suggestions?.packs ?? [];
    const rank = (s: Suggestion) => {
      const p = s.products ?? [];
      const hasStream = p.includes('stream');
      const hasEdge = p.includes('edge');
      const hasSearch = p.includes('search');
      if (hasStream && hasEdge) return 0;
      if (hasStream) return 1;
      if (hasSearch) return 2;
      if (hasEdge) return 3;
      return 4;
    };
    return [...items].sort((a, b) => rank(a) - rank(b));
  }, [suggestions?.packs]);

  // Install flow state
  const [confirmItem, setConfirmItem] = useState<Suggestion | null>(null);
  const [installGroup, setInstallGroup] = useState<string>('');
  const [installing, setInstalling] = useState<Set<string>>(new Set());

  const isSearchOnly = (item: Suggestion) => {
    const p = item.products ?? [];
    return p.length === 1 && p[0] === 'search';
  };

  const groupOptions = useMemo(() => {
    if (!confirmItem) return [];
    if (isSearchOnly(confirmItem)) {
      return [{ id: 'default_search', label: groupLabel('default_search', groups) }];
    }
    const compatible = groups.filter((g) => g.product !== 'search');
    return compatible.map((g) => ({ id: g.id, label: groupLabel(g.id, groups) })).sort((a, b) => a.label.localeCompare(b.label));
  }, [confirmItem, groups]);

  const handleInstallClick = useCallback((item: Suggestion) => {
    setConfirmItem(item);
    if (isSearchOnly(item)) {
      setInstallGroup('default_search');
    } else {
      const compatible = groups.filter((g) => g.product !== 'search');
      setInstallGroup(compatible[0]?.id ?? '');
    }
  }, [groups]);

  const runInstall = useCallback(async (item: Suggestion, groupId: string) => {
    setInstalling((prev) => new Set(prev).add(item.id));
    try {
      await installPack(API(), groupId, item.source);
      Toast.success(`Installed ${item.name} in ${groupLabel(groupId, groups)}.`, { duration: 5000 });
      void refreshSuggestions();
      void checkNow();
    } catch (err) {
      Toast.error(`Could not install ${item.name}. ${err instanceof Error ? err.message : String(err)}`, { duration: 8000 });
    } finally {
      setInstalling((prev) => {
        const next = new Set(prev);
        next.delete(item.id);
        return next;
      });
    }
  }, [groups, refreshSuggestions, checkNow]);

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
          <Metric label="Pack updates available" value={String(packs.length)} isLoading={busy} onClick={() => navigate('/packs')} />
        </div>
        <div className="span-4">
          <Metric label="Installed packs checked" value={String(report?.installedPacks ?? 0)} isLoading={busy} />
        </div>
        <div className="span-4">
          <Metric label="Next scheduled check" value={formatDateTime(nextDailyRun(settings))} isLoading={false} onClick={() => navigate('/settings/schedule')} />
        </div>

        {updatesByGroup.length > 0 && (
          <div className="span-12 metric-row">
            {updatesByGroup.map((g) => (
              <Metric key={g.id} label={g.label} value={String(g.count)} isLoading={busy} onClick={() => navigate(`/packs?expand=${encodeURIComponent(g.id)}`)} />
            ))}
          </div>
        )}
        <div className="span-12">
          <SuggestionsCard
            title="Suggested packs"
            noun="packs"
            items={sortedSuggestions}
            showGroups
            isLoading={isSuggesting || !suggestions}
            emptyDescription="None of the Marketplace packs you haven't installed match your Sources, Destinations, or datasets."
            onInstall={handleInstallClick}
            installing={installing}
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

      <Modal
        isOpen={confirmItem !== null}
        onIsOpenChange={(open) => !open && setConfirmItem(null)}
        title={`Install ${confirmItem?.name}?`}
        confirmButtonText="Install"
        onClose={() => setConfirmItem(null)}
        onConfirm={() => {
          if (!confirmItem || !installGroup) return;
          const item = confirmItem;
          const group = installGroup;
          setConfirmItem(null);
          void runInstall(item, group);
        }}
      >
        <div className="stack">
          <Text>
            This will install <strong>{confirmItem?.name}</strong> v{confirmItem?.version} from the Cribl Marketplace.
          </Text>
          {confirmItem && isSearchOnly(confirmItem) ? (
            <Text>
              This pack will be installed in <strong>Search</strong>.
            </Text>
          ) : groupOptions.length > 1 ? (
            <SelectField
              label="Install in"
              value={installGroup}
              items={groupOptions.map((g) => ({ id: g.id, label: g.label }))}
              onChange={(v) => v != null && setInstallGroup(String(v))}
            />
          ) : (
            <Text>
              Worker Group / Fleet: <strong>{groupOptions[0]?.label ?? installGroup}</strong>
            </Text>
          )}
          {!(confirmItem && isSearchOnly(confirmItem)) && (
            <Text variant="body-md-semibold">
              After installing, you will need to commit and deploy the Worker Group or Fleet so the pack reaches your Workers.
            </Text>
          )}
        </div>
      </Modal>
    </>
  );
}
