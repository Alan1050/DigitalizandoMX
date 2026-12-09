import { Loader2 } from 'lucide-react';
import { cn } from '../../utils/cn';

interface LoadingStateProps {
  label?: string;
  className?: string;
}

export function LoadingState({
  label = 'Cargando información...',
  className,
}: LoadingStateProps) {
  return (
    <div
      role="status"
      aria-live="polite"
      className={cn(
        'flex flex-col items-center justify-center py-10 px-4 text-ink-muted gap-3',
        className
      )}
    >
      <Loader2 className="w-6 h-6 animate-spin text-brand" aria-hidden="true" />
      <span className="text-sm font-medium">{label}</span>
    </div>
  );
}
