import { describe, expect, it } from "vitest";

import { compoItem, t } from "@/test/helpers/schedule";

import {
    buildScheduleUpdate,
    changedFields,
    listChanges,
    rebaseTimes,
    scheduleTimes,
} from "./changes";
import { HOUR_MS, type ScheduleItem, itemKey } from "./items";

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
