import type { Compo, Competition, ProgramEvent } from "@instanssi/api";
import { describe, expect, it } from "vitest";

import {
    HOUR_MS,
    MINUTE_MS,
    type ScheduleItem,
    applyDrag,
    buildScheduleUpdate,
    changedFields,
    competitionToItem,
    compoToItem,
    formatDelta,
    getDays,
    getHourLabelInterval,
    getHours,
    getRange,
    getShapes,
    itemKey,
    listChanges,
    parseTime,
    programEventToItem,
    rebaseTimes,
    scheduleTimes,
    sortTime,
    startOfDate,
} from "./schedule";

/** Whether every non-null time is in order (ties allowed). */
function isInOrder(times: readonly (number | null)[]): boolean {
    const values = times.filter((v): v is number => v !== null);
    return values.every((value, index) => index === 0 || values[index - 1]! <= value);
}

const t = (iso: string) => parseTime(iso)!;

function compoItem(): ScheduleItem {
    return compoToItem({
        id: 3,
        name: "Demo",
        active: true,
        adding_end: "2026-02-26T21:59:00Z",
        editing_end: "2026-02-27T10:00:00Z",
        compo_start: "2026-02-27T18:00:00Z",
        voting_end: "2026-03-01T10:00:00Z",
    } as Compo);
}

describe("converting API objects", () => {
    it("lists compo times in their required order", () => {
        // Arrange / Act
        const item = compoItem();

        // Assert
        expect(item).toMatchObject({ kind: "compo", id: 3, title: "Demo", active: true });
        expect(item.fields).toEqual(["adding_end", "editing_end", "compo_start", "voting_end"]);
        expect(item.times).toEqual([
            t("2026-02-26T21:59:00Z"),
            t("2026-02-27T10:00:00Z"),
            t("2026-02-27T18:00:00Z"),
            t("2026-03-01T10:00:00Z"),
        ]);
    });

    it("keeps an unset competition end as null", () => {
        const item = competitionToItem({
            id: 1,
            name: "Speedrun",
            active: false,
            participation_end: "2026-02-26T12:00:00Z",
            start: "2026-02-27T14:00:00Z",
            end: null,
        } as Competition);

        expect(item.active).toBe(false);
        expect(item.times).toEqual([t("2026-02-26T12:00:00Z"), t("2026-02-27T14:00:00Z"), null]);
    });

    it("uses the title of a program event", () => {
        const item = programEventToItem({
            id: 2,
            title: "Opening",
            start: "2026-02-27T15:00:00+02:00",
            end: "2026-02-27T15:30:00+02:00",
        } as ProgramEvent);

        expect(item.title).toBe("Opening");
        expect(item.active).toBe(true);
        expect(item.times).toEqual([t("2026-02-27T13:00:00Z"), t("2026-02-27T13:30:00Z")]);
    });

    it("sorts compos by compo start and others by start", () => {
        const compo = compoItem();
        const program = programEventToItem({
            id: 2,
            title: "Opening",
            start: "2026-02-27T13:00:00Z",
            end: null,
        } as ProgramEvent);

        expect(sortTime(compo)).toBe(t("2026-02-27T18:00:00Z"));
        expect(sortTime(program)).toBe(t("2026-02-27T13:00:00Z"));
    });
});

describe("getShapes", () => {
    it("draws compo phases and a marker at compo start", () => {
        const item = compoItem();

        const { segments, markers } = getShapes(item);

        expect(segments.map((s) => [s.style, s.fromIndex, s.toIndex])).toEqual([
            ["adding", null, 0],
            ["editing", 0, 1],
            ["voting", 2, 3],
        ]);
        expect(markers).toEqual([{ style: "compo", at: item.times[2], index: 2 }]);
    });

    it("draws a competition without an end as a marker", () => {
        const item: ScheduleItem = {
            ...compoItem(),
            kind: "competition",
            fields: ["participation_end", "start", "end"],
            times: [1000, 2000, null],
        };

        const { segments, markers } = getShapes(item);

        expect(segments.map((s) => s.style)).toEqual(["participation"]);
        expect(markers).toEqual([{ style: "competition", at: 2000, index: 1 }]);
    });

    it("draws a competition with an end as a bar", () => {
        const item: ScheduleItem = {
            ...compoItem(),
            kind: "competition",
            fields: ["participation_end", "start", "end"],
            times: [1000, 2000, 3000],
        };

        const { segments, markers } = getShapes(item);

        expect(segments.map((s) => [s.style, s.from, s.to])).toEqual([
            ["participation", null, 1000],
            ["competition", 2000, 3000],
        ]);
        expect(markers).toEqual([]);
    });

    it("draws program events as a bar, or a marker without an end", () => {
        const base: ScheduleItem = { ...compoItem(), kind: "program", fields: ["start", "end"] };

        expect(getShapes({ ...base, times: [1000, 2000] }).segments).toHaveLength(1);
        expect(getShapes({ ...base, times: [1000, null] }).markers).toEqual([
            { style: "program", at: 1000, index: 0 },
        ]);
    });
});

describe("applyDrag", () => {
    const times = [0, 2 * HOUR_MS, 4 * HOUR_MS, 6 * HOUR_MS];

    it("moves all times by a snapped delta and keeps their spacing", () => {
        const result = applyDrag(times, { type: "all" }, 67 * MINUTE_MS, 15);

        expect(result).toEqual(times.map((v) => v + 60 * MINUTE_MS));
    });

    it("moves a block by a snapped delta, leaving other times alone", () => {
        const result = applyDrag(times, { type: "range", from: 1, to: 2 }, 22 * MINUTE_MS, 15);

        expect(result).toEqual([
            0,
            2 * HOUR_MS + 15 * MINUTE_MS,
            4 * HOUR_MS + 15 * MINUTE_MS,
            6 * HOUR_MS,
        ]);
    });

    it("stops a block at the next time", () => {
        const result = applyDrag(times, { type: "range", from: 1, to: 2 }, 5 * HOUR_MS, 15);

        expect(result).toEqual([0, 4 * HOUR_MS, 6 * HOUR_MS, 6 * HOUR_MS]);
    });

    it("stops a block at the previous time", () => {
        const result = applyDrag(times, { type: "range", from: 2, to: 3 }, -5 * HOUR_MS, 15);

        expect(result).toEqual([0, 2 * HOUR_MS, 2 * HOUR_MS, 4 * HOUR_MS]);
    });

    it("moves the last block freely to the right", () => {
        const result = applyDrag(times, { type: "range", from: 2, to: 3 }, 24 * HOUR_MS, 15);

        expect(result).toEqual([0, 2 * HOUR_MS, 28 * HOUR_MS, 30 * HOUR_MS]);
    });

    it("keeps times that are off the snap grid off it when moving all", () => {
        const offGrid = [59 * MINUTE_MS, null];

        const result = applyDrag(offGrid, { type: "all" }, 30 * MINUTE_MS, 15);

        expect(result).toEqual([89 * MINUTE_MS, null]);
    });

    it("snaps a moved point to the grid", () => {
        const result = applyDrag(times, { type: "point", index: 1 }, 8 * MINUTE_MS, 15);

        expect(result).toEqual([0, 2 * HOUR_MS + 15 * MINUTE_MS, 4 * HOUR_MS, 6 * HOUR_MS]);
    });

    it("does not move a point past the next time", () => {
        const result = applyDrag(times, { type: "point", index: 1 }, 5 * HOUR_MS, 15);

        expect(result[1]).toBe(4 * HOUR_MS);
        expect(isInOrder(result)).toBe(true);
    });

    it("does not move a point before the previous time", () => {
        const result = applyDrag(times, { type: "point", index: 2 }, -5 * HOUR_MS, 15);

        expect(result[2]).toBe(2 * HOUR_MS);
        expect(isInOrder(result)).toBe(true);
    });

    it("ignores an unset end when limiting a point", () => {
        const result = applyDrag([0, null], { type: "point", index: 0 }, 3 * HOUR_MS, 15);

        expect(result).toEqual([3 * HOUR_MS, null]);
    });

    it("does not change an unset time", () => {
        const result = applyDrag([0, null], { type: "point", index: 1 }, HOUR_MS, 15);

        expect(result).toEqual([0, null]);
    });

    it("moves an out-of-order point by the drag, not to its neighbour", () => {
        // The third time is an hour before the second one
        const unordered = [0, 3 * HOUR_MS, 2 * HOUR_MS, 6 * HOUR_MS];

        const result = applyDrag(unordered, { type: "point", index: 2 }, 15 * MINUTE_MS, 15);

        expect(result).toEqual([0, 3 * HOUR_MS, 2 * HOUR_MS + 15 * MINUTE_MS, 6 * HOUR_MS]);
    });

    it("does not move an out-of-order point further out of order", () => {
        const unordered = [0, 3 * HOUR_MS, 2 * HOUR_MS, 6 * HOUR_MS];

        const result = applyDrag(unordered, { type: "point", index: 2 }, -HOUR_MS, 15);

        expect(result[2]).toBe(2 * HOUR_MS);
    });

    it("moves an out-of-order block by the drag, not to its neighbour", () => {
        const unordered = [0, 3 * HOUR_MS, 2 * HOUR_MS, 4 * HOUR_MS];

        const result = applyDrag(unordered, { type: "range", from: 2, to: 3 }, 15 * MINUTE_MS, 15);

        expect(result).toEqual([
            0,
            3 * HOUR_MS,
            2 * HOUR_MS + 15 * MINUTE_MS,
            4 * HOUR_MS + 15 * MINUTE_MS,
        ]);
    });

    it("does not move an out-of-order block further out of order", () => {
        const unordered = [0, 3 * HOUR_MS, 2 * HOUR_MS, 4 * HOUR_MS];

        const result = applyDrag(unordered, { type: "range", from: 2, to: 3 }, -HOUR_MS, 15);

        expect(result).toEqual(unordered);
    });
});

describe("changedFields", () => {
    it("returns only changed fields as ISO strings", () => {
        const item = compoItem();
        const after = [...item.times];
        after[2] = t("2026-02-27T19:00:00Z");

        const body = changedFields(item, item.times, after);

        expect(body).toEqual({ compo_start: "2026-02-27T19:00:00Z" });
    });

    it("returns null for a cleared time", () => {
        const item: ScheduleItem = { ...compoItem(), kind: "program", fields: ["start", "end"] };

        expect(changedFields(item, [0, 1000], [0, null])).toEqual({ end: null });
    });
});

describe("time axis", () => {
    it("covers whole Helsinki days around the items", () => {
        const item = compoItem();

        const range = getRange([item], null);

        // adding_end is Feb 26 23:59 Helsinki and voting_end Mar 1 12:00 Helsinki
        expect(range.start).toBe(t("2026-02-25T00:00:00+02:00"));
        expect(range.end).toBe(t("2026-03-03T00:00:00+02:00"));
    });

    it("starts the day before the first time, however late it is", () => {
        const item: ScheduleItem = {
            ...compoItem(),
            kind: "program",
            fields: ["start", "end"],
            times: [t("2026-02-27T23:00:00+02:00"), null],
        };

        expect(getRange([item], null).start).toBe(t("2026-02-26T00:00:00+02:00"));
    });

    it("falls back to the event date without items", () => {
        const range = getRange([], "2026-02-26");

        expect(range).toEqual({
            start: t("2026-02-26T00:00:00+02:00"),
            end: t("2026-02-27T00:00:00+02:00"),
        });
        expect(startOfDate("2026-02-26")).toBe(range.start);
    });

    it("lists days, with a 23 hour day when DST starts", () => {
        const range = {
            start: t("2026-03-28T00:00:00+02:00"),
            end: t("2026-03-30T00:00:00+03:00"),
        };

        const days = getDays(range);

        expect(days.map((d) => d.date.toString())).toEqual(["2026-03-28", "2026-03-29"]);
        expect((days[1]!.end - days[1]!.start) / HOUR_MS).toBe(23);
    });

    it("lists hours in Helsinki time at the given interval", () => {
        const range = {
            start: t("2026-02-27T00:00:00+02:00"),
            end: t("2026-02-28T00:00:00+02:00"),
        };

        const hours = getHours(range, 6);

        expect(hours.map((h) => h.hour)).toEqual([0, 6, 12, 18]);
        expect(hours[0]!.at).toBe(range.start);
    });

    it("spaces hour labels further apart when zoomed out", () => {
        expect(getHourLabelInterval(64)).toBe(1);
        expect(getHourLabelInterval(16)).toBe(3);
        expect(getHourLabelInterval(2)).toBe(24);
    });
});

describe("formatDelta", () => {
    it("formats signed durations", () => {
        expect(formatDelta(75 * MINUTE_MS)).toBe("+1 h 15 min");
        expect(formatDelta(-30 * MINUTE_MS)).toBe("−30 min");
        expect(formatDelta(26 * HOUR_MS)).toBe("+1 d 2 h");
        expect(formatDelta(0)).toBe("+0 min");
    });
});

describe("listChanges", () => {
    it("lists changed times of changed items only", () => {
        const item = compoItem();
        const saved = [...item.times];
        const moved: ScheduleItem = { ...item, times: [...item.times] };
        moved.times[2] = moved.times[2]! + HOUR_MS;
        const other: ScheduleItem = { ...compoItem(), id: 4 };

        const changes = listChanges([moved, other], new Map([[itemKey(item), saved]]));

        expect(changes).toHaveLength(1);
        expect(changes[0]!.before).toEqual(saved);
        expect(changes[0]!.fields).toEqual([
            { field: "compo_start", index: 2, before: saved[2], after: saved[2]! + HOUR_MS },
        ]);
    });

    it("leaves out items that were moved back to their saved times", () => {
        const item = compoItem();

        const changes = listChanges([item], new Map([[itemKey(item), [...item.times]]]));

        expect(changes).toEqual([]);
    });
});

describe("buildScheduleUpdate", () => {
    it("groups changed times by kind, with ids", () => {
        const compo = compoItem();
        const movedCompo: ScheduleItem = { ...compo, times: [...compo.times] };
        movedCompo.times[3] = movedCompo.times[3]! + HOUR_MS;
        const program: ScheduleItem = {
            ...compoItem(),
            kind: "program",
            id: 9,
            fields: ["start", "end"],
            times: [t("2026-02-27T13:00:00Z"), null],
        };
        const changes = listChanges(
            [movedCompo, program],
            new Map([
                [itemKey(compo), [...compo.times]],
                [itemKey(program), [t("2026-02-27T13:00:00Z"), t("2026-02-27T14:00:00Z")]],
            ])
        );

        const body = buildScheduleUpdate(changes);

        expect(body).toEqual({
            compos: [
                {
                    id: 3,
                    voting_end: "2026-03-01T11:00:00Z",
                    expected: { voting_end: "2026-03-01T10:00:00Z" },
                },
            ],
            program_events: [{ id: 9, end: null, expected: { end: "2026-02-27T14:00:00Z" } }],
        });
    });

    it("sends null as the expected value of an unset end", () => {
        const program: ScheduleItem = {
            ...compoItem(),
            kind: "program",
            id: 9,
            fields: ["start", "end"],
            times: [t("2026-02-27T13:00:00Z"), t("2026-02-27T14:00:00Z")],
        };
        const changes = listChanges(
            [program],
            new Map([[itemKey(program), [t("2026-02-27T13:00:00Z"), null]]])
        );

        const body = buildScheduleUpdate(changes);

        expect(body).toEqual({
            program_events: [{ id: 9, end: "2026-02-27T14:00:00Z", expected: { end: null } }],
        });
    });
});

describe("scheduleTimes", () => {
    it("reads the times of each kind, keyed like the items", () => {
        const times = scheduleTimes({
            compos: [
                {
                    id: 3,
                    adding_end: "2026-02-26T21:59:00Z",
                    editing_end: "2026-02-27T10:00:00Z",
                    compo_start: "2026-02-27T18:00:00Z",
                    voting_end: "2026-03-01T10:00:00Z",
                },
            ],
            program_events: [{ id: 9, start: "2026-02-27T13:00:00Z", end: null }],
        });

        expect(times).toEqual(
            new Map([
                ["compo-3", compoItem().times],
                ["program-9", [t("2026-02-27T13:00:00Z"), null]],
            ])
        );
    });
});

describe("rebaseTimes", () => {
    it("keeps the times the user changed and takes the rest from the server", () => {
        const saved = [1, 2, 3, null];
        const current = [1, 20, 3, 40];
        const server = [10, 25, 30, null];

        expect(rebaseTimes(current, saved, server)).toEqual([10, 20, 30, 40]);
    });

    it("keeps a time the user cleared", () => {
        expect(rebaseTimes([1, null], [1, 2], [5, 6])).toEqual([5, null]);
    });
});
