import { COLLECTIONS } from '../../../services/firestore/collections';
import type { RecordField } from './BusinessRecordsPage';

export const CUSTOMER_FIELDS: RecordField[] = [
  { name: 'name', label: 'Nombre completo', required: true },
  { name: 'email', label: 'Correo', type: 'email' },
  { name: 'phone', label: 'Teléfono' },
  { name: 'notes', label: 'Notas internas' },
];
export const CRM_FIELDS: RecordField[] = [
  { name: 'name', label: 'Nombre del prospecto', required: true },
  { name: 'company', label: 'Empresa' },
  { name: 'email', label: 'Correo', type: 'email' },
  { name: 'estimatedValue', label: 'Valor estimado (MXN)', type: 'number' },
];
export const PLANNING_FIELDS: RecordField[] = [
  { name: 'title', label: 'Tarea', required: true },
  { name: 'dueDate', label: 'Fecha límite', type: 'date' },
  { name: 'assignee', label: 'Responsable' },
  { name: 'notes', label: 'Detalles' },
];
export const RECORD_COLLECTIONS = { customers: COLLECTIONS.customers, leads: COLLECTIONS.crmLeads, tasks: COLLECTIONS.planningTasks } as const;
