import { type Ref, computed, onBeforeUnmount, ref } from "vue";
import { useI18n } from "vue-i18n";

import { type DragTarget, applyDrag } from "@/utils/schedule/drag";
import { HOUR_MS, type ScheduleItem, formatDelta, itemKey } from "@/utils/schedule/items";

import { LABEL_WIDTH, type SpanSource } from "./geometry";

/** How far the pointer must move before a press becomes a drag, in pixels. */
const DRAG_THRESHOLD_PX = 4;
/** Distance from the edge of the timeline where dragging scrolls it, and how fast. */
const AUTO_SCROLL_EDGE_PX = 40;
const AUTO_SCROLL_SPEED_PX = 12;

export type Drag = {
    item: ScheduleItem;
    span: SpanSource;
    target: DragTarget;
    original: (number | null)[];
    startX: number;
    startScroll: number;
    clientX: number;
    clientY: number;
    /** Whether the pointer has moved far enough to count as a drag rather than a click. */
    moved: boolean;
    /** Times of the item where the drag would leave them now. */
    times: (number | null)[];
};

export type ScheduleDragOptions = {
    /** The scrolling element of the timeline. */
    scroller: Ref<HTMLElement | null>;
    pxPerHour: Ref<number>;
    snapMinutes: () => number;
    /** Translated name of each field, for the label shown next to the pointer. */
    fieldLabel: (item: ScheduleItem, index: number) => string;
    /** Called when a drag ends with changed times. */
    onChange: (item: ScheduleItem, times: (number | null)[]) => void;
};

/**
 * Dragging the times of schedule items with the pointer: follows the pointer (scrolling the
 * timeline when it is held near an edge), snaps the times, and reports the new times when
 * the pointer is released. Escape cancels a drag.
 */
export function useScheduleDrag(options: ScheduleDragOptions) {
    const { scroller, pxPerHour } = options;
    const { d } = useI18n();
    const drag = ref<Drag | null>(null);
    let suppressClick = false;
    let autoScrollFrame: number | null = null;

    /**
     * Start dragging `target` of the item in `span` (or all of its times when Shift is held).
     * `span` is the bar or time that the time span highlight follows during the drag.
     */
    function start(event: PointerEvent, target: DragTarget, span: SpanSource): void {
        if (event.button !== 0) return;
        const { item } = span;
        event.preventDefault();
        event.stopPropagation();
        drag.value = {
            item,
            span,
            target: event.shiftKey ? { type: "all" } : target,
            original: [...item.times],
            startX: event.clientX,
            startScroll: scroller.value?.scrollLeft ?? 0,
            clientX: event.clientX,
            clientY: event.clientY,
            moved: false,
            times: [...item.times],
        };
        window.addEventListener("pointermove", onPointerMove);
        window.addEventListener("pointerup", onPointerUp);
        window.addEventListener("pointercancel", cancel);
        window.addEventListener("keydown", onKeyDown);
    }

    function updatePreview(): void {
        const current = drag.value;
        if (!current) return;
        const scrolled = (scroller.value?.scrollLeft ?? 0) - current.startScroll;
        const dx = current.clientX - current.startX + scrolled;
        if (!current.moved && Math.abs(dx) < DRAG_THRESHOLD_PX) return;
        current.moved = true;
        const deltaMs = (dx / pxPerHour.value) * HOUR_MS;
        current.times = applyDrag(current.original, current.target, deltaMs, options.snapMinutes());
    }

    function onPointerMove(event: PointerEvent): void {
        const current = drag.value;
        if (!current) return;
        current.clientX = event.clientX;
        current.clientY = event.clientY;
        updatePreview();
        if (current.moved && autoScrollFrame === null) {
            autoScrollFrame = requestAnimationFrame(autoScroll);
        }
    }

    /** Scroll the timeline while the pointer is held near its left or right edge. */
    function autoScroll(): void {
        autoScrollFrame = null;
        const current = drag.value;
        const element = scroller.value;
        if (!current || !element) return;
        const rect = element.getBoundingClientRect();
        let step = 0;
        if (current.clientX < rect.left + LABEL_WIDTH + AUTO_SCROLL_EDGE_PX) {
            step = -AUTO_SCROLL_SPEED_PX;
        } else if (current.clientX > rect.right - AUTO_SCROLL_EDGE_PX) {
            step = AUTO_SCROLL_SPEED_PX;
        }
        if (step === 0) return;
        const before = element.scrollLeft;
        element.scrollLeft = before + step;
        if (element.scrollLeft !== before) {
            updatePreview();
            autoScrollFrame = requestAnimationFrame(autoScroll);
        }
    }

    function stopListening(): void {
        window.removeEventListener("pointermove", onPointerMove);
        window.removeEventListener("pointerup", onPointerUp);
        window.removeEventListener("pointercancel", cancel);
        window.removeEventListener("keydown", onKeyDown);
        if (autoScrollFrame !== null) {
            cancelAnimationFrame(autoScrollFrame);
            autoScrollFrame = null;
        }
    }

    /** The click that follows a drag must not open the item. */
    function suppressNextClick(): void {
        suppressClick = true;
        setTimeout(() => (suppressClick = false), 0);
    }

    function onPointerUp(): void {
        const current = drag.value;
        stopListening();
        drag.value = null;
        if (!current || !current.moved) return;
        suppressNextClick();
        const changed = current.times.some((value, index) => value !== current.original[index]);
        if (changed) {
            options.onChange(current.item, current.times);
        }
    }

    function cancel(): void {
        const wasMoved = drag.value?.moved ?? false;
        stopListening();
        drag.value = null;
        if (wasMoved) {
            suppressNextClick();
        }
    }

    function onKeyDown(event: KeyboardEvent): void {
        if (event.key === "Escape") {
            cancel();
        }
    }

    /** Whether a click is the end of a drag, and so should be ignored. */
    function isDragClick(): boolean {
        return suppressClick;
    }

    function isDragging(): boolean {
        return drag.value !== null;
    }

    /** Whether `item` is being dragged (pressed, even if not moved yet). */
    function isDragged(item: ScheduleItem): boolean {
        return drag.value !== null && itemKey(drag.value.item) === itemKey(item);
    }

    /** Times to draw for an item: the drag preview while it is being dragged. */
    function timesOf(item: ScheduleItem): (number | null)[] {
        const current = drag.value;
        if (current && current.moved && itemKey(current.item) === itemKey(item)) {
            return current.times;
        }
        return item.times;
    }

    /** Label shown next to the pointer: the dragged time, or how far a block has moved. */
    const label = computed((): string | null => {
        const current = drag.value;
        if (!current || !current.moved) return null;
        if (current.target.type !== "point") {
            const index =
                current.target.type === "range"
                    ? current.target.from
                    : current.original.findIndex((v) => v !== null);
            return formatDelta(
                (current.times[index] as number) - (current.original[index] as number)
            );
        }
        const value = current.times[current.target.index];
        return value === null || value === undefined
            ? null
            : `${options.fieldLabel(current.item, current.target.index)} ${d(value, "weekdayTime")}`;
    });

    onBeforeUnmount(stopListening);

    return { drag, label, start, cancel, isDragClick, isDragging, isDragged, timesOf };
}
