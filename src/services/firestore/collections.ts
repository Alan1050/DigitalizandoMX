/** Canonical collection names. Access control must be enforced by Firestore rules and Workers. */
export const COLLECTIONS = {
  users: 'users', businesses: 'businesses', products: 'products', categories: 'categories',
  orders: 'orders', payments: 'payments', carts: 'carts', reviews: 'reviews', favorites: 'favorites',
  notifications: 'notifications', businessPaymentAccounts: 'businessPaymentAccounts',
  paymentEvents: 'paymentEvents', paymentTransactions: 'paymentTransactions', peyPaymentRefs: 'peyPaymentRefs', auditLogs: 'auditLogs',
  customers: 'customers', inventoryMovements: 'inventoryMovements', crmLeads: 'crmLeads',
  inventoryReservations: 'inventoryReservations',
  crmOpportunities: 'crmOpportunities', planningProjects: 'planningProjects', planningTasks: 'planningTasks',
  posSales: 'posSales', posSaleEvents: 'posSaleEvents',
} as const;
