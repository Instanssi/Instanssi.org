import { Temporal } from "temporal-polyfill";

import { ADMIN_TIMEZONE } from "@/utils/datetime";

import { HOUR_MS, type ScheduleItem } from "./items";

/** Zoom levels of the timeline, in pixels per hour. */
export const ZOOM_LEVELS = [2, 3, 4, 6, 8, 12, 16, 24, 32, 48, 64, 96, 128, 192];
export const MIN_PX_PER_HOUR = 1;
export const MAX_PX_PER_HOUR = ZOOM_LEVELS[ZOOM_LEVELS.length - 1]!;

function startOfDay(epochMs: number): Temporal.ZonedDateTime {
    return Temporal.Instant.fromEpochMilliseconds(epochMs)
        .toZonedDateTimeISO(ADMIN_TIMEZONE)
        .startOfDay();
}

/**
 * Time range to draw, in whole Helsinki days: from the day before the earliest time to the end
 * of the day after the latest time. The spare days leave room for the bars that are open at
 * the start and for dragging past the first and last times. Falls back to the event's date
 * when there are no items.
 */
export function getRange(
    items: readonly ScheduleItem[],
    eventDate: string | null
): { start: number; end: number } {
    const all = items.flatMap((item) => item.times).filter((v): v is number => v !== null);
    if (all.length === 0) {
        const day = eventDate
            ? Temporal.PlainDate.from(eventDate).toZonedDateTime(ADMIN_TIMEZONE)
            : Temporal.Now.zonedDateTimeISO(ADMIN_TIMEZONE).startOfDay();
        return { start: day.epochMilliseconds, end: day.add({ days: 1 }).epochMilliseconds };
    }
    const first = startOfDay(Math.min(...all)).subtract({ days: 1 });
    const last = startOfDay(Math.max(...all)).add({ days: 2 });
    return { start: first.epochMilliseconds, end: last.epochMilliseconds };
}

export type DayTick = { start: number; end: number; date: Temporal.PlainDate };
export type HourTick = { at: number; hour: number };

/** Days of the range, in Helsinki time. Days are 23 or 25 hours long when DST changes. */
export function getDays(range: { start: number; end: number }): DayTick[] {
    const days: DayTick[] = [];
    let day = startOfDay(range.start);
    while (day.epochMilliseconds < range.end) {
        const next = day.add({ days: 1 });
        days.push({
            start: Math.max(day.epochMilliseconds, range.start),
            end: Math.min(next.epochMilliseconds, range.end),
            date: day.toPlainDate(),
        });
        day = next;
    }
    return days;
}

/** Hours of the range whose Helsinki hour is a multiple of `everyHours`. */
export function getHours(range: { start: number; end: number }, everyHours: number): HourTick[] {
    const hours: HourTick[] = [];
    let at = Temporal.Instant.fromEpochMilliseconds(Math.ceil(range.start / HOUR_MS) * HOUR_MS);
    while (at.epochMilliseconds < range.end) {
        const hour = at.toZonedDateTimeISO(ADMIN_TIMEZONE).hour;
        if (hour % everyHours === 0) {
            hours.push({ at: at.epochMilliseconds, hour });
        }
        at = at.add({ hours: 1 });
    }
    return hours;
}

/** Smallest hour interval (dividing a day evenly) that keeps hour labels `minGapPx` apart. */
export function getHourLabelInterval(pxPerHour: number, minGapPx: number = 44): number {
    return [1, 2, 3, 6, 12, 24].find((hours) => hours * pxPerHour >= minGapPx) ?? 24;
}

/** Start of the given date in Helsinki time, as epoch milliseconds. */
export function startOfDate(date: string): number {
    return Temporal.PlainDate.from(date).toZonedDateTime(ADMIN_TIMEZONE).epochMilliseconds;
}
