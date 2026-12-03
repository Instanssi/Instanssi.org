import type { Compo } from "@instanssi/api";

import { type ScheduleItem, compoToItem, parseTime } from "@/utils/schedule/items";

/** Epoch milliseconds of an ISO time. */
export const t = (iso: string): number => parseTime(iso)!;

/** A compo with all four times set, as a schedule item. */
export function compoItem(): ScheduleItem {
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
