import { SelectField } from '@capra/core';
import { ALL_GROUPS, PRODUCT_LABELS, useGroup } from '../group';

/** Worker Group / Fleet picker shown in the page header. The choice is shared across pages. */
export default function GroupPicker() {
  const { groups, isLoading, selected, setSelected } = useGroup();
  const items = [
    { id: ALL_GROUPS, label: 'All Worker Groups and Fleets' },
    ...groups.map((g) => ({
      id: g.id,
      label: g.name && g.name !== g.id ? `${g.name} (${g.id})` : g.id,
      description: PRODUCT_LABELS[g.product],
    })),
  ];
  return (
    <div className="group-picker">
      <SelectField
        aria-label="Worker Group"
        size="sm"
        items={items}
        value={selected}
        disabled={isLoading}
        canSearch={items.length > 8}
        searchPlaceholder="Find a Worker Group"
        onChange={(key) => key != null && setSelected(String(key))}
      />
    </div>
  );
}
