import { HOUR_MS, type ScheduleItem } from "@/utils/schedule/items";

/** Width of the label column on the left of the timeline, in pixels (see `schedule.css`). */
export const LABEL_WIDTH = 220;

/** Horizontal position of a time on the track, in pixels from the start of the range. */
export function timeToX(epochMs: number, rangeStart: number, pxPerHour: number): number {
    return ((epochMs - rangeStart) / HOUR_MS) * pxPerHour;
}

/** Position and width of a time span on the track, moved right by `offset` pixels. */
export function spanStyle(
    span: { from: number; to: number },
    rangeStart: number,
    pxPerHour: number,
    offset: number = 0
): Record<string, string> {
    const from = timeToX(span.from, rangeStart, pxPerHour);
    const to = timeToX(span.to, rangeStart, pxPerHour);
    return { left: `${offset + from}px`, width: `${Math.max(0, to - from)}px` };
}

/**
 * A bar of an item (from `fromIndex` to `toIndex` of its times), or a single time of it when
 * `fromIndex` is null: what the time span highlight follows.
 */
export type SpanSource = { item: ScheduleItem; fromIndex: number | null; toIndex: number };
