import React from 'react';

/** Parts of the day a client can book. Mirrors backend utils/bookingTime.js. */
export const BOOKING_SLOTS = [
  { key: 'morning', label: 'Morning', range: '6 AM – 12 PM', icon: '🌅', start: 6 * 60, end: 12 * 60 },
  { key: 'noon', label: 'Noon', range: '12 – 4 PM', icon: '☀️', start: 12 * 60, end: 16 * 60 },
  { key: 'evening', label: 'Evening', range: '4 – 8 PM', icon: '🌇', start: 16 * 60, end: 20 * 60 },
  { key: 'night', label: 'Night', range: '8 PM – 12 AM', icon: '🌙', start: 20 * 60, end: 24 * 60 },
] as const;

export type BookingSlotKey = (typeof BOOKING_SLOTS)[number]['key'];

const pad = (n: number) => String(n).padStart(2, '0');
const toHHMM = (min: number) => `${pad(Math.floor(min / 60))}:${pad(min % 60)}`;

export const slotStartTimes = (key: BookingSlotKey): string[] => {
  const s = BOOKING_SLOTS.find((x) => x.key === key) ?? BOOKING_SLOTS[0];
  const out: string[] = [];
  for (let m = s.start; m < s.end; m += 30) out.push(toHHMM(m));
  return out;
};

/** "18:30" → "6:30 PM" */
export const formatHHMM = (hhmm: string) => {
  const [h, m] = hhmm.split(':').map(Number);
  return `${h % 12 === 0 ? 12 : h % 12}:${pad(m || 0)} ${h < 12 ? 'AM' : 'PM'}`;
};

const COMMON_ZONES = [
  'Asia/Karachi', 'Asia/Dubai', 'Asia/Riyadh', 'Asia/Qatar', 'Asia/Kolkata', 'Asia/Dhaka', 'Europe/Istanbul',
  'Europe/London', 'Europe/Berlin', 'America/New_York', 'America/Chicago', 'America/Los_Angeles',
  'America/Toronto', 'Australia/Sydney', 'UTC',
];

export const browserTimeZone = (): string => {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Karachi';
  } catch {
    return 'Asia/Karachi';
  }
};

/** "GMT+5" for a zone right now */
export const zoneOffsetLabel = (tz: string): string => {
  try {
    const part = new Intl.DateTimeFormat('en-US', { timeZone: tz, timeZoneName: 'shortOffset' })
      .formatToParts(new Date())
      .find((p) => p.type === 'timeZoneName');
    return part?.value || tz;
  } catch {
    return tz;
  }
};

/** Minutes since midnight right now in `tz`, and today's date there ("YYYY-MM-DD"). */
const nowIn = (tz: string) => {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-CA', {
      timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
    }).formatToParts(new Date()).map((p) => [p.type, p.value])
  );
  return { date: `${parts.year}-${parts.month}-${parts.day}`, minutes: Number(parts.hour) * 60 + Number(parts.minute) };
};

interface Props {
  date: string; // YYYY-MM-DD
  slot: BookingSlotKey;
  startTime: string;
  timeZone: string;
  onSlot: (s: BookingSlotKey) => void;
  onTime: (t: string) => void;
  onZone: (z: string) => void;
}

export const BookingTimePicker: React.FC<Props> = ({ date, slot, startTime, timeZone, onSlot, onTime, onZone }) => {
  const zones = Array.from(new Set([browserTimeZone(), ...COMMON_ZONES, timeZone]));
  let now: { date: string; minutes: number } | null = null;
  try {
    now = nowIn(timeZone);
  } catch {
    now = null;
  }
  const isPast = (t: string) => {
    if (!now || date !== now.date) return !!now && date < now.date;
    const [h, m] = t.split(':').map(Number);
    return h * 60 + m <= now.minutes;
  };

  return (
    <div className="space-y-5">
      <div>
        <label className="block text-caption font-semibold text-text-muted uppercase tracking-wider mb-2">Time of day *</label>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          {BOOKING_SLOTS.map((s) => {
            const active = s.key === slot;
            return (
              <button
                key={s.key}
                type="button"
                onClick={() => onSlot(s.key)}
                aria-pressed={active}
                className={`rounded-xl border px-3 py-3 text-center transition-all ${
                  active
                    ? 'border-accent-violet bg-accent-violet/15 text-text-primary shadow-[0_0_0_1px_rgba(124,58,237,0.5)]'
                    : 'border-border-subtle bg-bg-surface-2 text-text-secondary hover:border-border-medium hover:text-text-primary'
                }`}
              >
                <span className="block text-lg leading-none" aria-hidden>{s.icon}</span>
                <span className="block text-sm font-semibold mt-1.5">{s.label}</span>
                <span className="block text-[11px] text-text-muted">{s.range}</span>
              </button>
            );
          })}
        </div>
      </div>

      <div>
        <label className="block text-caption font-semibold text-text-muted uppercase tracking-wider mb-2">Start time *</label>
        <div className="flex flex-wrap gap-2">
          {slotStartTimes(slot).map((t) => {
            const past = isPast(t);
            const active = t === startTime;
            return (
              <button
                key={t}
                type="button"
                disabled={past}
                onClick={() => onTime(t)}
                className={`px-3 py-1.5 rounded-full border text-sm transition-colors ${
                  active
                    ? 'bg-accent-violet border-accent-violet text-white font-semibold'
                    : 'bg-bg-surface-2 border-border-subtle text-text-primary hover:border-border-medium'
                } disabled:opacity-35 disabled:line-through disabled:cursor-not-allowed`}
              >
                {formatHHMM(t)}
              </button>
            );
          })}
        </div>
      </div>

      <div>
        <label className="block text-caption font-semibold text-text-muted uppercase tracking-wider mb-2">Time zone *</label>
        <select
          value={timeZone}
          onChange={(e) => onZone(e.target.value)}
          className="w-full bg-bg-surface-2 border border-border-subtle rounded-xl px-4 py-3 text-text-primary focus:outline-none focus:border-accent-blue text-body-sm"
        >
          {zones.map((z) => (
            <option key={z} value={z}>
              {z.replace(/_/g, ' ')} ({zoneOffsetLabel(z)})
            </option>
          ))}
        </select>
      </div>
    </div>
  );
};

/** "Sat, 20 Dec 2026 · 6:30 PM · Evening (GMT+5)" — in the booking's own zone. */
export const describeBookingWhen = (b: { eventDate?: string; startTime?: string; timeSlot?: string | null; timeZone?: string }) => {
  if (!b.eventDate) return 'Date TBD';
  const day = b.eventDate.slice(0, 10);
  const d = new Date(`${day}T12:00:00Z`);
  const dateText = d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
  if (!b.startTime || !/^\d{2}:\d{2}$/.test(b.startTime)) return dateText;
  const slot = BOOKING_SLOTS.find((s) => s.key === b.timeSlot)?.label;
  const zone = b.timeZone ? zoneOffsetLabel(b.timeZone) : '';
  return `${dateText} · ${formatHHMM(b.startTime)}${slot ? ` · ${slot}` : ''}${zone ? ` (${zone})` : ''}`;
};

export default BookingTimePicker;
