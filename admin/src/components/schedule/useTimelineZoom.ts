import { type Ref, nextTick, watch } from "vue";

import { MAX_PX_PER_HOUR, MIN_PX_PER_HOUR, ZOOM_LEVELS } from "@/utils/schedule/axis";
import { HOUR_MS } from "@/utils/schedule/items";

import { LABEL_WIDTH, timeToX } from "./geometry";

/** Room left of a time scrolled into view, in pixels. */
const SCROLL_MARGIN_PX = 16;

export type TimelineZoomOptions = {
    /** The scrolling element of the timeline. */
    scroller: Ref<HTMLElement | null>;
    pxPerHour: Ref<number>;
    range: () => { start: number; end: number };
};

/**
 * Scrolling and zooming of the schedule timeline. Also keeps the same times in view when the
 * start of the range moves, and tells scrolling done by the user from its own.
 */
export function useTimelineZoom(options: TimelineZoomOptions) {
    const { scroller, pxPerHour } = options;
    /** Where the latest scroll made here left the view, as the browser reports it. */
    let ownScrollLeft: number | null = null;

    function setScrollLeft(value: number): void {
        if (!scroller.value) return;
        scroller.value.scrollLeft = value;
        // Read back, as the browser rounds and clamps the value
        ownScrollLeft = scroller.value.scrollLeft;
    }

    /**
     * Whether a scroll event comes from the user (scroll bar, wheel, touch or keys) rather
     * than from scrolling done here. Browsers send scroll events after the scrolling code has
     * run, so the position is compared with where this code last left it.
     */
    function isUserScroll(): boolean {
        const current = scroller.value?.scrollLeft ?? 0;
        if (ownScrollLeft !== null && Math.abs(current - ownScrollLeft) < 1) return false;
        ownScrollLeft = null;
        return true;
    }

    function x(epochMs: number): number {
        return timeToX(epochMs, options.range().start, pxPerHour.value);
    }

    function visibleWidth(): number {
        return Math.max(0, (scroller.value?.clientWidth ?? 0) - LABEL_WIDTH);
    }

    /** Time at the left edge (or centre) of the visible part of the track. */
    function visibleTime(where: "start" | "centre"): number {
        const offset =
            (scroller.value?.scrollLeft ?? 0) + (where === "centre" ? visibleWidth() / 2 : 0);
        return options.range().start + (offset / pxPerHour.value) * HOUR_MS;
    }

    /** Scroll so that the given time is a little right of the left edge of the track. */
    function scrollToTime(epochMs: number): void {
        setScrollLeft(Math.max(0, x(epochMs) - SCROLL_MARGIN_PX));
    }

    /**
     * Change the zoom level. Keeps the time at the centre of the view in place, or puts
     * `startTime` at the left edge when given.
     */
    async function zoomTo(next: number, startTime?: number): Promise<void> {
        const clamped = Math.min(MAX_PX_PER_HOUR, Math.max(MIN_PX_PER_HOUR, next));
        const centre = visibleTime("centre");
        pxPerHour.value = clamped;
        await nextTick();
        if (startTime !== undefined) {
            scrollToTime(startTime);
        } else {
            setScrollLeft(Math.max(0, x(centre) - visibleWidth() / 2));
        }
    }

    /** Step to the next zoom level in or out. */
    function zoomStep(direction: 1 | -1): Promise<void> {
        const current = pxPerHour.value;
        const next =
            direction > 0
                ? ZOOM_LEVELS.find((level) => level > current)
                : [...ZOOM_LEVELS].reverse().find((level) => level < current);
        return zoomTo(next ?? current);
    }

    /** Zoom so that `hours` hours fill the view, starting at `startTime` (or the whole range). */
    function fit(hours?: number, startTime?: number): Promise<void> {
        const range = options.range();
        const width = visibleWidth();
        if (width <= 0) return Promise.resolve();
        const fitted = (width - SCROLL_MARGIN_PX) / (hours ?? (range.end - range.start) / HOUR_MS);
        return zoomTo(fitted, startTime ?? (hours === undefined ? range.start : undefined));
    }

    // Positions are measured from the start of the range, so when it moves (an item was moved
    // to an earlier or later day), scroll by the same amount to keep the same times in view.
    watch(
        () => options.range().start,
        (start, previous) => {
            if (scroller.value) {
                setScrollLeft(
                    scroller.value.scrollLeft + ((previous - start) / HOUR_MS) * pxPerHour.value
                );
            }
        },
        { flush: "post" }
    );

    return { scrollToTime, zoomStep, fit, isUserScroll };
}
