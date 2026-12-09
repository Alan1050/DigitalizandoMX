import React from 'react';
import { Sun, Moon, Monitor, Check } from 'lucide-react';
import { useTheme, type ThemeMode } from '../../store/ThemeContext';
import { cn } from '../../utils/cn';
import { Dropdown } from './Dropdown';

interface ThemeOption {
  id: ThemeMode;
  label: string;
  shortLabel: string;
  icon: React.ComponentType<{ className?: string }>;
}

const THEME_OPTIONS: ThemeOption[] = [
  { id: 'light', label: 'Light Mode', shortLabel: 'Light', icon: Sun },
  { id: 'dark', label: 'Black Mode', shortLabel: 'Black', icon: Moon },
  { id: 'system', label: 'Automático (Sistema)', shortLabel: 'Automático', icon: Monitor },
];

interface ThemeSelectorProps {
  variant?: 'dropdown' | 'segmented' | 'inline';
  className?: string;
  onSelect?: () => void;
}

export function ThemeSelector({
  variant = 'dropdown',
  className,
  onSelect,
}: ThemeSelectorProps) {
  const { themeMode, resolvedTheme, systemTheme, setThemeMode } = useTheme();

  const currentOption =
    THEME_OPTIONS.find((opt) => opt.id === themeMode) ?? THEME_OPTIONS[2];
  const CurrentIcon = currentOption.icon;

  const handleChoose = (mode: ThemeMode) => {
    setThemeMode(mode);
    onSelect?.();
  };

  if (variant === 'segmented') {
    return (
      <div
        role="radiogroup"
        aria-label="Seleccionar apariencia"
        className={cn(
          'inline-flex items-center p-1 rounded-lg bg-surface-subtle border border-border gap-1',
          className
        )}
      >
        {THEME_OPTIONS.map((opt) => {
          const Icon = opt.icon;
          const active = themeMode === opt.id;
          return (
            <button
              key={opt.id}
              type="button"
              role="radio"
              aria-checked={active}
              onClick={() => handleChoose(opt.id)}
              className={cn(
                'flex-1 inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap',
                active
                  ? 'bg-surface text-ink shadow-xs border border-border'
                  : 'text-ink-muted hover:text-ink border border-transparent'
              )}
            >
              <Icon className={cn('w-3.5 h-3.5', active && 'text-brand')} />
              <span>{opt.shortLabel}</span>
            </button>
          );
        })}
      </div>
    );
  }

  if (variant === 'inline') {
    return (
      <div className={cn('px-3 py-2 space-y-1.5', className)}>
        <div className="flex items-center justify-between text-[11px] font-medium text-ink-muted">
          <span>Apariencia</span>
          <span className="text-ink-subtle">
            {themeMode === 'system'
              ? `Sistema (${systemTheme === 'dark' ? 'Black' : 'Light'})`
              : currentOption.shortLabel}
          </span>
        </div>
        <div
          role="radiogroup"
          aria-label="Apariencia desde menú de usuario"
          className="grid grid-cols-3 gap-1 p-1 rounded-lg bg-surface-subtle border border-border"
        >
          {THEME_OPTIONS.map((opt) => {
            const Icon = opt.icon;
            const active = themeMode === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                role="radio"
                aria-checked={active}
                onClick={() => handleChoose(opt.id)}
                className={cn(
                  'inline-flex items-center justify-center gap-1 py-1.5 px-1 rounded-md text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap',
                  active
                    ? 'bg-surface text-ink shadow-xs border border-border'
                    : 'text-ink-muted hover:text-ink border border-transparent'
                )}
              >
                <Icon className={cn('w-3 h-3', active && 'text-brand')} />
                <span>{opt.shortLabel}</span>
              </button>
            );
          })}
        </div>
      </div>
    );
  }

  return (
    <Dropdown
      align="right"
      menuClassName="w-64"
      trigger={
        <button
          type="button"
          aria-label={`Apariencia actual: ${currentOption.label}`}
          title={`Apariencia: ${currentOption.label}`}
          className={cn(
            'inline-flex items-center justify-center w-9 h-9 rounded-lg text-ink-muted hover:text-ink hover:bg-surface-subtle transition-colors cursor-pointer',
            className
          )}
        >
          <CurrentIcon className="w-4 h-4 shrink-0" />
        </button>
      }
    >
      {(close) => (
        <div className="py-1" role="radiogroup" aria-label="Elegir apariencia">
          <div className="px-3.5 py-1.5 text-[11px] font-medium text-ink-subtle border-b border-border mb-1">
            Apariencia · {resolvedTheme === 'dark' ? 'Black Mode' : 'Light Mode'}
          </div>
          {THEME_OPTIONS.map((opt) => {
            const Icon = opt.icon;
            const active = themeMode === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                role="radio"
                aria-checked={active}
                onClick={() => {
                  handleChoose(opt.id);
                  close();
                }}
                className={cn(
                  'w-full flex items-center justify-between gap-2 px-3.5 py-2 text-left text-xs font-medium transition-colors cursor-pointer whitespace-nowrap',
                  active
                    ? 'bg-brand-soft text-brand'
                    : 'text-ink hover:bg-surface-subtle'
                )}
              >
                <span className="inline-flex items-center gap-2">
                  <Icon className="w-3.5 h-3.5" />
                  <span>
                    {opt.label}
                    {opt.id === 'system' && (
                      <span className="text-[10px] text-ink-muted ml-1">
                        ({systemTheme === 'dark' ? 'Black' : 'Light'})
                      </span>
                    )}
                  </span>
                </span>
                {active && <Check className="w-3.5 h-3.5 shrink-0" />}
              </button>
            );
          })}
        </div>
      )}
    </Dropdown>
  );
}
