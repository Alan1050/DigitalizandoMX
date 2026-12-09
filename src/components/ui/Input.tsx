import React from 'react';
import { cn } from '../../utils/cn';

interface BaseFieldProps {
  label?: string;
  helperText?: string;
  error?: string;
  containerClassName?: string;
}

export interface InputProps
  extends React.InputHTMLAttributes<HTMLInputElement>,
    BaseFieldProps {
  leftIcon?: React.ReactNode;
  rightSlot?: React.ReactNode;
}

export const Input = React.forwardRef<HTMLInputElement, InputProps>(
  (
    {
      label,
      helperText,
      error,
      leftIcon,
      rightSlot,
      id,
      className,
      containerClassName,
      ...props
    },
    ref
  ) => {
    const generatedId = React.useId();
    const fieldId = id ?? generatedId;

    return (
      <div className={cn('space-y-1.5', containerClassName)}>
        {label && (
          <label
            htmlFor={fieldId}
            className="block text-xs font-medium text-ink"
          >
            {label}
          </label>
        )}
        <div className="relative">
          {leftIcon && (
            <span className="absolute left-3 top-1/2 -translate-y-1/2 text-ink-subtle pointer-events-none">
              {leftIcon}
            </span>
          )}
          <input
            ref={ref}
            id={fieldId}
            aria-invalid={Boolean(error)}
            className={cn(
              'w-full h-10 rounded-lg border bg-surface text-sm text-ink placeholder:text-ink-subtle transition-colors focus:outline-none focus:border-brand focus:ring-2 focus:ring-brand/15 disabled:bg-surface-subtle disabled:cursor-not-allowed',
              leftIcon ? 'pl-9' : 'pl-3',
              rightSlot ? 'pr-10' : 'pr-3',
              error ? 'border-danger focus:border-danger focus:ring-danger/15' : 'border-border-strong',
              className
            )}
            {...props}
          />
          {rightSlot && (
            <div className="absolute right-2.5 top-1/2 -translate-y-1/2">
              {rightSlot}
            </div>
          )}
        </div>
        {error ? (
          <p className="text-xs text-danger" role="alert">
            {error}
          </p>
        ) : (
          helperText && <p className="text-xs text-ink-muted">{helperText}</p>
        )}
      </div>
    );
  }
);
Input.displayName = 'Input';

export interface TextareaProps
  extends React.TextareaHTMLAttributes<HTMLTextAreaElement>,
    BaseFieldProps {}

export const Textarea = React.forwardRef<HTMLTextAreaElement, TextareaProps>(
  ({ label, helperText, error, id, className, containerClassName, ...props }, ref) => {
    const generatedId = React.useId();
    const fieldId = id ?? generatedId;

    return (
      <div className={cn('space-y-1.5', containerClassName)}>
        {label && (
          <label htmlFor={fieldId} className="block text-xs font-medium text-ink">
            {label}
          </label>
        )}
        <textarea
          ref={ref}
          id={fieldId}
          aria-invalid={Boolean(error)}
          className={cn(
            'w-full min-h-[88px] rounded-lg border bg-surface px-3 py-2 text-sm text-ink placeholder:text-ink-subtle transition-colors focus:outline-none focus:border-brand focus:ring-2 focus:ring-brand/15 disabled:bg-surface-subtle',
            error ? 'border-danger focus:border-danger focus:ring-danger/15' : 'border-border-strong',
            className
          )}
          {...props}
        />
        {error ? (
          <p className="text-xs text-danger" role="alert">
            {error}
          </p>
        ) : (
          helperText && <p className="text-xs text-ink-muted">{helperText}</p>
        )}
      </div>
    );
  }
);
Textarea.displayName = 'Textarea';

export interface SelectProps
  extends React.SelectHTMLAttributes<HTMLSelectElement>,
    BaseFieldProps {}

export const Select = React.forwardRef<HTMLSelectElement, SelectProps>(
  ({ label, helperText, error, id, className, containerClassName, children, ...props }, ref) => {
    const generatedId = React.useId();
    const fieldId = id ?? generatedId;

    return (
      <div className={cn('space-y-1.5', containerClassName)}>
        {label && (
          <label htmlFor={fieldId} className="block text-xs font-medium text-ink">
            {label}
          </label>
        )}
        <select
          ref={ref}
          id={fieldId}
          aria-invalid={Boolean(error)}
          className={cn(
            'w-full h-10 rounded-lg border bg-surface px-3 text-sm text-ink transition-colors focus:outline-none focus:border-brand focus:ring-2 focus:ring-brand/15 disabled:bg-surface-subtle',
            error ? 'border-danger focus:border-danger focus:ring-danger/15' : 'border-border-strong',
            className
          )}
          {...props}
        >
          {children}
        </select>
        {error ? (
          <p className="text-xs text-danger" role="alert">
            {error}
          </p>
        ) : (
          helperText && <p className="text-xs text-ink-muted">{helperText}</p>
        )}
      </div>
    );
  }
);
Select.displayName = 'Select';
