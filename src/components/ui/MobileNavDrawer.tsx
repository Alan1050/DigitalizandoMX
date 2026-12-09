import React from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { X } from 'lucide-react';
import { cn } from '../../utils/cn';

interface MobileNavDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  triggerRef: React.RefObject<HTMLButtonElement | null>;
  id: string;
  title: string;
  headerLeft?: React.ReactNode;
  children: React.ReactNode;
  footer?: React.ReactNode;
}

export function MobileNavDrawer({
  isOpen,
  onClose,
  triggerRef,
  id,
  title,
  headerLeft,
  children,
  footer,
}: MobileNavDrawerProps) {
  const shouldReduceMotion = useReducedMotion();
  const titleId = React.useId();
  const panelRef = React.useRef<HTMLDivElement>(null);
  const closeButtonRef = React.useRef<HTMLButtonElement>(null);
  const wasOpenRef = React.useRef(false);

  const [dragX, setDragX] = React.useState(0);
  const touchStateRef = React.useRef<{
    startX: number;
    startY: number;
    startTime: number;
    axis: 'h' | 'v' | null;
  } | null>(null);

  // Body scroll lock cleanly restored on close/unmount
  React.useEffect(() => {
    if (!isOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [isOpen]);

  // Auto-close mobile drawer when resizing up to desktop lg+
  React.useEffect(() => {
    if (!isOpen || typeof window === 'undefined') return;
    const mq = window.matchMedia('(min-width: 1024px)');
    const handleMatch = (e: MediaQueryListEvent) => {
      if (e.matches) onClose();
    };
    if (mq.matches) {
      onClose();
      return;
    }
    mq.addEventListener('change', handleMatch);
    return () => mq.removeEventListener('change', handleMatch);
  }, [isOpen, onClose]);

  // Focus entry + focus return to trigger button on close
  React.useEffect(() => {
    if (isOpen && !wasOpenRef.current) {
      wasOpenRef.current = true;
      setDragX(0);
      window.requestAnimationFrame(() => {
        closeButtonRef.current?.focus({ preventScroll: true });
      });
    } else if (!isOpen && wasOpenRef.current) {
      wasOpenRef.current = false;
      setDragX(0);
      window.requestAnimationFrame(() => {
        if (triggerRef.current && document.body.contains(triggerRef.current)) {
          triggerRef.current.focus({ preventScroll: true });
        }
      });
    }
  }, [isOpen, triggerRef]);

  // Escape key & accessible modal Tab focus trap
  React.useEffect(() => {
    if (!isOpen) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onClose();
        return;
      }

      if (e.key === 'Tab' && panelRef.current) {
        const focusable = Array.from(
          panelRef.current.querySelectorAll<HTMLElement>(
            'a[href], button:not([disabled]), select:not([disabled]), input:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
          )
        ).filter((el) => el.offsetParent !== null);

        if (focusable.length === 0) return;
        const first = focusable[0];
        const last = focusable[focusable.length - 1];

        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown, true);
    return () => window.removeEventListener('keydown', handleKeyDown, true);
  }, [isOpen, onClose]);

  // Touch swipe-right-to-close gesture (non-blocking with vertical scroll)
  const handleTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    if (shouldReduceMotion || e.touches.length !== 1) return;
    const t = e.touches[0];
    touchStateRef.current = {
      startX: t.clientX,
      startY: t.clientY,
      startTime: Date.now(),
      axis: null,
    };
  };

  const handleTouchMove = (e: React.TouchEvent<HTMLDivElement>) => {
    const st = touchStateRef.current;
    if (!st || e.touches.length !== 1) return;
    const t = e.touches[0];
    const dx = t.clientX - st.startX;
    const dy = t.clientY - st.startY;

    if (!st.axis && (Math.abs(dx) > 10 || Math.abs(dy) > 10)) {
      st.axis = dx > 0 && dx > Math.abs(dy) * 1.35 ? 'h' : 'v';
    }

    if (st.axis === 'h') {
      setDragX(Math.max(0, Math.min(dx, 320)));
    }
  };

  const handleTouchEnd = () => {
    const st = touchStateRef.current;
    touchStateRef.current = null;
    if (!st || st.axis !== 'h') return;

    const elapsed = Date.now() - st.startTime;
    if (dragX > 72 || (dragX > 36 && elapsed < 220)) {
      setDragX(0);
      onClose();
    } else {
      setDragX(0);
    }
  };

  if (typeof document === 'undefined') return null;

  const backdropVariants = {
    hidden: { opacity: 0, pointerEvents: 'none' as const },
    visible: {
      opacity: 1,
      pointerEvents: 'auto' as const,
      transition: { duration: shouldReduceMotion ? 0.08 : 0.24, ease: 'easeOut' as const },
    },
    exit: {
      opacity: 0,
      pointerEvents: 'none' as const,
      transition: { duration: shouldReduceMotion ? 0.08 : 0.18, ease: 'easeIn' as const },
    },
  };

  const drawerAnimate = shouldReduceMotion
    ? {
        opacity: 1,
        pointerEvents: 'auto' as const,
        transition: { duration: 0.08 },
      }
    : {
        x: dragX,
        opacity: dragX > 0 ? Math.max(0.65, 1 - dragX / 450) : 1,
        pointerEvents: 'auto' as const,
        transition:
          dragX > 0
            ? { duration: 0 }
            : { duration: 0.26, ease: [0.16, 1, 0.3, 1] as const },
      };

  const drawerVariants = shouldReduceMotion
    ? {
        hidden: { opacity: 0, pointerEvents: 'none' as const },
        exit: {
          opacity: 0,
          pointerEvents: 'none' as const,
          transition: { duration: 0.08 },
        },
      }
    : {
        hidden: { x: '100%', opacity: 0.75, pointerEvents: 'none' as const },
        exit: {
          x: '100%',
          opacity: 0.65,
          pointerEvents: 'none' as const,
          transition: { duration: 0.2, ease: [0.4, 0, 1, 1] as const },
        },
      };

  return createPortal(
    <AnimatePresence>
      {isOpen && (
        <div className="fixed inset-0 z-50 lg:hidden overflow-hidden">
          {/* Backdrop Overlay */}
          <motion.div
            aria-hidden="true"
            initial="hidden"
            animate="visible"
            exit="exit"
            variants={backdropVariants}
            onClick={onClose}
            className="fixed inset-0 bg-[#060919]/55 backdrop-blur-[2px]"
          />

          {/* Slide-over Drawer Panel */}
          <motion.div
            id={id}
            ref={panelRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby={titleId}
            initial="hidden"
            animate={drawerAnimate}
            exit="exit"
            variants={drawerVariants}
            onTouchStart={handleTouchStart}
            onTouchMove={handleTouchMove}
            onTouchEnd={handleTouchEnd}
            className={cn(
              'fixed inset-y-0 right-0 w-full max-w-[360px] bg-surface border-l border-border shadow-2xl flex flex-col will-change-[transform,opacity] touch-pan-y'
            )}
          >
            {/* Brand gradient top strip */}
            <div className="h-[3px] w-full bg-brand-gradient shrink-0" aria-hidden="true" />

            {/* Drawer Header */}
            <div className="h-[69px] px-5 border-b border-border/80 flex items-center justify-between gap-3 shrink-0">
              <div id={titleId} className="min-w-0 flex items-center">
                {headerLeft ?? (
                  <span className="font-display text-sm font-bold text-ink truncate">
                    {title}
                  </span>
                )}
                {headerLeft && <span className="sr-only">{title}</span>}
              </div>

              <button
                ref={closeButtonRef}
                type="button"
                onClick={onClose}
                aria-label="Cerrar menú de navegación"
                className="inline-flex items-center justify-center w-10 h-10 rounded-xl text-ink-muted hover:text-ink hover:bg-surface-subtle transition-colors cursor-pointer shrink-0"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Drawer Body with Staggered Groups */}
            <div
              className={cn(
                'flex-1 overflow-y-auto px-5 py-5 space-y-5',
                !shouldReduceMotion && 'dmx-drawer-stagger'
              )}
            >
              {children}
            </div>

            {/* Drawer Footer CTA Zone */}
            {footer && (
              <div className="px-5 py-4 border-t border-border/80 bg-surface-subtle/35 shrink-0">
                {footer}
              </div>
            )}
          </motion.div>
        </div>
      )}
    </AnimatePresence>,
    document.body
  );
}
