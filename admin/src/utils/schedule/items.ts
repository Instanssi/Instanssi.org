import type { Compo, Competition, ProgramEvent } from "@instanssi/api";
import { Temporal } from "temporal-polyfill";

export const MINUTE_MS = 60_000;
export const HOUR_MS = 60 * MINUTE_MS;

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

export function parseTime(value: string | null | undefined): number | null {
    if (!value) return null;
    return Temporal.Instant.from(value).epochMilliseconds;
}

export function formatIso(epochMs: number): string {
    return Temporal.Instant.fromEpochMilliseconds(epochMs).toString();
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
