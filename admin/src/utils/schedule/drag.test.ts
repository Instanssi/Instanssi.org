import { describe, expect, it } from "vitest";

import { applyDrag } from "./drag";
import { HOUR_MS, MINUTE_MS } from "./items";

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

        expect(result).toEqual([0, 4 * HOUR_MS, 4 * HOUR_MS, 6 * HOUR_MS]);
    });

    it("does not move a point before the previous time", () => {
        const result = applyDrag(times, { type: "point", index: 2 }, -5 * HOUR_MS, 15);

        expect(result).toEqual([0, 2 * HOUR_MS, 2 * HOUR_MS, 6 * HOUR_MS]);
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
