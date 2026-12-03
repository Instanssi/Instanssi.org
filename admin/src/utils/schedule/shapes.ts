import type { ScheduleItem } from "./items";

export type SegmentStyle =
    "adding" | "editing" | "voting" | "participation" | "competition" | "program";

/** A bar drawn between two times; `from` is null for bars that are open at the start. */
export type Segment = {
    style: SegmentStyle;
    from: number | null;
    to: number;
    /** Index in `times` of the bar's start (when draggable) and end. */
    fromIndex: number | null;
    toIndex: number;
};

/** A single point in time drawn as a diamond. */
export type Marker = {
    style: "compo" | "competition" | "program";
    at: number;
    index: number;
};

/** Bars and markers that make up one row of the schedule. */
export function getShapes(item: ScheduleItem): { segments: Segment[]; markers: Marker[] } {
    const t = item.times;
    switch (item.kind) {
        case "compo": {
            const [addingEnd, editingEnd, compoStart, votingEnd] = t as number[];
            return {
                segments: [
                    { style: "adding", from: null, to: addingEnd, fromIndex: null, toIndex: 0 },
                    { style: "editing", from: addingEnd, to: editingEnd, fromIndex: 0, toIndex: 1 },
                    { style: "voting", from: compoStart, to: votingEnd, fromIndex: 2, toIndex: 3 },
                ],
                markers: [{ style: "compo", at: compoStart, index: 2 }],
            };
        }
        case "competition": {
            const [participationEnd, start, end] = t;
            const segments: Segment[] = [
                {
                    style: "participation",
                    from: null,
                    to: participationEnd!,
                    fromIndex: null,
                    toIndex: 0,
                },
            ];
            const markers: Marker[] = [];
            if (end === null) {
                markers.push({ style: "competition", at: start!, index: 1 });
            } else {
                segments.push({
                    style: "competition",
                    from: start!,
                    to: end!,
                    fromIndex: 1,
                    toIndex: 2,
                });
            }
            return { segments, markers };
        }
        case "program": {
            const [start, end] = t;
            if (end === null) {
                return { segments: [], markers: [{ style: "program", at: start!, index: 0 }] };
            }
            return {
                segments: [{ style: "program", from: start!, to: end!, fromIndex: 0, toIndex: 1 }],
                markers: [],
            };
        }
    }
}
