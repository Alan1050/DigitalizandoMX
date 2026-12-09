import React from 'react';
import { cn } from '../../utils/cn';

interface EmptyStateProps {
  icon: React.ReactNode;
  title: string;
  description: string;
  action?: React.ReactNode;
  className?: string;
}

export function EmptyState({
  icon,
  title,
  description,
  action,
  className,
}: EmptyStateProps) {
  return (
    <div
      className={cn(
        'flex flex-col items-center justify-center text-center py-12 px-6 rounded-xl border border-dashed border-border-strong bg-surface',
        className
      )}
    >
      <div className="w-11 h-11 rounded-xl bg-surface-subtle text-ink-muted flex items-center justify-center mb-3">
        {icon}
      </div>
      <h3 className="font-display text-base font-bold text-ink">{title}</h3>
      <p className="text-sm text-ink-muted max-w-sm mt-1">{description}</p>
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}
