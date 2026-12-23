import { describe, expect, it } from "vitest";

import { compoItem, t } from "@/test/helpers/schedule";

import { getDays, getHours, getRange, startOfDate } from "./axis";
import { HOUR_MS, type ScheduleItem } from "./items";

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
});
