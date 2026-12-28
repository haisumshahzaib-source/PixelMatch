// ============================================================
// PixelMatch - Booking time helpers
// A booking happens on a calendar date, at a local start time, in the
// client's time zone, inside a part of the day (time slot). From those
// we compute `startsAt`, the exact UTC instant, so overlap checks and
// "is it in the past?" are correct across time zones and DST.
// ============================================================

const DEFAULT_TIME_ZONE = "Asia/Karachi";

// A multi-day event (e.g. Mehndi, Baraat, Walima) repeats the same start time
// and hours on each consecutive day.
const MAX_EVENT_DAYS = 7;

// Half-open [start, end) in local "HH:mm". Night runs to midnight.
const TIME_SLOTS = {
  morning: { label: "Morning", hint: "Day", start: "06:00", end: "12:00" },
  noon:    { label: "Noon",    hint: "Afternoon", start: "12:00", end: "16:00" },
  evening: { label: "Evening", hint: "Eve", start: "16:00", end: "20:00" },
  night:   { label: "Night",   hint: "Late", start: "20:00", end: "24:00" }, // also 00:00–06:00
};
const TIME_SLOT_KEYS = Object.keys(TIME_SLOTS);

const HHMM = /^([01]\d|2[0-3]):([0-5]\d)$/;
const YMD = /^(\d{4})-(\d{2})-(\d{2})/;

const toMinutes = (hhmm) => {
  const [h, m] = hhmm.split(":").map(Number);
  return h * 60 + m;
};

const isValidTime = (t) => typeof t === "string" && HHMM.test(t);

const isValidTimeZone = (tz) => {
  if (typeof tz !== "string" || !tz.trim()) return false;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: tz });
    return true;
  } catch {
    return false;
  }
};

/** Which slot a local "HH:mm" falls in (times before 06:00 count as night). */
const slotForTime = (hhmm) => {
  const m = toMinutes(hhmm);
  for (const key of TIME_SLOT_KEYS) {
    const s = TIME_SLOTS[key];
    if (m >= toMinutes(s.start) && m < toMinutes(s.end)) return key;
  }
  return "night";
};

const isTimeInSlot = (hhmm, slot) => {
  const s = TIME_SLOTS[slot];
  if (!s) return false;
  const m = toMinutes(hhmm);
  if (slot === "night" && m < toMinutes(TIME_SLOTS.morning.start)) return true; // after midnight
  return m >= toMinutes(s.start) && m < toMinutes(s.end);
};

/** The calendar date the user picked, as "YYYY-MM-DD", from "2026-12-20" or any ISO string. */
const toDateString = (input) => {
  if (typeof input === "string") {
    const m = input.match(YMD);
    if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  }
  const d = new Date(input);
  if (isNaN(d.getTime())) return null;
  return d.toISOString().slice(0, 10);
};

/** Offset in ms of `timeZone` from UTC at the instant `date` (positive east of UTC). */
const tzOffsetMs = (date, timeZone) => {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hourCycle: "h23",
    year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", second: "2-digit",
  }).formatToParts(date);
  const v = Object.fromEntries(parts.map((p) => [p.type, p.value]));
  const asUtc = Date.UTC(+v.year, +v.month - 1, +v.day, +v.hour, +v.minute, +v.second);
  return asUtc - Math.floor(date.getTime() / 1000) * 1000;
};

/** Local wall-clock date + time in a zone → the UTC instant. DST-safe (two-pass). */
const zonedTimeToUtc = (dateStr, hhmm, timeZone) => {
  const [y, mo, d] = dateStr.split("-").map(Number);
  const [h, mi] = hhmm.split(":").map(Number);
  const wall = Date.UTC(y, mo - 1, d, h, mi);
  let guess = wall - tzOffsetMs(new Date(wall), timeZone);
  guess = wall - tzOffsetMs(new Date(guess), timeZone);
  return new Date(guess);
};

/**
 * Validate and normalise booking time input.
 * Returns { ok: true, value: { dateStr, startTime, timeSlot, timeZone, startsAt, endsAt, durationHours } }
 * or { ok: false, message }.
 */
const resolveBookingTime = ({ eventDate, startTime, timeSlot, timeZone, duration, eventDays }, now = new Date()) => {
  const dateStr = toDateString(eventDate);
  if (!dateStr) return { ok: false, message: "Please choose a valid event date." };

  const tz = timeZone == null || timeZone === "" ? DEFAULT_TIME_ZONE : timeZone;
  if (!isValidTimeZone(tz)) return { ok: false, message: `Unknown time zone "${timeZone}".` };

  if (timeSlot != null && timeSlot !== "" && !TIME_SLOTS[timeSlot]) {
    return { ok: false, message: `Time of day must be one of: ${TIME_SLOT_KEYS.join(", ")}.` };
  }

  let start = startTime;
  if (start == null || start === "") {
    start = timeSlot ? TIME_SLOTS[timeSlot].start : "09:00";
  }
  if (!isValidTime(start)) return { ok: false, message: "Start time must look like HH:mm (e.g. 18:30)." };

  const slot = timeSlot || slotForTime(start);
  if (!isTimeInSlot(start, slot)) {
    const s = TIME_SLOTS[slot];
    return {
      ok: false,
      message: `${start} is not in the ${s.label.toLowerCase()} (${s.start}–${s.end === "24:00" ? "00:00" : s.end}). Pick a time inside it or change the time of day.`,
    };
  }

  const durationHours = duration == null || duration === "" ? 4 : Number(duration);
  if (!Number.isFinite(durationHours) || durationHours <= 0 || durationHours > 24) {
    return { ok: false, message: "Duration must be between 1 and 24 hours." };
  }

  const days = parseEventDays(eventDays);
  if (!days.ok) return { ok: false, message: days.message };

  const startsAt = zonedTimeToUtc(dateStr, start, tz);
  if (startsAt.getTime() <= now.getTime()) {
    return { ok: false, message: "That date and time has already passed. Please pick a time in the future." };
  }
  const endsAt = new Date(startsAt.getTime() + durationHours * 3600 * 1000);
  const dayStrings = Array.from({ length: days.value }, (_, i) => addDaysToDateString(dateStr, i));
  // [start, end) of the shoot on every day of the event (DST-safe per day).
  const intervals = dayStrings.map((d, i) => {
    const s = i === 0 ? startsAt : zonedTimeToUtc(d, start, tz);
    return { start: s, end: new Date(s.getTime() + durationHours * 3600 * 1000) };
  });

  return {
    ok: true,
    value: {
      dateStr, startTime: start, timeSlot: slot, timeZone: tz, startsAt, endsAt, durationHours,
      eventDays: days.value, dayStrings, endDateStr: dayStrings[dayStrings.length - 1], intervals,
    },
  };
};

/** [start, end) of an existing booking, rebuilding it for bookings made before time zones existed. */
const bookingInterval = (b) => {
  let start = b.startsAt ? new Date(b.startsAt) : null;
  if (!start || isNaN(start.getTime())) {
    const dateStr = toDateString(b.eventDate);
    const t = isValidTime(b.startTime) ? b.startTime : "09:00";
    const tz = isValidTimeZone(b.timeZone) ? b.timeZone : DEFAULT_TIME_ZONE;
    if (!dateStr) return null;
    start = zonedTimeToUtc(dateStr, t, tz);
  }
  const hours = Number(b.duration) > 0 ? Number(b.duration) : 1;
  return { start, end: new Date(start.getTime() + hours * 3600 * 1000) };
};

const overlaps = (a, b) => a.start < b.end && b.start < a.end;

/** "2026-12-20" + 2 → "2026-12-22" (calendar arithmetic, no time zone involved). */
const addDaysToDateString = (dateStr, n) => {
  const d = new Date(`${dateStr}T00:00:00.000Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};

/** Validate the number of event days (missing → 1). */
function parseEventDays(value) {
  if (value == null || value === "") return { ok: true, value: 1 };
  const n = Number(value);
  if (!Number.isInteger(n) || n < 1 || n > MAX_EVENT_DAYS) {
    return { ok: false, message: `An event can last from 1 to ${MAX_EVENT_DAYS} days.` };
  }
  return { ok: true, value: n };
}

/** Days of a stored booking (old bookings and bad values count as 1). */
const eventDaysOf = (b) => {
  const n = Number(b && b.eventDays);
  return Number.isInteger(n) && n >= 1 && n <= MAX_EVENT_DAYS ? n : 1;
};

/** Every calendar day of a stored booking, as "YYYY-MM-DD". */
const bookingDayStrings = (b) => {
  const first = toDateString(b && b.eventDate);
  if (!first) return [];
  return Array.from({ length: eventDaysOf(b) }, (_, i) => addDaysToDateString(first, i));
};

/** [start, end) of a stored booking's shoot on each of its days. */
const bookingIntervals = (b) => {
  const first = bookingInterval(b);
  if (!first) return [];
  const days = bookingDayStrings(b);
  if (days.length <= 1) return [first];
  const ms = first.end.getTime() - first.start.getTime();
  const tz = isValidTimeZone(b.timeZone) ? b.timeZone : DEFAULT_TIME_ZONE;
  const t = isValidTime(b.startTime) ? b.startTime : null;
  return days.map((d, i) => {
    if (i === 0) return first;
    const start = t ? zonedTimeToUtc(d, t, tz) : new Date(first.start.getTime() + i * 86400000);
    return { start, end: new Date(start.getTime() + ms) };
  });
};

/** True when any day of booking a clashes with any day of booking b. */
const bookingsOverlap = (a, b) => {
  const ai = Array.isArray(a) ? a : bookingIntervals(a);
  const bi = Array.isArray(b) ? b : bookingIntervals(b);
  return ai.some((x) => bi.some((y) => overlaps(x, y)));
};

/**
 * Mongo filter: bookings whose days touch [rangeStart, rangeEnd], including a
 * multi-day event that started earlier and is still running (eventEndDate).
 * Combine with other conditions; it uses $or, so wrap in $and next to another $or.
 */
const eventDaysTouch = (rangeStart, rangeEnd) => ({
  eventDate: { $lte: rangeEnd },
  $or: [{ eventDate: { $gte: rangeStart } }, { eventEndDate: { $gte: rangeStart } }],
});

/** UTC day bounds of "YYYY-MM-DD". */
const utcDayBounds = (dateStr) => ({
  start: new Date(`${dateStr}T00:00:00.000Z`),
  end: new Date(`${dateStr}T23:59:59.999Z`),
});

/** "Sat, 20 Dec 2026 · 6:30 PM (Evening, Asia/Karachi)" */
const describeBookingTime = ({ startsAt, timeZone, timeSlot }) => {
  const tz = isValidTimeZone(timeZone) ? timeZone : DEFAULT_TIME_ZONE;
  const when = new Intl.DateTimeFormat("en-GB", {
    timeZone: tz, weekday: "short", day: "numeric", month: "short", year: "numeric",
  }).format(startsAt);
  const time = new Intl.DateTimeFormat("en-US", { timeZone: tz, hour: "numeric", minute: "2-digit" }).format(startsAt);
  const slot = TIME_SLOTS[timeSlot]?.label;
  return `${when} · ${time} (${slot ? `${slot}, ` : ""}${tz})`;
};

module.exports = {
  DEFAULT_TIME_ZONE,
  TIME_SLOTS,
  TIME_SLOT_KEYS,
  isValidTime,
  isValidTimeZone,
  slotForTime,
  isTimeInSlot,
  toDateString,
  zonedTimeToUtc,
  resolveBookingTime,
  bookingInterval,
  overlaps,
  describeBookingTime,
  MAX_EVENT_DAYS,
  addDaysToDateString,
  parseEventDays,
  eventDaysOf,
  bookingDayStrings,
  bookingIntervals,
  bookingsOverlap,
  eventDaysTouch,
  utcDayBounds,
};
