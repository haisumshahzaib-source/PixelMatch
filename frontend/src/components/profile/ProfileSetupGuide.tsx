/**
 * ProfileSetupGuide — photographer profile checklist (web)
 *
 * Renders the `steps` array the backend returns from
 * GET /photographers/me/completeness and from the chat PROFILE_INCOMPLETE
 * error, so the rules live only on the server.
 *
 * Every step links to a section anchor on /photographer/edit:
 *   #avatar  #details  #packages  #equipment  #portfolio
 */

import React from 'react';
import { Link } from 'react-router-dom';
import type { ProfileCompleteness, CompletenessStep } from '@/api/photographer.api';

const STEP_ANCHOR: Record<string, string> = {
  avatar:     'avatar',
  bio:        'details',
  categories: 'details',
  location:   'details',
  packages:   'packages',
  equipment:  'equipment',
  portfolio:  'portfolio',
};

const STEP_ICON: Record<string, string> = {
  avatar: '👤', bio: '✍️', categories: '🏷️', location: '📍',
  packages: '📦', equipment: '📷', portfolio: '🖼️',
};

export const stepHref = (step: CompletenessStep | string) =>
  `/photographer/edit#${STEP_ANCHOR[typeof step === 'string' ? step : step.key] || 'details'}`;

export const ProgressRing: React.FC<{ percent: number; size?: number }> = ({ percent, size = 56 }) => {
  const stroke = 5;
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const done = percent >= 100;
  return (
    <div className="relative shrink-0" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} stroke="rgba(255,255,255,0.09)" strokeWidth={stroke} fill="none" />
        <circle
          cx={size / 2} cy={size / 2} r={r}
          stroke={done ? '#22C55E' : '#7C3AED'}
          strokeWidth={stroke} fill="none" strokeLinecap="round"
          strokeDasharray={c} strokeDashoffset={c - (c * percent) / 100}
          style={{ transition: 'stroke-dashoffset 400ms ease' }}
        />
      </svg>
      <span className="absolute inset-0 flex items-center justify-center text-caption font-bold text-text-primary">
        {percent}%
      </span>
    </div>
  );
};

interface StepListProps {
  completeness: ProfileCompleteness;
  /** Called when a step is chosen; defaults to navigating to its anchor. */
  onStep?: (step: CompletenessStep) => void;
}

export const SetupStepList: React.FC<StepListProps> = ({ completeness, onStep }) => {
  const nextKey = completeness.steps.find((s) => !s.done)?.key;
  return (
    <ol className="flex flex-col gap-2">
      {completeness.steps.map((step) => {
        const isNext = step.key === nextKey;
        const content = (
          <div
            className={`flex items-center gap-3 rounded-xl border px-4 py-3 transition-colors ${
              step.done
                ? 'border-border-subtle bg-bg-surface-2/40'
                : isNext
                  ? 'border-accent-violet bg-accent-violet-glow hover:bg-accent-violet/25'
                  : 'border-border-subtle bg-bg-surface-2 hover:border-border-medium'
            }`}
          >
            <span
              className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-body-sm ${
                step.done ? 'bg-success/15 text-success' : 'bg-accent-violet-glow'
              }`}
            >
              {step.done ? '✓' : STEP_ICON[step.key] || '•'}
            </span>
            <span className="flex-1 min-w-0">
              <span className={`block text-body-sm font-semibold ${step.done ? 'text-text-muted line-through' : 'text-text-primary'}`}>
                {step.label}
              </span>
              {!step.done && <span className="block text-caption text-text-secondary mt-0.5">{step.hint}</span>}
            </span>
            {!step.done && <span className="text-text-muted">›</span>}
          </div>
        );
        if (step.done) return <li key={step.key}>{content}</li>;
        return (
          <li key={step.key}>
            {onStep ? (
              <button type="button" className="w-full text-left" onClick={() => onStep(step)}>
                {content}
              </button>
            ) : (
              <Link to={stepHref(step)}>{content}</Link>
            )}
          </li>
        );
      })}
    </ol>
  );
};

interface ModalProps {
  open: boolean;
  completeness: ProfileCompleteness | null;
  title?: string;
  subtitle?: string;
  onClose: () => void;
  onStep: (step: CompletenessStep) => void;
}

/** Modal version, used when a send is blocked in chat. */
export const ProfileSetupModal: React.FC<ModalProps> = ({
  open, completeness, title = 'Complete your profile to message',
  subtitle = 'Clients reply more when they can see your work, gear and prices. Finish these steps and your message is ready to send.',
  onClose, onStep,
}) => {
  if (!open || !completeness) return null;
  const next = completeness.steps.find((s) => !s.done);
  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-lg max-h-[90vh] overflow-y-auto rounded-t-2xl sm:rounded-2xl bg-bg-surface border border-border-subtle p-6 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start gap-4">
          <ProgressRing percent={completeness.percent} />
          <div className="flex-1">
            <h2 className="text-h2 text-text-primary">{title}</h2>
            <p className="text-body-sm text-text-secondary mt-1">{subtitle}</p>
            <p className="text-caption text-accent-violet-mid mt-1">
              {completeness.completed} of {completeness.total} done
            </p>
          </div>
          <button type="button" onClick={onClose} className="text-text-muted hover:text-text-primary text-xl leading-none" aria-label="Close">
            ×
          </button>
        </div>
        <div className="mt-5">
          <SetupStepList completeness={completeness} onStep={onStep} />
        </div>
        {next && (
          <button
            type="button"
            onClick={() => onStep(next)}
            className="mt-5 w-full rounded-xl py-3 font-semibold text-white bg-gradient-to-r from-accent-violet to-pink-600 hover:opacity-90"
          >
            Next: {next.label}
          </button>
        )}
      </div>
    </div>
  );
};

/** Compact banner: progress + continue button. */
export const ProfileProgressBanner: React.FC<{
  completeness: ProfileCompleteness;
  message?: string;
  onContinue: () => void;
}> = ({ completeness, message, onContinue }) => {
  const next = completeness.steps.find((s) => !s.done);
  return (
    <div className="flex items-center gap-4 rounded-2xl border border-accent-violet/40 bg-gradient-to-br from-accent-violet/20 to-pink-600/10 p-4">
      <ProgressRing percent={completeness.percent} size={48} />
      <div className="flex-1 min-w-0">
        <p className="text-body-sm font-semibold text-text-primary">
          {message || `Your profile is ${completeness.percent}% complete`}
        </p>
        <p className="text-caption text-text-secondary">{next ? `Next: ${next.label}` : 'All steps done'}</p>
      </div>
      <button
        type="button"
        onClick={onContinue}
        className="shrink-0 rounded-lg bg-accent-violet px-4 py-2 text-body-sm font-semibold text-white hover:bg-accent-violet-mid"
      >
        Continue
      </button>
    </div>
  );
};
