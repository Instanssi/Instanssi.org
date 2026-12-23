import { describe, expect, it } from "vitest";

import { compoItem } from "@/test/helpers/schedule";

import { type ScheduleItem } from "./items";
import { getShapes } from "./shapes";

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
