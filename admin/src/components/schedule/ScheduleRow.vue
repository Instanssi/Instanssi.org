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
        <div class="schedule-track" :style="trackStyle">
            <div
                v-for="(segment, index) in shapes.segments"
                :key="`s${index}`"
                class="schedule-segment"
                :class="[
                    `schedule-style-${segment.style}`,
                    { open: segment.from === null, editable },
                ]"
                :style="segmentStyle(segment)"
                role="button"
                tabindex="0"
                :aria-label="segmentLabel(segment)"
                :title="segmentLabel(segment)"
                :data-test="`segment-${segment.style}`"
                @pointerdown="
                    grab($event, segmentTarget(segment), segment.fromIndex, segment.toIndex)
                "
                @pointerenter="hover(segment.fromIndex, segment.toIndex)"
                @pointerleave="emit('hover', null)"
                @click="emit('open', item)"
                @keydown.enter="emit('open', item)"
            />
            <div
                v-for="marker in shapes.markers"
                :key="`m${marker.index}`"
                class="schedule-marker"
                :class="[`schedule-style-${marker.style}`, { editable }]"
                :style="{ left: `${x(marker.at)}px` }"
                role="button"
                tabindex="0"
                :aria-label="timeLabel(marker.index)"
                :title="timeLabel(marker.index)"
                :data-test="`marker-${marker.style}`"
                @pointerdown="
                    grab($event, { type: 'point', index: marker.index }, null, marker.index)
                "
                @pointerenter="hover(null, marker.index)"
                @pointerleave="emit('hover', null)"
                @click="emit('open', item)"
                @keydown.enter="emit('open', item)"
            />
            <template v-if="editable">
                <div
                    v-for="handle in handles"
                    :key="`h${handle.index}`"
                    class="schedule-handle"
                    :style="{ left: `${x(handle.at)}px` }"
                    :title="timeLabel(handle.index)"
                    :data-test="`handle-${item.fields[handle.index]}`"
                    @pointerdown="
                        grab($event, { type: 'point', index: handle.index }, null, handle.index)
                    "
                    @pointerenter="hover(null, handle.index)"
                    @pointerleave="emit('hover', null)"
                    @click="emit('open', item)"
                />
            </template>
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

import {
    type DragTarget,
    type ScheduleItem,
    type Segment,
    formatTimeLabel,
    getShapes,
    itemKey,
} from "@/utils/schedule";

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
    trackStyle: Record<string, string>;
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

const { locale } = useI18n();

const shapes = computed(() => getShapes({ ...props.item, times: props.times }));

/** Drag handles at the movable ends of bars, except where a marker already sits. */
const handles = computed(() => {
    const result = new Map<number, number>();
    for (const segment of shapes.value.segments) {
        if (segment.fromIndex !== null && segment.from !== null) {
            result.set(segment.fromIndex, segment.from);
        }
        result.set(segment.toIndex, segment.to);
    }
    for (const marker of shapes.value.markers) {
        result.delete(marker.index);
    }
    return [...result.entries()].map(([index, at]) => ({ index, at }));
});

function x(epochMs: number): number {
    return timeToX(epochMs, props.rangeStart, props.pxPerHour);
}

function segmentStyle(segment: Segment): Record<string, string> {
    const right = x(segment.to);
    const left = segment.from === null ? Math.max(0, right - OPEN_SEGMENT_PX) : x(segment.from);
    return { left: `${left}px`, width: `${Math.max(2, right - left)}px` };
}

/** Dragging a bar moves just that block; a bar open at the start has only its end to move. */
function segmentTarget(segment: Segment): DragTarget {
    return segment.fromIndex === null
        ? { type: "point", index: segment.toIndex }
        : { type: "range", from: segment.fromIndex, to: segment.toIndex };
}

function grab(
    event: PointerEvent,
    target: DragTarget,
    fromIndex: number | null,
    toIndex: number
): void {
    if (props.editable) {
        emit("grab", event, target, { item: props.item, fromIndex, toIndex });
    }
}

function hover(fromIndex: number | null, toIndex: number): void {
    emit("hover", { item: props.item, fromIndex, toIndex });
}

/** Name and time of one of the item's times, e.g. "Demo: Compo start Fri 20:00". */
function timeText(index: number): string {
    const value = props.times[index];
    const time = value === null || value === undefined ? "–" : formatTimeLabel(value, locale.value);
    return `${props.fieldLabel(props.item, index)} ${time}`;
}

function timeLabel(index: number): string {
    return `${props.item.title}: ${timeText(index)}`;
}

function segmentLabel(segment: Segment): string {
    if (segment.fromIndex === null) {
        return timeLabel(segment.toIndex);
    }
    return `${props.item.title}: ${timeText(segment.fromIndex)} – ${timeText(segment.toIndex)}`;
}
</script>
