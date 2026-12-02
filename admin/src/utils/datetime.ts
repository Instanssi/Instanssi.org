import { Temporal } from "temporal-polyfill";

export const ADMIN_TIMEZONE = "Europe/Helsinki";

/**
 * Convert ISO datetime string to datetime-local input format.
 * Always uses Europe/Helsinki timezone regardless of browser timezone.
 */
export function toLocalDatetime(isoString: string | null | undefined): string {
    if (!isoString) return "";
    const instant = Temporal.Instant.from(isoString);
    const helsinkiDateTime = instant.toZonedDateTimeISO(ADMIN_TIMEZONE);
    // PlainDateTime.toString() gives YYYY-MM-DDTHH:MM:SS format
    // Slice to 16 chars for datetime-local input (YYYY-MM-DDTHH:MM)
    return helsinkiDateTime.toPlainDateTime().toString().slice(0, 16);
}

/**
 * Convert datetime-local input value to ISO format.
 * Interprets input as Europe/Helsinki time and converts to UTC.
 * Returns null for empty strings.
 */
export function toISODatetime(localString: string): string | null {
    if (!localString) return null;
    const plainDateTime = Temporal.PlainDateTime.from(localString);
    const helsinkiZoned = plainDateTime.toZonedDateTime(ADMIN_TIMEZONE);
    return helsinkiZoned.toInstant().toString();
}

/**
 * Move an ISO datetime by a number of hours in Europe/Helsinki wall-clock time.
 *
 * Matches how the backend shifts times when importing from another event: the
 * local time stays the same across DST changes (18:00 in January becomes 18:00
 * in July when moved by a whole number of days).
 */
export function shiftWallClock(isoString: string, hours: number): string {
    const local = Temporal.Instant.from(isoString)
        .toZonedDateTimeISO(ADMIN_TIMEZONE)
        .toPlainDateTime()
        .add({ hours });
    return local.toZonedDateTime(ADMIN_TIMEZONE).toInstant().toString();
}

/**
 * Suggest how many days to move things when copying them from one event to another.
 *
 * Rounds the difference between the event dates to whole weeks so that weekdays
 * stay the same. Falls back to the exact difference when it is under half a week.
 */
export function suggestEventOffsetDays(fromDate: string, toDate: string): number {
    const days = Temporal.PlainDate.from(fromDate).until(Temporal.PlainDate.from(toDate)).days;
    const weeks = Math.round(days / 7);
    return weeks === 0 ? days : weeks * 7;
}
