import React from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { cn } from '../../utils/cn';

interface DropdownProps {
  trigger: React.ReactNode;
  children: (close: () => void) => React.ReactNode;
  align?: 'left' | 'right';
  menuClassName?: string;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}

export function Dropdown({
  trigger,
  children,
  align = 'right',
  menuClassName,
  open: controlledOpen,
  onOpenChange,
}: DropdownProps) {
  const [uncontrolledOpen, setUncontrolledOpen] = React.useState(false);
  const isControlled = controlledOpen !== undefined;
  const open = isControlled ? controlledOpen : uncontrolledOpen;
  const menuId = React.useId();
  const containerRef = React.useRef<HTMLDivElement>(null);
  const triggerWrapRef = React.useRef<HTMLDivElement>(null);
  const shouldReduceMotion = useReducedMotion();

  const setOpen = React.useCallback(
    (next: boolean | ((prev: boolean) => boolean)) => {
      const nextValue = typeof next === 'function' ? next(open) : next;
      if (!isControlled) {
        setUncontrolledOpen(nextValue);
      }
      onOpenChange?.(nextValue);
    },
    [isControlled, onOpenChange, open]
  );

  const handleClose = React.useCallback(() => {
    setOpen(false);
  }, [setOpen]);

  const closeMenuWithFocus = React.useCallback(() => {
    setOpen(false);
    window.requestAnimationFrame(() => {
      const focusTarget = triggerWrapRef.current?.querySelector<HTMLElement>(
        'button, [href], [tabindex]:not([tabindex="-1"])'
      );
      focusTarget?.focus({ preventScroll: true });
    });
  }, [setOpen]);

  React.useEffect(() => {
    if (!open) return;

    const handleClickOutside = (e: MouseEvent | TouchEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        closeMenuWithFocus();
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('touchstart', handleClickOutside, { passive: true });
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('touchstart', handleClickOutside);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [open, setOpen, closeMenuWithFocus]);

  const renderedTrigger = React.isValidElement<React.HTMLAttributes<HTMLElement>>(trigger)
    ? React.cloneElement(trigger, {
        'aria-haspopup': 'menu',
        'aria-expanded': open,
        'aria-controls': open ? menuId : undefined,
        'data-open': open ? 'true' : 'false',
      } as React.HTMLAttributes<HTMLElement>)
    : trigger;

  const panelVariants = shouldReduceMotion
    ? {
        hidden: { opacity: 0, pointerEvents: 'none' as const },
        visible: { opacity: 1, pointerEvents: 'auto' as const, transition: { duration: 0.08 } },
        exit: { opacity: 0, pointerEvents: 'none' as const, transition: { duration: 0.08 } },
      }
    : {
        hidden: { opacity: 0, y: -8, scale: 0.95, pointerEvents: 'none' as const },
        visible: {
          opacity: 1,
          y: 0,
          scale: 1,
          pointerEvents: 'auto' as const,
          transition: { duration: 0.22, ease: [0.16, 1, 0.3, 1] as const },
        },
        exit: {
          opacity: 0,
          y: -6,
          scale: 0.96,
          pointerEvents: 'none' as const,
          transition: { duration: 0.16, ease: [0.4, 0, 1, 1] as const },
        },
      };

  return (
    <div className="relative inline-block" ref={containerRef}>
      <div
        ref={triggerWrapRef}
        onClick={() => setOpen((prev) => !prev)}
        className="inline-flex"
      >
        {renderedTrigger}
      </div>

      <AnimatePresence>
        {open && (
          <motion.div
            id={menuId}
            role="menu"
            initial="hidden"
            animate="visible"
            exit="exit"
            variants={panelVariants}
            style={{ transformOrigin: align === 'right' ? 'top right' : 'top left' }}
            className={cn(
              'absolute top-full mt-2 z-50 min-w-[220px] rounded-xl bg-surface-elevated border border-border shadow-xl py-1.5 will-change-[transform,opacity]',
              align === 'right' ? 'right-0' : 'left-0',
              menuClassName
            )}
          >
            <div className={cn(!shouldReduceMotion && 'dmx-dropdown-stagger')}>
              {children(handleClose)}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
