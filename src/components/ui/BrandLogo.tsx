import React from 'react';
import { cn } from '../../utils/cn';

interface BrandLogoProps {
  /**
   * - 'auto': adapts wordmark to active theme (#0B0F2B light, #FFFFFF black)
   * - 'light': forced white wordmark for dark #0B0F2B rail backgrounds
   * - 'dark': forced #0B0F2B wordmark for light surfaces
   * - 'monochrome': white symbol + white wordmark for solid dark surfaces
   */
  variant?: 'auto' | 'light' | 'dark' | 'monochrome';
  size?: 'sm' | 'md' | 'lg';
  symbolOnly?: boolean;
  showTagline?: boolean;
  className?: string;
}

export function BrandLogo({
  variant = 'auto',
  size = 'md',
  symbolOnly = false,
  showTagline = false,
  className,
}: BrandLogoProps) {
  const uid = React.useId().replace(/:/g, '');

  const symbolSizes = {
    sm: 'w-7 h-7',
    md: 'w-8 h-8',
    lg: 'w-10 h-10',
  };

  const textSizes = {
    sm: 'text-[17px]',
    md: 'text-xl',
    lg: 'text-2xl',
  };

  const wordmarkColor =
    variant === 'light' || variant === 'monochrome'
      ? 'text-white'
      : variant === 'dark'
      ? 'text-[#0B0F2B]'
      : 'text-ink';

  const taglineColor =
    variant === 'light' || variant === 'monochrome'
      ? 'text-white/70'
      : variant === 'dark'
      ? 'text-[#30394F]'
      : 'text-ink-muted';

  const isMono = variant === 'monochrome';

  return (
    <div className={cn('inline-flex items-center gap-2.5 select-none', className)}>
      {/* Official 4-element connected brand symbol (Ventas, Conexión, Administración, Crecimiento) */}
      <svg
        viewBox="0 0 56 56"
        className={cn(symbolSizes[size], 'shrink-0')}
        fill="none"
        aria-hidden={!symbolOnly}
        role={symbolOnly ? 'img' : undefined}
        aria-label={symbolOnly ? 'DigitalizandoMX' : undefined}
      >
        {!isMono && (
          <defs>
            <linearGradient id={`${uid}-tl`} x1="6" y1="6" x2="26" y2="26" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#FFD400" />
              <stop offset="100%" stopColor="#FF7A00" />
            </linearGradient>
            <linearGradient id={`${uid}-tr`} x1="30" y1="6" x2="50" y2="26" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#6A00FF" />
              <stop offset="100%" stopColor="#D400FF" />
            </linearGradient>
            <linearGradient id={`${uid}-bl`} x1="6" y1="30" x2="26" y2="50" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#FF00B8" />
              <stop offset="100%" stopColor="#6A00FF" />
            </linearGradient>
            <linearGradient id={`${uid}-br`} x1="30" y1="30" x2="50" y2="50" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#00D4FF" />
              <stop offset="100%" stopColor="#4A42FF" />
            </linearGradient>
          </defs>
        )}
        <g transform="translate(5, 4) skewX(-7)">
          {/* Top-Left: Ventas */}
          <path
            d="M12 4H22C23.1 4 24 4.9 24 6V16C24 20.4 20.4 24 16 24H6C4.9 24 4 23.1 4 22V12C4 7.6 7.6 4 12 4Z"
            fill={isMono ? '#FFFFFF' : `url(#${uid}-tl)`}
          />
          {/* Top-Right: Conexión */}
          <path
            d="M36 4H46C47.1 4 48 4.9 48 6V16C48 20.4 44.4 24 40 24H30C28.9 24 28 23.1 28 22V12C28 7.6 31.6 4 36 4Z"
            fill={isMono ? '#FFFFFF' : `url(#${uid}-tr)`}
          />
          {/* Bottom-Left: Administración */}
          <path
            d="M12 28H22C23.1 28 24 28.9 24 30V40C24 44.4 20.4 48 16 48H6C4.9 48 4 47.1 4 46V36C4 31.6 7.6 28 12 28Z"
            fill={isMono ? '#FFFFFF' : `url(#${uid}-bl)`}
          />
          {/* Bottom-Right: Crecimiento */}
          <path
            d="M36 28H46C47.1 28 48 28.9 48 30V40C48 44.4 44.4 48 40 48H30C28.9 48 28 47.1 28 46V36C28 31.6 31.6 28 36 28Z"
            fill={isMono ? '#FFFFFF' : `url(#${uid}-br)`}
          />
        </g>
      </svg>

      {!symbolOnly && (
        <div className="leading-none">
          <span
            className={cn(
              'font-display font-bold italic tracking-[-0.02em] block',
              textSizes[size],
              wordmarkColor
            )}
          >
            DigitalizandoMX
          </span>
          {showTagline && (
            <span className={cn('text-[11px] font-normal block mt-0.5', taglineColor)}>
              Ecosistema empresarial
            </span>
          )}
        </div>
      )}
    </div>
  );
}
