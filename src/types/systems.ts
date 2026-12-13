export type BusinessSystemId = 'pos' | 'customerManagement' | 'inventory' | 'crm' | 'planning';

export interface BusinessSystemConfiguration {
  pos: { enabled: boolean; inventoryIncluded: boolean };
  customerManagement: { enabled: boolean };
  inventory: { enabled: boolean };
  crm: { enabled: boolean };
  planning: { enabled: boolean };
}

export const BUSINESS_SYSTEM_IDS: readonly BusinessSystemId[] = [
  'pos', 'customerManagement', 'inventory', 'crm', 'planning',
];
