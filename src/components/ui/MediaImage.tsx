import React from 'react';
import { Store } from 'lucide-react';
import { cn } from '../../utils/cn';

interface MediaImageProps {
  src?: string;
  alt: string;
  className?: string;
  fallbackLabel?: string;
  priority?: boolean;
}

export function MediaImage({
  src,
  alt,
  className,
  fallbackLabel,
  priority = false,
}: MediaImageProps) {
  const [hasError, setHasError] = React.useState(false);
  const [loaded, setLoaded] = React.useState(false);

  if (!src || hasError) {
    return (
      <div
        role="img"
        aria-label={alt}
        className={cn(
          'flex flex-col items-center justify-center bg-surface-subtle text-ink-muted p-4 text-center',
          className
        )}
      >
        <Store className="w-6 h-6 text-brand mb-1.5 opacity-80" aria-hidden="true" />
        <span className="text-xs font-medium line-clamp-2">
          {fallbackLabel || alt}
        </span>
      </div>
    );
  }

  return (
    <div className="relative w-full h-full">
      {!loaded && (
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-surface-subtle animate-pulse"
        />
      )}
      <img
        src={src}
        alt={alt}
        loading={priority ? 'eager' : 'lazy'}
        decoding="async"
        onLoad={() => setLoaded(true)}
        onError={() => setHasError(true)}
        className={cn(
          className,
          'transition-opacity duration-300',
          loaded ? 'opacity-100' : 'opacity-0'
        )}
      />
    </div>
  );
}
