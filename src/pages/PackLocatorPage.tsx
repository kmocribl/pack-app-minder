import { useCallback, useMemo, useState } from 'react';
import {
  Alert,
  Breadcrumb,
  Breadcrumbs,
  Button,
  Card,
  Checkbox,
  EmptyState,
  Modal,
  PageHeader,
  Pill,
  SelectField,
  Text,
  Toast,
} from '@capra/core';
import { Edge, ReloadOutlined, Search, Stream } from '@capra/icons';
import type { InstalledPackInfo, Product, UpdateItem } from '../../backend/lib/minder.ts';
import { formatDateTime, useReport } from '../report';
import { useHostTheme } from '../host-theme';
import { groupLabel, useGroup } from '../group';

const SOURCE_LABELS = { marketplace: 'Marketplace', git: 'Git', other: 'Local' } as const;
const PRODUCT_ICONS: Record<Product, React.ComponentType> = { stream: Stream, edge: Edge, search: Search, lake: Search };
const PRODUCT_ORDER: Record<Product, number> = { stream: 0, edge: 1, search: 2, lake: 3 };

export default function PackLocatorPage() {
  const theme = useHostTheme();
  const { report, isLoading, isChecking, checkNow, upgrade } = useReport();
  const { groups } = useGroup();
  const [selectedPack, setSelectedPack] = useState<string | null>(null);
  const [selectedCards, setSelectedCards] = useState<Set<string>>(new Set());
  const [confirmItems, setConfirmItems] = useState<InstalledPackInfo[] | null>(null);
  const [upgrading, setUpgrading] = useState<Set<string>>(new Set());

  const allPacks = useMemo(() => report?.allPacks ?? [], [report?.allPacks]);

  const packOptions = useMemo(() => {
    const seen = new Map<string, string>();
    for (const p of allPacks) {
      const key = p.catalogName || p.packId;
      if (!seen.has(key)) seen.set(key, p.name);
    }
    return [...seen.entries()]
      .map(([id, name]) => ({ id, label: id !== name ? `${name}  (${id})` : name }))
      .sort((a, b) => a.label.localeCompare(b.label));
  }, [allPacks]);

  const productOf = useCallback(
    (groupId: string): Product => {
      const g = groups.find((x) => x.id === groupId);
      return g?.product ?? (groupId === 'default_search' ? 'search' : 'stream');
    },
    [groups],
  );

  const instances = useMemo(
    () =>
      (selectedPack ? allPacks.filter((p) => (p.catalogName || p.packId) === selectedPack) : [])
        .sort((a, b) => (PRODUCT_ORDER[productOf(a.group)] ?? 9) - (PRODUCT_ORDER[productOf(b.group)] ?? 9) || a.group.localeCompare(b.group)),
    [allPacks, selectedPack, productOf],
  );

  const upgradable = useMemo(
    () => instances.filter((p) => p.latestVersion && (p.marketplaceSource || p.installedFrom === 'marketplace')),
    [instances],
  );

  const hasNonMarketplace = useMemo(
    () => instances.some((p) => p.installedFrom !== 'marketplace'),
    [instances],
  );

  const label = useCallback((group: string) => groupLabel(group, groups), [groups]);

  const toUpdateItem = useCallback(
    (p: InstalledPackInfo): UpdateItem | undefined => {
      const existing = report?.packs.find((u) => u.itemId === p.packId && u.group === p.group);
      if (existing) return existing;
      if (p.latestVersion && p.marketplaceSource) {
        return {
          id: `pack:${p.group}:${p.packId}`,
          kind: 'pack',
          itemId: p.packId,
          group: p.group,
          name: p.name,
          currentVersion: p.version,
          latestVersion: p.latestVersion,
          source: p.marketplaceSource,
          byCribl: false,
        };
      }
      return undefined;
    },
    [report?.packs],
  );

  const selectedUpgradable = useMemo(
    () => upgradable.filter((p) => selectedCards.has(`${p.packId}:${p.group}`)),
    [upgradable, selectedCards],
  );

  const toggleCard = (key: string) => {
    setSelectedCards((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const selectAll = () => {
    setSelectedCards(new Set(upgradable.map((p) => `${p.packId}:${p.group}`)));
  };

  const clearSelection = () => setSelectedCards(new Set());

  const runUpgrades = async (targets: InstalledPackInfo[]) => {
    const toUpgrade = targets.map((t) => toUpdateItem(t)).filter((u): u is UpdateItem => !!u);
    if (toUpgrade.length === 0) return;

    setUpgrading(new Set(toUpgrade.map((u) => u.id)));
    const failed: string[] = [];
    let succeeded = 0;
    for (const item of toUpgrade) {
      try {
        await upgrade(item);
        succeeded++;
      } catch (err) {
        failed.push(`${item.name}: ${(err as Error).message}`);
      } finally {
        setUpgrading((prev) => {
          const next = new Set(prev);
          next.delete(item.id);
          return next;
        });
      }
    }
    setSelectedCards(new Set());
    if (succeeded > 0) {
      const affectedGroups = [...new Set(toUpgrade.filter((t) => t.group && t.group !== 'default_search').map((t) => t.group))];
      Toast.success(
        `Upgraded ${succeeded} ${succeeded === 1 ? 'instance' : 'instances'}.` +
          (affectedGroups.length
            ? ` Commit and deploy ${affectedGroups.map((g) => label(g!)).join(', ')} so Workers pick up the new version.`
            : ''),
      );
    }
    if (failed.length > 0) {
      Toast.error(`Could not upgrade ${failed.length} ${failed.length === 1 ? 'instance' : 'instances'}. ${failed.join(' ')}`, {
        duration: 0,
      });
    }
  };

  const describe = (p: InstalledPackInfo) => {
    const action = p.installedFrom !== 'marketplace' ? 'Switch to Marketplace' : 'Upgrade';
    return `${action}: ${p.name} in ${label(p.group)}: ${p.version} → ${p.latestVersion}`;
  };

  return (
    <>
      <div className="page-header">
        <PageHeader
          breadcrumbs={
            <Breadcrumbs>
              <Breadcrumb>Pack Locator</Breadcrumb>
            </Breadcrumbs>
          }
          actions={
            <>
              <Text variant="body-sm-normal" color="subtle">
                Last checked {formatDateTime(report?.checkedAt)}
              </Text>
              <Button size="sm" leadingIcon={ReloadOutlined} pending={isChecking} onClick={() => void checkNow()}>
                Check now
              </Button>
            </>
          }
        />
      </div>
      <div className="page-grid">
        <div className="span-12">
          <div className="pack-locator-select">
            <SelectField
              label="Installed pack"
              placeholder="Select a pack"
              items={packOptions}
              canSearch
              searchPlaceholder="Search packs"
              value={selectedPack ?? undefined}
              onChange={(val: unknown) => {
                setSelectedPack(val ? String(val) : null);
                setSelectedCards(new Set());
              }}
            />
          </div>
        </div>

        {selectedPack && instances.length === 0 && !isLoading && (
          <div className="span-12">
            <EmptyState
              size="lg"
              illustration="EmptyFolder"
              theme={theme}
              title="Pack not found"
              description="This pack wasn't found in any Worker Group or Fleet. Try running Check now to refresh the data."
            />
          </div>
        )}

        {selectedPack && instances.length > 0 && (
          <>
            {hasNonMarketplace && (
              <div className="span-12">
                <Alert appearance="info" title="Mixed install sources">
                  Some instances of this pack were installed outside the Marketplace (from Git or locally).
                  You can switch them to the Marketplace version if you prefer automatic update detection.
                </Alert>
              </div>
            )}

            <div className="span-12">
              <div className="stack-sm">
                <Text variant="heading-sm">{instances[0].name}</Text>
                {upgradable.length > 0 && (
                  <>
                    <div>
                      <Button
                        size="sm"
                        variant="primary"
                        disabled={selectedUpgradable.length === 0}
                        onClick={() => setConfirmItems(selectedUpgradable)}
                      >
                        {`Upgrade all selected${selectedUpgradable.length > 0 ? ` (${selectedUpgradable.length})` : ''}`}
                      </Button>
                    </div>
                    <div>
                      <Button
                        size="sm"
                        variant="tertiary"
                        onClick={selectedCards.size === upgradable.length ? clearSelection : selectAll}
                      >
                        {selectedCards.size === upgradable.length ? 'Deselect all' : 'Select all upgradable'}
                      </Button>
                    </div>
                  </>
                )}
              </div>
            </div>

            <div className="span-12">
              <div className="locator-grid">
                {instances.map((p) => {
                  const key = `${p.packId}:${p.group}`;
                  const updateItem = toUpdateItem(p);
                  const canUpgrade = !!p.latestVersion && !!updateItem;
                  const isUpgrading = updateItem ? upgrading.has(updateItem.id) : false;
                  const isNonMarketplace = p.installedFrom !== 'marketplace';

                  return (
                    <Card key={key}>
                      <div className="locator-card-body">
                        <div className="locator-card-top">
                          <div className="locator-card-header">
                            {canUpgrade && (
                              <Checkbox
                                checked={selectedCards.has(key)}
                                onChange={() => toggleCard(key)}
                              />
                            )}
                            <Text variant="body-md-semibold">{label(p.group)}</Text>
                          </div>
                          <span className="product-icon">{(() => { const g = groups.find((x) => x.id === p.group); const Icon = PRODUCT_ICONS[g?.product ?? (p.group === 'default_search' ? 'search' : 'stream')]; return <Icon />; })()}</span>
                        </div>
                        <div className="stack-xs">
                            <div><Pill>{SOURCE_LABELS[p.installedFrom ?? 'other']}</Pill></div>
                            <Text variant="body-xs-normal" color="subtle">Pack ID: {p.packId}</Text>
                            {p.catalogName && p.catalogName !== p.packId && (
                              <Text variant="body-xs-normal" color="subtle">Catalog: {p.catalogName}</Text>
                            )}
                            <Text variant="body-sm-normal" color="subtle">
                              Installed version: {p.version}
                            </Text>
                            {p.latestVersion && (
                              <Text variant="body-sm-normal" color="success">
                                {isNonMarketplace ? 'Marketplace version' : 'Update available'}: {p.latestVersion}
                              </Text>
                            )}
                            {!p.latestVersion && (
                              <Text variant="body-sm-normal" color="subtle">
                                Up to date
                              </Text>
                            )}
                        </div>
                        {canUpgrade && (
                          <div className="locator-card-actions">
                            <Button
                              size="sm"
                              variant="secondary"
                              pending={isUpgrading}
                              onClick={() => setConfirmItems([p])}
                            >
                              {isNonMarketplace ? 'Switch to Marketplace' : 'Upgrade'}
                            </Button>
                          </div>
                        )}
                      </div>
                    </Card>
                  );
                })}
              </div>
            </div>

            {upgradable.length === 0 && (
              <div className="span-12">
                <Alert appearance="success" title="All instances are up to date">
                  This pack is running the latest version in every Worker Group and Fleet.
                </Alert>
              </div>
            )}
          </>
        )}

        {!isLoading && report && allPacks.length === 0 && (
          <div className="span-12">
            <Alert appearance="info" title="Pack data not available yet">
              Click <strong>Check now</strong> to scan your Worker Groups and Fleets. The pack list will appear once the check completes.
            </Alert>
          </div>
        )}

        {!selectedPack && !isLoading && packOptions.length > 0 && (
          <div className="span-12">
            <EmptyState
              size="lg"
              illustration="EmptyFolder"
              theme={theme}
              title="Select a pack"
              description="Choose a pack from the dropdown to see which Worker Groups and Fleets it's installed in."
            />
          </div>
        )}
      </div>

      <Modal
        isOpen={confirmItems !== null}
        onIsOpenChange={(open) => !open && setConfirmItems(null)}
        title={
          confirmItems?.length === 1
            ? confirmItems[0].installedFrom !== 'marketplace'
              ? `Switch ${confirmItems[0].name} to Marketplace?`
              : `Upgrade ${confirmItems[0].name}?`
            : `Upgrade ${confirmItems?.length ?? 0} instances?`
        }
        confirmButtonText={confirmItems?.length === 1 && confirmItems[0].installedFrom !== 'marketplace' ? 'Switch to Marketplace' : 'Upgrade'}
        onClose={() => setConfirmItems(null)}
        onConfirm={() => {
          const targets = confirmItems ?? [];
          setConfirmItems(null);
          void runUpgrades(targets);
        }}
      >
        <div className="stack">
          <Text>
            The following {confirmItems?.length === 1 ? 'instance' : 'instances'} will be upgraded from the Cribl
            Marketplace:
          </Text>
          <ul className="stack bullets">
            {confirmItems?.map((item) => (
              <li key={`${item.packId}:${item.group}`}>
                <Text variant="body-md-semibold">{describe(item)}</Text>
              </li>
            ))}
          </ul>
          {confirmItems?.some((i) => i.installedFrom !== 'marketplace') && (
            <Text color="subtle">
              Non-Marketplace packs will be switched to the Marketplace version. They will no longer
              track their original source and future updates will come from the Marketplace.
            </Text>
          )}
          <Text color="subtle">
            The installed pack's default content is replaced, and its local changes are kept. You can't undo this
            from this app. To go back, reinstall the earlier version.
          </Text>
          <Text variant="body-md-semibold">
            After upgrading, you will need to commit and deploy each affected Worker Group or Fleet so the new version reaches your Workers.
          </Text>
        </div>
      </Modal>
    </>
  );
}
