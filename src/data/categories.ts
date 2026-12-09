import type React from 'react';
import {
  LayoutGrid,
  Utensils,
  Coffee,
  ShoppingCart,
  Store,
  Shirt,
  Scissors,
  HeartPulse,
  Laptop,
  Sofa,
  Briefcase,
  GraduationCap,
  Ticket,
  Compass,
  Wrench,
} from 'lucide-react';
import type { BusinessCategoryId } from '../types';

export interface CategoryDefinition {
  id: 'all' | BusinessCategoryId;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}

/**
 * Extensible registry of marketplace categories.
 * New categories can be appended here without touching UI components.
 */
export const DIRECTORY_CATEGORIES: CategoryDefinition[] = [
  { id: 'all', label: 'Todos', icon: LayoutGrid },
  { id: 'restaurantes', label: 'Restaurantes', icon: Utensils },
  { id: 'cafeterias', label: 'Cafeterías', icon: Coffee },
  { id: 'supermercados', label: 'Supermercados', icon: ShoppingCart },
  { id: 'tiendas', label: 'Tiendas', icon: Store },
  { id: 'moda', label: 'Moda', icon: Shirt },
  { id: 'belleza', label: 'Belleza', icon: Scissors },
  { id: 'salud', label: 'Salud', icon: HeartPulse },
  { id: 'tecnologia', label: 'Tecnología', icon: Laptop },
  { id: 'hogar', label: 'Hogar', icon: Sofa },
  { id: 'servicios-profesionales', label: 'Servicios profesionales', icon: Briefcase },
  { id: 'educacion', label: 'Educación', icon: GraduationCap },
  { id: 'entretenimiento', label: 'Entretenimiento', icon: Ticket },
  { id: 'turismo', label: 'Turismo', icon: Compass },
  { id: 'otros-servicios', label: 'Otros servicios', icon: Wrench },
];

export function getCategoryLabel(categoryId: BusinessCategoryId): string {
  return (
    DIRECTORY_CATEGORIES.find((cat) => cat.id === categoryId)?.label ??
    'Otros servicios'
  );
}
