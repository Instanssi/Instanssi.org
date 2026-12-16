import type {
    Compo,
    Competition,
    PatchedScheduleUpdateRequest,
    ProgramEvent,
    Schedule,
} from "@instanssi/api";
import { Temporal } from "temporal-polyfill";

import { ADMIN_TIMEZONE } from "@/utils/datetime";

export const MINUTE_MS = 60_000;
export const HOUR_MS = 60 * MINUTE_MS;

/** Zoom levels of the timeline, in pixels per hour. */
export const ZOOM_LEVELS = [2, 3, 4, 6, 8, 12, 16, 24, 32, 48, 64, 96, 128, 192];
export const MIN_PX_PER_HOUR = 1;
export const MAX_PX_PER_HOUR = ZOOM_LEVELS[ZOOM_LEVELS.length - 1]!;

export type ScheduleKind = "compo" | "competition" | "program";

/**
 * One row of the schedule: a compo, competition or program event.
 *
 * `fields` lists the API datetime fields of the item in the order they must stay in, and
 * `times` holds their values as epoch milliseconds (null when an optional end is not set).
 */
export type ScheduleItem = {
    kind: ScheduleKind;
    id: number;
    title: string;
    active: boolean;
    fields: readonly string[];
    times: (number | null)[];
};

export const COMPO_FIELDS = ["adding_end", "editing_end", "compo_start", "voting_end"] as const;
export const COMPETITION_FIELDS = ["participation_end", "start", "end"] as const;
export const PROGRAM_FIELDS = ["start", "end"] as const;

export function compoToItem(compo: Compo): ScheduleItem {
    return {
        kind: "compo",
        id: compo.id,
        title: compo.name,
        active: compo.active ?? true,
        fields: COMPO_FIELDS,
        times: COMPO_FIELDS.map((field) => parseTime(compo[field])),
    };
}

export function competitionToItem(competition: Competition): ScheduleItem {
    return {
        kind: "competition",
        id: competition.id,
        title: competition.name,
        active: competition.active ?? true,
        fields: COMPETITION_FIELDS,
        times: COMPETITION_FIELDS.map((field) => parseTime(competition[field])),
    };
}

export function programEventToItem(programEvent: ProgramEvent): ScheduleItem {
    return {
        kind: "program",
        id: programEvent.id,
        title: programEvent.title,
        active: programEvent.active ?? true,
        fields: PROGRAM_FIELDS,
        times: PROGRAM_FIELDS.map((field) => parseTime(programEvent[field])),
    };
}

/** Sort key of a row: the time it is mainly about (compo show or start). */
export function sortTime(item: ScheduleItem): number {
    const index = item.kind === "compo" ? 2 : item.kind === "competition" ? 1 : 0;
    return item.times[index] ?? 0;
}

/**
 * What a drag changes: one time of the item, a block of consecutive times (`from` to `to`,
 * inclusive) by the same amount, or all of its times by the same amount.
 */
export type DragTarget =
    | { type: "point"; index: number }
    | { type: "range"; from: number; to: number }
    | { type: "all" };

export type SegmentStyle =
    "adding" | "editing" | "voting" | "participation" | "competition" | "program";

/** A bar drawn between two times; `from` is null for bars that are open at the start. */
export type Segment = {
    style: SegmentStyle;
    from: number | null;
    to: number;
    /** Index in `times` of the bar's start (when draggable) and end. */
    fromIndex: number | null;
    toIndex: number;
};

/** A single point in time drawn as a diamond. */
export type Marker = {
    style: "compo" | "competition" | "program";
    at: number;
    index: number;
};

export function parseTime(value: string | null | undefined): number | null {
    if (!value) return null;
    return Temporal.Instant.from(value).epochMilliseconds;
}

export function formatIso(epochMs: number): string {
    return Temporal.Instant.fromEpochMilliseconds(epochMs).toString();
}

/** Bars and markers that make up one row of the schedule. */
export function getShapes(item: ScheduleItem): { segments: Segment[]; markers: Marker[] } {
    const t = item.times;
    switch (item.kind) {
        case "compo": {
            const [addingEnd, editingEnd, compoStart, votingEnd] = t as number[];
            return {
                segments: [
                    { style: "adding", from: null, to: addingEnd, fromIndex: null, toIndex: 0 },
                    { style: "editing", from: addingEnd, to: editingEnd, fromIndex: 0, toIndex: 1 },
                    { style: "voting", from: compoStart, to: votingEnd, fromIndex: 2, toIndex: 3 },
                ],
                markers: [{ style: "compo", at: compoStart, index: 2 }],
            };
        }
        case "competition": {
            const [participationEnd, start, end] = t;
            const segments: Segment[] = [
                {
                    style: "participation",
                    from: null,
                    to: participationEnd!,
                    fromIndex: null,
                    toIndex: 0,
                },
            ];
            const markers: Marker[] = [];
            if (end === null) {
                markers.push({ style: "competition", at: start!, index: 1 });
            } else {
                segments.push({
                    style: "competition",
                    from: start!,
                    to: end!,
                    fromIndex: 1,
                    toIndex: 2,
                });
            }
            return { segments, markers };
        }
        case "program": {
            const [start, end] = t;
            if (end === null) {
                return { segments: [], markers: [{ style: "program", at: start!, index: 0 }] };
            }
            return {
                segments: [{ style: "program", from: start!, to: end!, fromIndex: 0, toIndex: 1 }],
                markers: [],
            };
        }
    }
}

function snapTo(value: number, stepMs: number): number {
    return Math.round(value / stepMs) * stepMs;
}

/**
 * Return the times of an item after dragging it by `deltaMs`.
 *
 * A moved point snaps to the snap grid and stays between its neighbours (equal times are
 * allowed). Moving a block or all times keeps their spacing, so the delta itself is snapped
 * instead; a block stops where it meets the times before and after it.
 * A time already out of order with its neighbours is not pulled into order, only kept from
 * moving further out of it. Null times (an unset optional end) are never changed.
 */
export function applyDrag(
    times: readonly (number | null)[],
    target: DragTarget,
    deltaMs: number,
    snapMinutes: number
): (number | null)[] {
    const stepMs = Math.max(1, snapMinutes) * MINUTE_MS;
    if (target.type === "all") {
        const delta = snapTo(deltaMs, stepMs);
        return times.map((value) => (value === null ? null : value + delta));
    }
    if (target.type === "range") {
        const first = times[target.from];
        const last = times[target.to];
        if (first === null || first === undefined || last === null || last === undefined) {
            return [...times];
        }
        const lower = Math.max(
            -Infinity,
            ...times.slice(0, target.from).filter((v): v is number => v !== null)
        );
        const upper = Math.min(
            Infinity,
            ...times.slice(target.to + 1).filter((v): v is number => v !== null)
        );
        const delta = Math.min(
            Math.max(upper - last, 0),
            Math.max(Math.min(lower - first, 0), snapTo(deltaMs, stepMs))
        );
        return times.map((value, index) =>
            value === null || index < target.from || index > target.to ? value : value + delta
        );
    }
    const original = times[target.index];
    if (original === null || original === undefined) {
        return [...times];
    }
    const lower = Math.min(
        original,
        Math.max(-Infinity, ...times.slice(0, target.index).filter((v): v is number => v !== null))
    );
    const upper = Math.max(
        original,
        Math.min(Infinity, ...times.slice(target.index + 1).filter((v): v is number => v !== null))
    );
    const moved = Math.min(upper, Math.max(lower, snapTo(original + deltaMs, stepMs)));
    const result = [...times];
    result[target.index] = moved;
    return result;
}

/** Return the API fields that changed between two sets of times, as ISO strings. */
export function changedFields(
    item: ScheduleItem,
    before: readonly (number | null)[],
    after: readonly (number | null)[]
): Record<string, string | null> {
    const body: Record<string, string | null> = {};
    item.fields.forEach((field, index) => {
        if (before[index] !== after[index]) {
            const value = after[index];
            body[field] = value === null ? null : formatIso(value!);
        }
    });
    return body;
}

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

/** Wall-clock time of an epoch value in Helsinki, e.g. "Fri 18:00", for labels. */
export function formatTimeLabel(epochMs: number, locale: string): string {
    return new Intl.DateTimeFormat(locale, {
        timeZone: ADMIN_TIMEZONE,
        weekday: "short",
        hour: "2-digit",
        minute: "2-digit",
        hour12: false,
    }).format(new Date(epochMs));
}

/** A signed duration, e.g. "+1 h 15 min" or "−30 min", for drag previews. */
export function formatDelta(deltaMs: number): string {
    const sign = deltaMs < 0 ? "−" : "+";
    const totalMinutes = Math.round(Math.abs(deltaMs) / MINUTE_MS);
    const days = Math.floor(totalMinutes / (24 * 60));
    const hours = Math.floor((totalMinutes % (24 * 60)) / 60);
    const minutes = totalMinutes % 60;
    const parts: string[] = [];
    if (days) parts.push(`${days} d`);
    if (hours) parts.push(`${hours} h`);
    if (minutes || parts.length === 0) parts.push(`${minutes} min`);
    return `${sign}${parts.join(" ")}`;
}

export function itemKey(item: Pick<ScheduleItem, "kind" | "id">): string {
    return `${item.kind}-${item.id}`;
}

/** One unsaved change of an item, listing each changed time. */
export type ScheduleChange = {
    item: ScheduleItem;
    before: (number | null)[];
    fields: { field: string; index: number; before: number | null; after: number | null }[];
};

/**
 * Unsaved changes: items whose current times differ from the saved times in `saved`
 * (keyed by `itemKey`). Items moved back to where they were are not listed.
 */
export function listChanges(
    items: readonly ScheduleItem[],
    saved: ReadonlyMap<string, readonly (number | null)[]>
): ScheduleChange[] {
    const changes: ScheduleChange[] = [];
    for (const item of items) {
        const before = saved.get(itemKey(item));
        if (!before) continue;
        const fields = item.fields
            .map((field, index) => ({
                field,
                index,
                before: before[index] ?? null,
                after: item.times[index] ?? null,
            }))
            .filter((entry) => entry.before !== entry.after);
        if (fields.length > 0) {
            changes.push({ item, before: [...before], fields });
        }
    }
    return changes;
}

/** Date and time in Helsinki, e.g. "Fri 27.2. 18:00" in Finnish, for lists of changes. */
export function formatDateTimeLabel(epochMs: number, locale: string): string {
    return new Intl.DateTimeFormat(locale, {
        timeZone: ADMIN_TIMEZONE,
        weekday: "short",
        day: "numeric",
        month: "numeric",
        hour: "2-digit",
        minute: "2-digit",
        hour12: false,
    }).format(new Date(epochMs));
}

const REQUEST_KEYS = {
    compo: "compos",
    competition: "competitions",
    program: "program_events",
} as const satisfies Record<ScheduleKind, keyof PatchedScheduleUpdateRequest>;

/**
 * Request body for saving changes with the schedule endpoint: each changed item with its id,
 * only the times that changed and, as `expected`, their saved values, which lets the backend
 * refuse the save if someone else has changed them since. Kinds without changes are left out.
 */
export function buildScheduleUpdate(
    changes: readonly ScheduleChange[]
): PatchedScheduleUpdateRequest {
    const body: Record<string, Record<string, unknown>[]> = {};
    for (const change of changes) {
        const key = REQUEST_KEYS[change.item.kind];
        const expected: Record<string, string | null> = {};
        for (const { field, before } of change.fields) {
            expected[field] = before === null ? null : formatIso(before);
        }
        const entry = {
            id: change.item.id,
            ...changedFields(change.item, change.before, change.item.times),
            expected,
        };
        (body[key] ??= []).push(entry);
    }
    return body as PatchedScheduleUpdateRequest;
}

/** Times of the items in a schedule response (such as a save conflict), keyed by `itemKey`. */
export function scheduleTimes(schedule: Partial<Schedule>): Map<string, (number | null)[]> {
    const times = new Map<string, (number | null)[]>();
    const add = (kind: ScheduleKind, fields: readonly string[], entries: object[] = []) => {
        for (const entry of entries as Record<string, unknown>[]) {
            times.set(
                itemKey({ kind, id: entry.id as number }),
                fields.map((field) => parseTime(entry[field] as string | null | undefined))
            );
        }
    };
    add("compo", COMPO_FIELDS, schedule.compos);
    add("competition", COMPETITION_FIELDS, schedule.competitions);
    add("program", PROGRAM_FIELDS, schedule.program_events);
    return times;
}

/**
 * Put unsaved changes on top of newer saved times: each time the user changed (differs from
 * `saved`) is kept, and every other time takes its value from `server`.
 */
export function rebaseTimes(
    current: readonly (number | null)[],
    saved: readonly (number | null)[],
    server: readonly (number | null)[]
): (number | null)[] {
    return server.map((value, index) =>
        current[index] !== saved[index] ? (current[index] ?? null) : value
    );
}
