// ============================================================
// PixelMatch - Consolidated Availability Service (T3.3)
// Single source of truth for photographer and freelancer availability.
// Used across Search, Freelancer Matching, and Booking creation.
// ============================================================

const AvailabilityCalendar = require("../models/AvailabilityCalendar");
const SlotHold = require("../models/SlotHold");
const Booking = require("../models/Booking");
const { BOOKING_STATUS } = require("../utils/constants");
const { eventDaysTouch, utcDayBounds, addDaysToDateString, MAX_EVENT_DAYS } = require("../utils/bookingTime");

const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

/**
 * Normalizes an incoming date (Date object or string) to YYYY-MM-DD string and Date object.
 * Correctly accounts for timezone representations.
 *
 * @param {Date|string} dateInput
 * @returns {{ dateStr: string, dateObj: Date, dayOfWeek: string }}
 */
function normalizeDate(dateInput) {
    let dateObj;
    if (typeof dateInput === "string") {
        // If string contains explicit time or timezone offset
        dateObj = new Date(dateInput);
    } else if (dateInput instanceof Date) {
        dateObj = dateInput;
    } else {
        dateObj = new Date(dateInput);
    }

    if (isNaN(dateObj.getTime())) {
        throw new Error("Invalid date provided.");
    }

    // Extract ISO date string YYYY-MM-DD
    const dateStr = dateObj.toISOString().split("T")[0];
    const dayOfWeek = DAYS[dateObj.getUTCDay()];

    return { dateStr, dateObj, dayOfWeek };
}

/**
 * Checks whether a single photographer is available for a given date and optional slot.
 *
 * @param {Object} params
 * @param {string|mongoose.Types.ObjectId} params.photographerId
 * @param {Date|string} params.date
 * @param {string} [params.startTime] - "HH:MM" 24h format
 * @param {string} [params.endTime]   - "HH:MM" 24h format
 * @param {number} [params.duration]  - Duration in hours
 * @returns {Promise<{ available: boolean, reason?: string, calendar?: Object }>}
 */
async function isAvailable({ photographerId, date, startTime, endTime, duration, excludeBookingId, checkWorkingDays = true, checkWorkingHours = true }) {
    if (!photographerId) {
        return { available: false, reason: "Photographer ID is required." };
    }
    if (!date) {
        return { available: false, reason: "Date is required." };
    }

    let dateInfo;
    try {
        dateInfo = normalizeDate(date);
    } catch (err) {
        return { available: false, reason: "Invalid date format." };
    }

    const { dateStr, dayOfWeek } = dateInfo;
    const todayStr = new Date().toISOString().split("T")[0];

    // 1. Reject past dates
    if (dateStr < todayStr) {
        return { available: false, reason: "Cannot check or book availability for past dates." };
    }

    // 2. Fetch photographer's calendar
    let calendar = await AvailabilityCalendar.findOne({ photographer: photographerId }).lean();
    if (!calendar) {
        calendar = {
            photographer: photographerId,
            dates: [],
            workingDays: ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"],
            workingHours: { startTime: "09:00", endTime: "18:00" },
        };
    }

    // 3. Check explicit date exceptions in calendar.dates
    const dateException = (calendar.dates || []).find((d) => {
        // The booking being rescheduled never blocks itself.
        if (excludeBookingId && d.bookingId && String(d.bookingId) === String(excludeBookingId)) return false;
        const dStr = new Date(d.date).toISOString().split("T")[0];
        return dStr === dateStr;
    });

    if (dateException) {
        if (dateException.status === "blocked") {
            return {
                available: false,
                reason: dateException.notes ? `Photographer unavailable: ${dateException.notes}` : "Photographer has blocked this date.",
                exception: dateException,
            };
        }
        if (dateException.status === "booked") {
            return {
                available: false,
                reason: "Photographer is already booked on this date.",
                exception: dateException,
            };
        }
        if (dateException.status === "on-hold") {
            return {
                available: false,
                reason: "This date is currently on hold.",
                exception: dateException,
            };
        }
        // status === "available" -> explicitly available override
    } else if (checkWorkingDays) {
        // 4. If no explicit override, check weekly working days
        const workingDays = calendar.workingDays || ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"];
        if (!workingDays.includes(dayOfWeek)) {
            return {
                available: false,
                reason: `Photographer does not work on ${dayOfWeek}s.`,
            };
        }
    }

    // 5. Check working hours if startTime is specified and checkWorkingHours is enabled
    if (startTime && checkWorkingHours) {
        const workStart = calendar.workingHours?.startTime || "09:00";
        const workEnd = calendar.workingHours?.endTime || "18:00";

        if (startTime < workStart || startTime > workEnd) {
            return {
                available: false,
                reason: `Requested time ${startTime} is outside working hours (${workStart} - ${workEnd}).`,
            };
        }

        if (endTime && endTime > workEnd) {
            return {
                available: false,
                reason: `Requested end time ${endTime} exceeds working hours (${workEnd}).`,
            };
        }

        if (duration && !endTime) {
            const [startH, startM] = startTime.split(":").map(Number);
            const totalEndH = startH + Number(duration);
            const calcEndTime = `${String(totalEndH).padStart(2, "0")}:${String(startM || 0).padStart(2, "0")}`;
            if (calcEndTime > workEnd) {
                return {
                    available: false,
                    reason: `Requested booking duration of ${duration} hours extends past working hours (${workEnd}).`,
                };
            }
        }
    }

    // 6. Check active slot holds (DEF-01)
    const now = new Date();
    const holdQuery = {
        photographer: photographerId,
        date: dateStr,
        expiresAt: { $gt: now },
    };
    if (startTime) {
        holdQuery.slot = startTime;
    }
    // A booking being rescheduled never blocks itself.
    if (excludeBookingId) holdQuery.bookingId = { $ne: excludeBookingId };
    const activeHold = await SlotHold.findOne(holdQuery).lean();
    if (activeHold) {
        return {
            available: false,
            reason: "This photographer time slot is currently on hold by another client.",
            hold: activeHold,
        };
    }

    // 7. Check existing active bookings
    const activeStatuses = [
        BOOKING_STATUS.PENDING,
        BOOKING_STATUS.ACCEPTED,
        BOOKING_STATUS.TEAM_FORMING,
        BOOKING_STATUS.CONFIRMED,
        BOOKING_STATUS.IN_PROGRESS,
    ];
    // Includes later days of a multi-day event that started before this date.
    const day = utcDayBounds(dateStr);
    const bookingQuery = {
        contractor: photographerId,
        ...eventDaysTouch(day.start, day.end),
        status: { $in: activeStatuses },
    };
    if (startTime) {
        bookingQuery.startTime = startTime;
    }
    if (excludeBookingId) bookingQuery._id = { $ne: excludeBookingId };
    const existingBooking = await Booking.findOne(bookingQuery).lean();
    if (existingBooking) {
        return {
            available: false,
            reason: "Photographer already has a booking for this slot.",
            booking: existingBooking,
        };
    }

    return {
        available: true,
        calendar,
    };
}

/**
 * Batch checks availability for multiple photographers on a given date.
 * Optimized for discovery/search queries using batch DB operations.
 *
 * @param {Object} params
 * @param {Array<string|mongoose.Types.ObjectId>} params.photographerIds
 * @param {Date|string} params.date
 * @param {string} [params.startTime]
 * @param {number} [params.duration]
 * @returns {Promise<Set<string>>} Set of available photographer user ID strings
 */
async function batchCheckAvailability({ photographerIds, date, startTime, duration, days = 1 }) {
    if (!photographerIds || photographerIds.length === 0) {
        return new Set();
    }

    // Multi-day event: available only when free on every day.
    const dayCount = Number.isInteger(Number(days)) && Number(days) > 1 ? Math.min(Number(days), MAX_EVENT_DAYS) : 1;
    if (dayCount > 1) {
        let first;
        try {
            first = normalizeDate(date).dateStr;
        } catch (err) {
            return new Set();
        }
        let available = null;
        for (let i = 0; i < dayCount; i++) {
            const ids = available ? [...available] : photographerIds;
            if (!ids.length) break;
            available = await batchCheckAvailability({ photographerIds: ids, date: addDaysToDateString(first, i), startTime, duration });
        }
        return available || new Set();
    }

    let dateInfo;
    try {
        dateInfo = normalizeDate(date);
    } catch (err) {
        return new Set();
    }

    const { dateStr, dayOfWeek } = dateInfo;
    const idStrings = photographerIds.map((id) => String(id));
    const now = new Date();

    // 1. Fetch calendars for all photographers
    const calendars = await AvailabilityCalendar.find({
        photographer: { $in: photographerIds },
    }).lean();

    const calendarMap = new Map();
    for (const cal of calendars) {
        calendarMap.set(String(cal.photographer), cal);
    }

    // 2. Fetch active holds
    const holdQuery = {
        photographer: { $in: photographerIds },
        date: dateStr,
        expiresAt: { $gt: now },
    };
    if (startTime) holdQuery.slot = startTime;
    const holds = await SlotHold.find(holdQuery).lean();
    const heldPhotographerIds = new Set(holds.map((h) => String(h.photographer)));

    // 3. Fetch active bookings
    const activeStatuses = [
        BOOKING_STATUS.PENDING,
        BOOKING_STATUS.ACCEPTED,
        BOOKING_STATUS.TEAM_FORMING,
        BOOKING_STATUS.CONFIRMED,
        BOOKING_STATUS.IN_PROGRESS,
    ];
    const day = utcDayBounds(dateStr);
    const bookingQuery = {
        contractor: { $in: photographerIds },
        ...eventDaysTouch(day.start, day.end),
        status: { $in: activeStatuses },
    };
    if (startTime) bookingQuery.startTime = startTime;
    const bookings = await Booking.find(bookingQuery).lean();
    const bookedPhotographerIds = new Set(bookings.map((b) => String(b.contractor)));

    const availableIds = new Set();

    for (const idStr of idStrings) {
        if (heldPhotographerIds.has(idStr) || bookedPhotographerIds.has(idStr)) {
            continue;
        }

        const cal = calendarMap.get(idStr);
        const workingDays = cal?.workingDays || ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"];
        const workStart = cal?.workingHours?.startTime || "09:00";
        const workEnd = cal?.workingHours?.endTime || "18:00";

        // Check date exceptions
        const dateException = (cal?.dates || []).find((d) => {
            const dStr = new Date(d.date).toISOString().split("T")[0];
            return dStr === dateStr;
        });

        if (dateException) {
            if (dateException.status !== "available") {
                continue;
            }
        } else {
            // Check day of week
            if (!workingDays.includes(dayOfWeek)) {
                continue;
            }
        }

        // Check working hours
        if (startTime) {
            if (startTime < workStart || startTime > workEnd) {
                continue;
            }
            if (duration) {
                const [startH, startM] = startTime.split(":").map(Number);
                const totalEndH = startH + Number(duration);
                const calcEndTime = `${String(totalEndH).padStart(2, "0")}:${String(startM || 0).padStart(2, "0")}`;
                if (calcEndTime > workEnd) {
                    continue;
                }
            }
        }

        availableIds.add(idStr);
    }

    return availableIds;
}

module.exports = {
    isAvailable,
    batchCheckAvailability,
    normalizeDate,
};
