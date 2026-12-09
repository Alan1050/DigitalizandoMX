import React from 'react';
import { AlertCircle, CheckCircle2, Info, AlertTriangle } from 'lucide-react';
import { cn } from '../../utils/cn';

interface AlertProps {
  variant?: 'info' | 'success' | 'warning' | 'danger';
  title?: string;
  children: React.ReactNode;
  className?: string;
}

export function Alert({
  variant = 'info',
  title,
  children,
  className,
}: AlertProps) {
  const config = {
    info: {
      styles: 'bg-info-soft border-info/25 text-ink',
      iconColor: 'text-info',
      Icon: Info,
    },
    success: {
      styles: 'bg-success-soft border-success/25 text-ink',
      iconColor: 'text-success',
      Icon: CheckCircle2,
    },
    warning: {
      styles: 'bg-warning-soft border-warning/25 text-ink',
      iconColor: 'text-warning',
      Icon: AlertTriangle,
    },
    danger: {
      styles: 'bg-danger-soft border-danger/25 text-ink',
      iconColor: 'text-danger',
      Icon: AlertCircle,
    },
  }[variant];

  const Icon = config.Icon;

  return (
    <div
      role="status"
      className={cn(
        'flex gap-3 rounded-lg border px-4 py-3 text-sm',
        config.styles,
        className
      )}
    >
      <Icon className={cn('w-4 h-4 shrink-0 mt-0.5', config.iconColor)} aria-hidden="true" />
      <div className="min-w-0 flex-1 space-y-0.5">
        {title && <div className="font-semibold text-ink">{title}</div>}
        <div className="text-ink-muted leading-relaxed">{children}</div>
      </div>
    </div>
  );
}
