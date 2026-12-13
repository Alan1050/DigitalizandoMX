import type { BusinessSystemConfiguration, BusinessSystemId } from '../../types/systems.ts';
import { BUSINESS_SYSTEM_IDS } from '../../types/systems.ts';

export function normalizeEnabledSystems(value: unknown): BusinessSystemId[] {
  if (!Array.isArray(value)) return [];
  const normalized = [...new Set(value.filter((id): id is BusinessSystemId => BUSINESS_SYSTEM_IDS.includes(id as BusinessSystemId)))];
  const withoutInventoryConflict = normalized.includes('pos')
    ? normalized.filter((id) => id !== 'inventory')
    : normalized;
  return withoutInventoryConflict.slice(0, 2);
}

export function toggleBusinessSystem(currentValue: unknown, selected: BusinessSystemId): BusinessSystemId[] {
  const current = normalizeEnabledSystems(currentValue);
  if (current.includes(selected)) return current.filter((id) => id !== selected);
  if (selected === 'inventory' && current.includes('pos')) return current;
  const compatible = selected === 'pos' ? current.filter((id) => id !== 'inventory') : current;
  if (compatible.length >= 2) return compatible;
  return normalizeEnabledSystems([...compatible, selected]);
}

export function buildSystemConfiguration(enabledValue: unknown): BusinessSystemConfiguration {
  const enabled = new Set(normalizeEnabledSystems(enabledValue));
  const pos = enabled.has('pos');
  return {
    pos: { enabled: pos, inventoryIncluded: pos },
    customerManagement: { enabled: enabled.has('customerManagement') },
    inventory: { enabled: enabled.has('inventory') },
    crm: { enabled: enabled.has('crm') },
    planning: { enabled: enabled.has('planning') },
  };
}

export function businessHasSystem(enabledValue: unknown, required: BusinessSystemId): boolean {
  const enabled = normalizeEnabledSystems(enabledValue);
  return enabled.includes(required) || (required === 'inventory' && enabled.includes('pos'));
}
