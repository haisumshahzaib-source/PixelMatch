/**
 * Button — Atomic UI Component
 *
 * Supports: primary-blue, primary-violet, ghost, text variants.
 * Scale animation on press, loading state with spinner.
 * Full-width or auto-width via `fullWidth` prop.
 */

import React from 'react';
import { motion, HTMLMotionProps } from 'framer-motion';

// ─── Types ────────────────────────────────────────────────────────────────────

type ButtonVariant = 'primary-blue' | 'primary-violet' | 'ghost' | 'text';
type ButtonSize    = 'sm' | 'md' | 'lg';

interface ButtonProps extends Omit<HTMLMotionProps<'button'>, 'variant' | 'size' | 'children'> {
  variant?:   ButtonVariant;
  size?:      ButtonSize;
  fullWidth?: boolean;
  isLoading?: boolean;
  leftIcon?:  React.ReactNode;
  rightIcon?: React.ReactNode;
  children:   React.ReactNode;
}

// ─── Style Maps ───────────────────────────────────────────────────────────────

const variantClasses: Record<ButtonVariant, string> = {
  'primary-blue':   'btn-primary-blue',
  'primary-violet': 'btn-primary-violet',
  'ghost':          'btn-ghost',
  'text':           'text-accent-blue font-medium text-body underline-offset-2 hover:underline bg-transparent',
};

const sizeClasses: Record<ButtonSize, string> = {
  sm: 'py-2.5 px-4 text-body-sm rounded-md',
  md: 'py-3.5 px-6 text-body rounded-md',
  lg: 'py-4 px-8 text-body rounded-md',
};

// ─── Spinner ──────────────────────────────────────────────────────────────────

const Spinner: React.FC = () => (
  <svg
    className="animate-spin h-4 w-4"
    xmlns="http://www.w3.org/2000/svg"
    fill="none"
    viewBox="0 0 24 24"
    aria-hidden="true"
  >
    <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
    <path
      className="opacity-75"
      fill="currentColor"
      d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z"
    />
  </svg>
);

// ─── Component ────────────────────────────────────────────────────────────────

const Button: React.FC<ButtonProps> = ({
  variant    = 'primary-blue',
  size       = 'lg',
  fullWidth  = false,
  isLoading  = false,
  leftIcon,
  rightIcon,
  children,
  disabled,
  className  = '',
  ...rest
}) => {
  const isDisabled = disabled || isLoading;

  // For primary variants, size classes are already in the component classes.
  // For ghost/text, apply explicit size classes.
  const needsSizeClass = variant === 'ghost' || variant === 'text';

  return (
    <motion.button
      whileTap={isDisabled ? {} : { scale: 0.97 }}
      transition={{ duration: 0.15 }}
      disabled={isDisabled}
      aria-busy={isLoading}
      className={[
        variantClasses[variant],
        needsSizeClass ? sizeClasses[size] : '',
        fullWidth ? 'w-full' : '',
        isDisabled ? 'opacity-60 cursor-not-allowed' : '',
        className,
      ]
        .filter(Boolean)
        .join(' ')}
      {...rest}
    >
      {isLoading ? (
        <Spinner />
      ) : (
        <>
          {leftIcon && <span aria-hidden="true">{leftIcon}</span>}
          {children}
          {rightIcon && <span aria-hidden="true">{rightIcon}</span>}
        </>
      )}
    </motion.button>
  );
};

export default Button;
