import { useCallback, useMemo, useState } from 'react';
import {
  Alert,
  Breadcrumb,
  Breadcrumbs,
  Button,
  EmptyState,
  FilterToolbar,
  Modal,
  PageHeader,
  Table,
  Text,
  Toast,
  defineColumns,
} from '@capra/core';
import { ReloadOutlined } from '@capra/icons';
import type { UpdateItem } from '../../backend/lib/minder.ts';
import { formatDateTime, useReport } from '../report';
import { useHostTheme } from '../host-theme';
import GroupPicker from '../components/GroupPicker';
import { ALL_GROUPS, groupLabel, useGroup } from '../group';

type Selection = 'all' | Set<string | number>;
type SortDescriptor = { column: string | number; direction: 'ascending' | 'descending' };

const copy = { title: 'Packs', noun: 'pack', nouns: 'packs' };


export default function UpdatesPage() {
  const theme = useHostTheme();
  const { report, isLoading, isChecking, checkNow, upgrade } = useReport();
  const [filter, setFilter] = useState('');
  const [selectedKeys, setSelectedKeys] = useState<Selection>(new Set());
  const [sortDescriptor, setSortDescriptor] = useState<SortDescriptor>({ column: 'name', direction: 'ascending' });
  const [confirmItems, setConfirmItems] = useState<UpdateItem[] | null>(null);
  const [upgrading, setUpgrading] = useState<Set<string>>(new Set());

  const { groups, selected, selectedGroup, loadError: groupsError } = useGroup();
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
          allowsSorting: true,
          render: (_value, item) => label(item.group),
        },
        { id: 'currentVersion', label: 'Current version', allowsSorting: true },
        { id: 'latestVersion', label: 'Latest version', allowsSorting: true },
      ]),
    [label],
  );
  // The group column is redundant once a single group is chosen.
  const visibleColumns: (keyof UpdateItem & string)[] =
    !isFiltered
      ? ['name', 'group', 'currentVersion', 'latestVersion']
      : ['name', 'currentVersion', 'latestVersion'];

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
              pack's default content, and local changes are kept. For Stream Worker Groups and Edge Fleets, commit and
              deploy afterward so the new version reaches your Workers.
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
              <Table
                aria-label={`${copy.title} with newer versions available`}
                columns={columns}
                visibleColumns={visibleColumns}
                items={items}
                isLoading={tableLoading}
                sortDescriptor={sortDescriptor}
                onSortChange={(d) => setSortDescriptor(d as SortDescriptor)}
                selectionMode="multiple"
                selectedKeys={selectedKeys}
                onSelectionChange={(keys) => setSelectedKeys(keys as Selection)}
                // Capra omits the action cell from skeleton rows, so only add it once loaded.
                renderActionColumn={tableLoading ? undefined : (item) => (
                  <Button
                    size="sm"
                    variant="secondary"
                    pending={upgrading.has(item.id)}
                    onClick={() => setConfirmItems([item])}
                  >
                    Upgrade
                  </Button>
                )}
              />
            </>
          )}
        </div>
      </div>

      <Modal
        isOpen={confirmItems !== null}
        onIsOpenChange={(open) => !open && setConfirmItems(null)}
        title={
          confirmItems?.length === 1
            ? `Upgrade ${confirmItems[0].name}?`
            : `Upgrade ${confirmItems?.length ?? 0} ${copy.nouns}?`
        }
        confirmButtonText="Upgrade"
        onClose={() => setConfirmItems(null)}
        onConfirm={() => {
          const targets = confirmItems ?? [];
          setConfirmItems(null);
          void runUpgrades(targets);
        }}
      >
        <div className="stack">
          <Text>
            The following {confirmItems?.length === 1 ? copy.noun : copy.nouns} will be upgraded from the Cribl
            Marketplace:
          </Text>
          <ul className="stack bullets">
            {confirmItems?.map((item) => (
              <li key={item.id}>
                <Text variant="body-md-semibold">{describe(item)}</Text>
              </li>
            ))}
          </ul>
          <Text color="subtle">
            The installed pack's default content is replaced, and its local changes are kept. You can't undo this
            from this app. To go back, reinstall the earlier version.
          </Text>
        </div>
      </Modal>
    </>
  );
}
