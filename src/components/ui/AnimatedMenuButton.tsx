import React from 'react';
import { cn } from '../../utils/cn';

interface AnimatedMenuButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  isOpen: boolean;
  onToggle: () => void;
  controlsId: string;
  buttonRef?: React.RefObject<HTMLButtonElement | null>;
}

export function AnimatedMenuButton({
  isOpen,
  onToggle,
  controlsId,
  buttonRef,
  className,
  onClick,
  ...rest
}: AnimatedMenuButtonProps) {
  return (
    <button
      ref={buttonRef}
      type="button"
      aria-expanded={isOpen}
      aria-controls={controlsId}
      aria-label={isOpen ? 'Cerrar menú' : 'Abrir menú'}
      onClick={(e) => {
        onToggle();
        onClick?.(e);
      }}
      className={cn(
        'relative inline-flex items-center justify-center w-10 h-10 rounded-lg text-ink hover:bg-surface-subtle transition-colors cursor-pointer',
        className
      )}
      {...rest}
    >
      <span className="sr-only">{isOpen ? 'Cerrar menú' : 'Abrir menú'}</span>
      <span className="relative w-5 h-4 flex flex-col justify-between items-center" aria-hidden="true">
        <span
          className={cn(
            'block h-[2px] w-5 rounded-full bg-current origin-center transition-transform duration-[220ms] ease-[cubic-bezier(0.16,1,0.3,1)]',
            isOpen && 'translate-y-[7px] rotate-45'
          )}
        />
        <span
          className={cn(
            'block h-[2px] w-5 rounded-full bg-current transition-[opacity,transform] duration-[180ms] ease-out',
            isOpen && 'opacity-0 scale-x-50'
          )}
        />
        <span
          className={cn(
            'block h-[2px] w-5 rounded-full bg-current origin-center transition-transform duration-[220ms] ease-[cubic-bezier(0.16,1,0.3,1)]',
            isOpen && '-translate-y-[7px] -rotate-45'
          )}
        />
      </span>
    </button>
  );
}
