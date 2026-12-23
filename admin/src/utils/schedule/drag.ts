import { MINUTE_MS } from "./items";

/**
 * What a drag changes: one time of the item, a block of consecutive times (`from` to `to`,
 * inclusive) by the same amount, or all of its times by the same amount.
 */
export type DragTarget =
    | { type: "point"; index: number }
    | { type: "range"; from: number; to: number }
    | { type: "all" };

function snapTo(value: number, stepMs: number): number {
    return Math.round(value / stepMs) * stepMs;
}

/**
 * Return the times of an item after dragging it by `deltaMs`.
 *
 * A moved point snaps to the snap grid and stays between its neighbours (equal times are
 * allowed). Moving a block or all times keeps their spacing, so the delta itself is snapped
 * instead; a block stops where it meets the times before and after it.
 * A time already out of order with its neighbours is not pulled into order, only kept from
 * moving further out of it. Null times (an unset optional end) are never changed.
 */
export function applyDrag(
    times: readonly (number | null)[],
    target: DragTarget,
    deltaMs: number,
    snapMinutes: number
): (number | null)[] {
    const stepMs = Math.max(1, snapMinutes) * MINUTE_MS;
    if (target.type === "all") {
        const delta = snapTo(deltaMs, stepMs);
        return times.map((value) => (value === null ? null : value + delta));
    }
    if (target.type === "range") {
        const first = times[target.from];
        const last = times[target.to];
        if (first === null || first === undefined || last === null || last === undefined) {
            return [...times];
        }
        const lower = Math.max(
            -Infinity,
            ...times.slice(0, target.from).filter((v): v is number => v !== null)
        );
        const upper = Math.min(
            Infinity,
            ...times.slice(target.to + 1).filter((v): v is number => v !== null)
        );
        const delta = Math.min(
            Math.max(upper - last, 0),
            Math.max(Math.min(lower - first, 0), snapTo(deltaMs, stepMs))
        );
        return times.map((value, index) =>
            value === null || index < target.from || index > target.to ? value : value + delta
        );
    }
    const original = times[target.index];
    if (original === null || original === undefined) {
        return [...times];
    }
    const lower = Math.min(
        original,
        Math.max(-Infinity, ...times.slice(0, target.index).filter((v): v is number => v !== null))
    );
    const upper = Math.max(
        original,
        Math.min(Infinity, ...times.slice(target.index + 1).filter((v): v is number => v !== null))
    );
    const moved = Math.min(upper, Math.max(lower, snapTo(original + deltaMs, stepMs)));
    const result = [...times];
    result[target.index] = moved;
    return result;
}
