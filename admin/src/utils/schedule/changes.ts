import type { PatchedScheduleUpdateRequest, Schedule } from "@instanssi/api";

import {
    COMPETITION_FIELDS,
    COMPO_FIELDS,
    PROGRAM_FIELDS,
    type ScheduleItem,
    type ScheduleKind,
    formatIso,
    itemKey,
    parseTime,
} from "./items";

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
