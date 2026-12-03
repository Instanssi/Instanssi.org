import type { Competition, ProgramEvent } from "@instanssi/api";
import { describe, expect, it } from "vitest";

import { compoItem, t } from "@/test/helpers/schedule";

import {
    HOUR_MS,
    MINUTE_MS,
    competitionToItem,
    formatDelta,
    programEventToItem,
    sortTime,
} from "./items";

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

describe("formatDelta", () => {
    it("formats signed durations", () => {
        expect(formatDelta(75 * MINUTE_MS)).toBe("+1 h 15 min");
        expect(formatDelta(-30 * MINUTE_MS)).toBe("−30 min");
        expect(formatDelta(26 * HOUR_MS)).toBe("+1 d 2 h");
        expect(formatDelta(0)).toBe("+0 min");
    });
});
