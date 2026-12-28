/**
 * Skeleton — Loading placeholder components
 * Used in place of spinners to match each screen's layout during data fetching.
 */

import React from 'react';

interface SkeletonProps {
  className?: string;
  rounded?:   'sm' | 'md' | 'lg' | 'full';
  style?:     React.CSSProperties;
}

// ─── Base Skeleton ────────────────────────────────────────────────────────────

export const Skeleton: React.FC<SkeletonProps> = ({
  className = '',
  rounded   = 'md',
  style,
}) => {
  const radiusMap = {
    sm:   'rounded-sm',
    md:   'rounded-md',
    lg:   'rounded-lg',
    full: 'rounded-full',
  };

  return (
    <div
      aria-hidden="true"
      style={style}
      className={`bg-bg-surface-2 animate-pulse ${radiusMap[rounded]} ${className}`}
    />
  );
};

// ─── Skeleton Text (multi-line) ───────────────────────────────────────────────

export const SkeletonText: React.FC<{ lines?: number; className?: string }> = ({
  lines     = 3,
  className = '',
}) => (
  <div className={`flex flex-col gap-2 ${className}`} aria-hidden="true">
    {Array.from({ length: lines }).map((_, i) => (
      <Skeleton
        key={i}
        className={`h-3.5 ${i === lines - 1 ? 'w-3/4' : 'w-full'}`}
      />
    ))}
  </div>
);

// ─── Skeleton Avatar ──────────────────────────────────────────────────────────

export const SkeletonAvatar: React.FC<{ size?: number }> = ({ size = 44 }) => (
  <Skeleton
    rounded="full"
    className={`shrink-0`}
    style={{ width: size, height: size } as React.CSSProperties}
  />
);

// ─── Skeleton Card ────────────────────────────────────────────────────────────

export const SkeletonCard: React.FC<{ className?: string }> = ({
  className = '',
}) => (
  <div className={`card p-4 flex flex-col gap-3 ${className}`} aria-hidden="true">
    <div className="flex items-center gap-3">
      <SkeletonAvatar size={44} />
      <div className="flex-1 flex flex-col gap-2">
        <Skeleton className="h-3.5 w-1/2" />
        <Skeleton className="h-3 w-1/3" />
      </div>
    </div>
    <SkeletonText lines={2} />
  </div>
);

export default Skeleton;
