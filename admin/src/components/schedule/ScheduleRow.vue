<template>
    <div
        class="schedule-row schedule-item"
        :class="{ inactive: !item.active, changed, 'drag-row': dragging }"
        :data-test="`row-${itemKey(item)}`"
    >
        <button
            type="button"
            class="schedule-label schedule-item-label"
            :title="item.title"
            @click="emit('open', item)"
        >
            <span
                v-if="changed"
                class="schedule-changed-dot"
                :title="changedText"
                :aria-label="changedText"
                data-test="changed"
            />{{ item.title }}
        </button>
        <div class="schedule-track">
            <div
                v-for="part in parts"
                :key="part.key"
                :class="part.class"
                :style="{ left: `${part.left}px`, width: part.width }"
                :title="part.label"
                :data-test="part.test"
                v-bind="
                    part.handle ? {} : { role: 'button', tabindex: 0, 'aria-label': part.label }
                "
                @pointerdown="grab($event, part)"
                @pointerenter="emit('hover', spanOf(part))"
                @pointerleave="emit('hover', null)"
                @click="emit('open', item)"
                @keydown.enter="emit('open', item)"
            />
        </div>
    </div>
</template>

<script setup lang="ts">
/**
 * One item of the schedule timeline: its title, and its times drawn as bars and diamonds.
 * When editable, the row tells where a drag starts; the timeline does the dragging and
 * passes the moved times back in `times`.
 */
import { computed } from "vue";
import { useI18n } from "vue-i18n";

import { type DragTarget } from "@/utils/schedule/drag";
import { type ScheduleItem, itemKey } from "@/utils/schedule/items";
import { getShapes } from "@/utils/schedule/shapes";

import { type SpanSource, timeToX } from "./geometry";
import "./schedule.css";

/** How wide to draw a bar that has no start (it fades out to the left). */
const OPEN_SEGMENT_PX = 120;

const props = defineProps<{
    item: ScheduleItem;
    /** Times to draw: the item's own, or the moved ones while it is being dragged. */
    times: (number | null)[];
    editable: boolean;
    /** Whether the item has unsaved changes. */
    changed: boolean;
    /** Whether the item is being dragged. */
    dragging: boolean;
    rangeStart: number;
    pxPerHour: number;
    changedText: string;
    /** Translated name of each field, for labels. */
    fieldLabel: (item: ScheduleItem, index: number) => string;
}>();

const emit = defineEmits<{
    /** A drag may start here: pointer down on a part of the row that moves `target`. */
    grab: [event: PointerEvent, target: DragTarget, span: SpanSource];
    /** The pointer is over a bar or time of the row (or left it, with null). */
    hover: [span: SpanSource | null];
    open: [item: ScheduleItem];
}>();

const { d } = useI18n();

const shapes = computed(() => getShapes({ ...props.item, times: props.times }));

/**
 * A drawn part of the row: a bar, a diamond, or a drag handle at the movable end of a bar.
 * Each tells what dragging it moves (`target`) and which times the span highlight follows.
 */
type Part = {
    key: string;
    class: unknown[];
    left: number;
    width?: string;
    label: string;
    test: string;
    target: DragTarget;
    fromIndex: number | null;
    toIndex: number;
    handle?: boolean;
};

const parts = computed((): Part[] => {
    const { segments, markers } = shapes.value;
    const result: Part[] = segments.map((segment, index) => {
        const right = x(segment.to);
        const left = segment.from === null ? Math.max(0, right - OPEN_SEGMENT_PX) : x(segment.from);
        return {
            key: `s${index}`,
            class: [
                "schedule-segment",
                `schedule-style-${segment.style}`,
                { open: segment.from === null, editable: props.editable },
            ],
            left,
            width: `${Math.max(2, right - left)}px`,
            label:
                segment.fromIndex === null
                    ? timeLabel(segment.toIndex)
                    : `${props.item.title}: ${timeText(segment.fromIndex)} – ${timeText(segment.toIndex)}`,
            test: `segment-${segment.style}`,
            // A bar open at the start has only its end to move
            target:
                segment.fromIndex === null
                    ? { type: "point", index: segment.toIndex }
                    : { type: "range", from: segment.fromIndex, to: segment.toIndex },
            fromIndex: segment.fromIndex,
            toIndex: segment.toIndex,
        };
    });
    const point = (index: number, at: number) => ({
        left: x(at),
        label: timeLabel(index),
        target: { type: "point", index } as DragTarget,
        fromIndex: null,
        toIndex: index,
    });
    for (const marker of markers) {
        result.push({
            ...point(marker.index, marker.at),
            key: `m${marker.index}`,
            class: [
                "schedule-marker",
                `schedule-style-${marker.style}`,
                { editable: props.editable },
            ],
            test: `marker-${marker.style}`,
        });
    }
    if (props.editable) {
        // Handles at the movable ends of bars, except where a marker already sits
        const ends = new Map<number, number>();
        for (const segment of segments) {
            if (segment.fromIndex !== null && segment.from !== null) {
                ends.set(segment.fromIndex, segment.from);
            }
            ends.set(segment.toIndex, segment.to);
        }
        for (const marker of markers) {
            ends.delete(marker.index);
        }
        for (const [index, at] of ends) {
            result.push({
                ...point(index, at),
                key: `h${index}`,
                class: ["schedule-handle"],
                test: `handle-${props.item.fields[index]}`,
                handle: true,
            });
        }
    }
    return result;
});

function x(epochMs: number): number {
    return timeToX(epochMs, props.rangeStart, props.pxPerHour);
}

function spanOf(part: Part): SpanSource {
    return { item: props.item, fromIndex: part.fromIndex, toIndex: part.toIndex };
}

function grab(event: PointerEvent, part: Part): void {
    if (props.editable) {
        emit("grab", event, part.target, spanOf(part));
    }
}

/** Name and time of one of the item's times, e.g. "Compo start Fri 20:00". */
function timeText(index: number): string {
    const value = props.times[index];
    const time = value === null || value === undefined ? "–" : d(value, "weekdayTime");
    return `${props.fieldLabel(props.item, index)} ${time}`;
}

function timeLabel(index: number): string {
    return `${props.item.title}: ${timeText(index)}`;
}
</script>
