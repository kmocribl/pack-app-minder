import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  Alert,
  Breadcrumb,
  Breadcrumbs,
  Button,
  Collapse,
  CollapseGroup,
  EmptyState,
  FilterToolbar,
  Modal,
  PageHeader,
  Pill,
  Table,
  Text,
  Toast,
  defineColumns,
} from '@capra/core';
import { Edge, ReloadOutlined, Search, Stream } from '@capra/icons';
import type { InstallSource, Product, UpdateItem } from '../../backend/lib/minder.ts';
import { formatDateTime, useReport } from '../report';
import { useHostTheme } from '../host-theme';
import GroupPicker from '../components/GroupPicker';
import { ALL_GROUPS, groupLabel, useGroup } from '../group';

type Selection = 'all' | Set<string | number>;
type SortDescriptor = { column: string | number; direction: 'ascending' | 'descending' };

const copy = { title: 'Packs', noun: 'pack', nouns: 'packs' };

const PRODUCT_ICONS: Record<Product, React.ComponentType> = { stream: Stream, edge: Edge, search: Search, lake: Search };
const SOURCE_LABELS: Record<InstallSource, string> = { marketplace: 'Marketplace', git: 'Git', other: 'Local' };


export default function UpdatesPage() {
  const theme = useHostTheme();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const expandGroup = searchParams.get('expand');
  const { report, isLoading, isChecking, checkNow, upgrade } = useReport();
  const [filter, setFilter] = useState('');
  const [selectedKeys, setSelectedKeys] = useState<Selection>(new Set());
  const [sortDescriptor, setSortDescriptor] = useState<SortDescriptor>({ column: 'name', direction: 'ascending' });
  const [confirmItems, setConfirmItems] = useState<UpdateItem[] | null>(null);
  const [upgrading, setUpgrading] = useState<Set<string>>(new Set());

  const { groups, selected, setSelected, selectedGroup, loadError: groupsError } = useGroup();

  useEffect(() => {
    if (expandGroup && selected !== ALL_GROUPS) setSelected(ALL_GROUPS);
  }, [expandGroup, selected, setSelected]);

  const isFiltered = selected !== ALL_GROUPS;
  const allItems = useMemo(
    () => (report?.packs ?? []).filter((p) => !isFiltered || p.group === selected),
    [report, isFiltered, selected],
  );
  const label = useCallback((group?: string) => (group ? groupLabel(group, groups) : ''), [groups]);
  const describe = (item: UpdateItem) =>
    `${item.name}${item.group ? ` (${label(item.group)})` : ''}: ${item.currentVersion} → ${item.latestVersion}`;
  const selectedName = selectedGroup ? label(selectedGroup.id) : selected;

  const items = useMemo(() => {
    const q = filter.trim().toLowerCase();
    const filtered = q
      ? allItems.filter((i) => [i.name, i.itemId, label(i.group)].some((v) => v.toLowerCase().includes(q)))
      : allItems;
    const col = String(sortDescriptor.column) as keyof UpdateItem;
    const dir = sortDescriptor.direction === 'ascending' ? 1 : -1;
    return [...filtered].sort(
      (a, b) => String(a[col] ?? '').localeCompare(String(b[col] ?? ''), undefined, { numeric: true }) * dir,
    );
  }, [allItems, filter, sortDescriptor, label]);

  /** Items grouped by Worker Group / Fleet, in label order. Only used when "All" is selected. */
  const groupedItems = useMemo(() => {
    if (isFiltered) return [];
    const byGroup = new Map<string, UpdateItem[]>();
    for (const item of items) {
      const key = item.group ?? '';
      const list = byGroup.get(key);
      if (list) list.push(item);
      else byGroup.set(key, [item]);
    }
    return [...byGroup.entries()]
      .map(([groupId, packs]) => {
        const g = groups.find((x) => x.id === groupId);
        const product: Product = g?.product ?? (groupId === 'default_search' ? 'search' : 'stream');
        return { groupId, label: label(groupId) || 'Unknown', product, packs };
      })
      .sort((a, b) => {
        const order: Product[] = ['stream', 'edge', 'search', 'lake'];
        return order.indexOf(a.product) - order.indexOf(b.product) || a.label.localeCompare(b.label);
      });
  }, [isFiltered, items, label, groups]);

  const selectedItems = useMemo(
    () => (selectedKeys === 'all' ? items : items.filter((i) => selectedKeys.has(i.id))),
    [items, selectedKeys],
  );

  const columns = useMemo(
    () =>
      defineColumns<UpdateItem>([
        {
          id: 'name',
          label: 'Pack name',
          resizing: { width: '1fr', minWidth: 200 },
          allowsSorting: true,
          render: (_value, item) => (
            <span className="name-cell">
              {item.name}
              <Text variant="body-xs-normal" color="subtle">
                {item.itemId}
              </Text>
            </span>
          ),
        },
        {
          id: 'group',
          label: 'Worker Group / Fleet',
          resizing: { width: 220 },
          allowsSorting: true,
          render: (_value, item) => label(item.group),
        },
        { id: 'currentVersion', label: 'Current version', resizing: { width: 140 }, allowsSorting: true },
        { id: 'latestVersion', label: 'Latest version', resizing: { width: 140 }, allowsSorting: true },
        {
          id: 'inUse',
          label: 'Status',
          resizing: { width: 110 },
          allowsSorting: true,
          render: (_value, item) => (
            <Pill appearance={item.inUse ? 'success' : 'warning'}>{item.inUse ? 'In Use' : 'Inactive'}</Pill>
          ),
        },
        {
          id: 'installedFrom',
          label: 'Source',
          resizing: { width: 120 },
          allowsSorting: true,
          render: (_value, item) => (
            <Pill>{SOURCE_LABELS[item.installedFrom ?? 'marketplace']}</Pill>
          ),
        },
      ]),
    [label],
  );
  // When grouped by section or filtered to one group, the group column is redundant.
  const visibleColumns: (keyof UpdateItem & string)[] = ['name', 'currentVersion', 'latestVersion', 'inUse', 'installedFrom'];

  const runUpgrades = async (targets: UpdateItem[]) => {
    setUpgrading((prev) => new Set([...prev, ...targets.map((t) => t.id)]));
    const failed: string[] = [];
    let succeeded = 0;
    // Sequential: each upgrade replaces config, and the platform proxy is rate limited.
    for (const item of targets) {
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
    setSelectedKeys(new Set());
    if (succeeded > 0) {
      const groups = [...new Set(targets.filter((t) => t.group && t.group !== 'default_search').map((t) => t.group))];
      Toast.success(
        `Upgraded ${succeeded} ${succeeded === 1 ? copy.noun : copy.nouns}.` +
          (groups.length
            ? ` Commit and deploy ${groups.map(label).join(', ')} so Workers pick up the new version.`
            : ''),
      );
    }
    if (failed.length > 0) {
      Toast.error(`Could not upgrade ${failed.length} ${failed.length === 1 ? copy.noun : copy.nouns}. ${failed.join(' ')}`, {
        duration: 0,
      });
    }
  };

  const tableLoading = isLoading || (isChecking && !report);
  const showEmpty = !isLoading && !isChecking && allItems.length === 0;

  return (
    <>
      <div className="page-header">
        <PageHeader
          breadcrumbs={
            <Breadcrumbs>
              <Breadcrumb>{copy.title}</Breadcrumb>
            </Breadcrumbs>
          }
          actions={
            <>
              <GroupPicker />
              <Text variant="body-sm-normal" color="subtle">
                Last checked {formatDateTime(report?.checkedAt)}
              </Text>
              <Button size="sm" leadingIcon={ReloadOutlined} pending={isChecking} onClick={() => void checkNow()}>
                Check now
              </Button>
              <Button
                size="sm"
                variant="primary"
                disabled={selectedItems.length === 0}
                onClick={() => setConfirmItems(selectedItems)}
              >
                {`Upgrade all selected${selectedItems.length > 0 ? ` (${selectedItems.length})` : ''}`}
              </Button>
            </>
          }
        />
      </div>
      <div className="page-grid">
        {groupsError && (
          <div className="span-12">
            <Alert appearance="warning" title="Could not list your Worker Groups and Fleets">
              {`The Worker Group list shows only the groups found by the last check. ${groupsError}`}
            </Alert>
          </div>
        )}
        {allItems.length > 0 && (
          <div className="span-12">
            <Alert appearance="info">
              Upgrading a pack makes the same change as ⋯ &gt; Upgrade on the Packs page. The new version replaces the
              pack's default content, and local changes are kept. Packs installed from Git or locally can be switched
              to the Marketplace version. For Stream Worker Groups and Edge Fleets, commit and deploy afterward so the
              new version reaches your Workers.
            </Alert>
          </div>
        )}
        <div className="span-12 stack">
          {showEmpty ? (
            <EmptyState
              size="lg"
              illustration="Celebration"
              theme={theme}
              title={`All ${copy.nouns} are up to date`}
              description={
                isFiltered
                  ? `None of the packs installed in ${selectedName} has a newer version in the Cribl Marketplace. Choose All Worker Groups and Fleets to see every group.`
                  : `None of your installed ${copy.nouns} has a newer version in the Cribl Marketplace. The app checks again every day.`
              }
            />
          ) : (
            <>
              <FilterToolbar
                selectedKeys={selectedKeys}
                filterInputProps={{
                  'aria-label': `Filter ${copy.nouns}`,
                  placeholder: `Filter ${copy.nouns}`,
                  value: filter,
                  onChange: setFilter,
                }}
                renderBulkEditText={() => (
                  <Text>
                    {selectedItems.length} of {items.length} {copy.nouns} selected
                  </Text>
                )}
                renderBulkEditActions={() => (
                  <div className="row">
                    <Button
                      size="sm"
                      variant="primary"
                      disabled={selectedItems.length === 0}
                      onClick={() => setConfirmItems(selectedItems)}
                    >
                      Upgrade selected
                    </Button>
                    <Button size="sm" variant="tertiary" appearance="neutral" onClick={() => setSelectedKeys(new Set())}>
                      Cancel
                    </Button>
                  </div>
                )}
              />
              {!isFiltered && groupedItems.length > 0
                ? (
                  <CollapseGroup defaultExpandedKeys={expandGroup ? [expandGroup] : groupedItems.map((g) => g.groupId)}>
                    {groupedItems.map((g) => (
                      <Collapse
                        key={g.groupId}
                        id={g.groupId}
                        title={`${g.label} (${g.packs.length})`}
                        headerTrailingContentSlot={(() => { const Icon = PRODUCT_ICONS[g.product]; return <span className="product-icon"><Icon /></span>; })()}
                      >
                        <Table
                          aria-label={`${copy.title} in ${g.label}`}
                          columns={columns}
                          visibleColumns={visibleColumns}
                          items={g.packs}
                          isLoading={tableLoading}
                          enableColumnResize
                          sortDescriptor={sortDescriptor}
                          onSortChange={(d) => setSortDescriptor(d as SortDescriptor)}
                          selectionMode="multiple"
                          selectedKeys={selectedKeys}
                          onSelectionChange={(keys) => setSelectedKeys(keys as Selection)}
                          renderActionColumn={tableLoading ? undefined : (item) => (
                            <div className="row">
                              <Button
                                size="sm"
                                variant="secondary"
                                pending={upgrading.has(item.id)}
                                onClick={() => setConfirmItems([item])}
                              >
                                {item.installedFrom && item.installedFrom !== 'marketplace' ? 'Switch to Marketplace' : 'Upgrade'}
                              </Button>
                              <Button
                                size="sm"
                                variant="secondary"
                                onClick={() => navigate(`/analyzer?group=${encodeURIComponent(item.group ?? '')}&pack=${encodeURIComponent(item.itemId)}`)}
                              >
                                Analyze
                              </Button>
                            </div>
                          )}
                        />
                      </Collapse>
                    ))}
                  </CollapseGroup>
                )
                : (
                  <Table
                    aria-label={`${copy.title} with newer versions available`}
                    columns={columns}
                    visibleColumns={visibleColumns}
                    items={items}
                    isLoading={tableLoading}
                    enableColumnResize
                    sortDescriptor={sortDescriptor}
                    onSortChange={(d) => setSortDescriptor(d as SortDescriptor)}
                    selectionMode="multiple"
                    selectedKeys={selectedKeys}
                    onSelectionChange={(keys) => setSelectedKeys(keys as Selection)}
                    renderActionColumn={tableLoading ? undefined : (item) => (
                      <div className="row">
                        <Button
                          size="sm"
                          variant="secondary"
                          pending={upgrading.has(item.id)}
                          onClick={() => setConfirmItems([item])}
                        >
                          Upgrade
                        </Button>
                        <Button
                          size="sm"
                          variant="secondary"
                          onClick={() => navigate(`/analyzer?group=${encodeURIComponent(item.group ?? '')}&pack=${encodeURIComponent(item.itemId)}`)}
                        >
                          Analyze
                        </Button>
                      </div>
                    )}
                  />
                )}
            </>
          )}
        </div>
      </div>

      <Modal
        isOpen={confirmItems !== null}
        onIsOpenChange={(open) => !open && setConfirmItems(null)}
        title={(() => {
          if (!confirmItems) return '';
          const hasSwitch = confirmItems.some((i) => i.installedFrom && i.installedFrom !== 'marketplace');
          const allSwitch = confirmItems.every((i) => i.installedFrom && i.installedFrom !== 'marketplace');
          if (confirmItems.length === 1) {
            return hasSwitch ? `Switch ${confirmItems[0].name} to Marketplace?` : `Upgrade ${confirmItems[0].name}?`;
          }
          if (allSwitch) return `Switch ${confirmItems.length} ${copy.nouns} to Marketplace?`;
          if (hasSwitch) return `Upgrade / switch ${confirmItems.length} ${copy.nouns}?`;
          return `Upgrade ${confirmItems.length} ${copy.nouns}?`;
        })()}
        confirmButtonText={
          confirmItems?.every((i) => i.installedFrom && i.installedFrom !== 'marketplace')
            ? 'Switch to Marketplace'
            : 'Upgrade'
        }
        onClose={() => setConfirmItems(null)}
        onConfirm={() => {
          const targets = confirmItems ?? [];
          setConfirmItems(null);
          void runUpgrades(targets);
        }}
      >
        <div className="stack">
          {confirmItems?.some((i) => i.installedFrom && i.installedFrom !== 'marketplace') && (
            <Alert appearance="info" title="Switching install source">
              {confirmItems.every((i) => i.installedFrom && i.installedFrom !== 'marketplace')
                ? 'The selected packs were not installed from the Marketplace. This will replace them with the Marketplace version.'
                : 'Some of the selected packs were not installed from the Marketplace and will be switched to the Marketplace version.'}
            </Alert>
          )}
          <Text>
            The following {confirmItems?.length === 1 ? copy.noun : copy.nouns} will be {confirmItems?.every((i) => i.installedFrom && i.installedFrom !== 'marketplace') ? 'replaced with the Marketplace version' : 'upgraded from the Cribl Marketplace'}:
          </Text>
          <ul className="stack bullets">
            {confirmItems?.map((item) => (
              <li key={item.id}>
                <Text variant="body-md-semibold">
                  {describe(item)}
                  {item.installedFrom && item.installedFrom !== 'marketplace'
                    ? ` (${SOURCE_LABELS[item.installedFrom]} → Marketplace)`
                    : ''}
                </Text>
              </li>
            ))}
          </ul>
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
