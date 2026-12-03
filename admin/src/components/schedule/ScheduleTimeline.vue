<template>
    <div
        ref="scroller"
        class="schedule-scroller elevation-1"
        :class="{ dragging: drag !== null && drag.moved }"
        @scroll="onScroll"
    >
        <div class="schedule-content" :style="{ width: `${LABEL_WIDTH + trackWidth}px` }">
            <ScheduleAxis
                :range="range"
                :px-per-hour="pxPerHour"
                :track-width="trackWidth"
                :span="span"
            />

            <template v-for="section in sections" :key="section.kind">
                <ScheduleSectionHeader
                    :title="section.title"
                    :count="section.items.length"
                    :collapsed="collapsed.has(section.kind)"
                    :track-style="trackStyle"
                    :data-test="`section-${section.kind}`"
                    @toggle="toggleSection(section.kind)"
                />
                <template v-if="!collapsed.has(section.kind)">
                    <div v-if="section.items.length === 0" class="schedule-row schedule-item">
                        <div class="schedule-label text-medium-emphasis font-italic">
                            {{ emptyText }}
                        </div>
                        <div class="schedule-track" :style="trackStyle" />
                    </div>
                    <ScheduleRow
                        v-for="item in section.items"
                        :key="itemKey(item)"
                        :item="item"
                        :times="timesOf(item)"
                        :editable="section.editable"
                        :changed="changedKeys.has(itemKey(item))"
                        :dragging="isDragged(item)"
                        :range-start="range.start"
                        :px-per-hour="pxPerHour"
                        :track-style="trackStyle"
                        :changed-text="changedText"
                        :field-label="fieldLabel"
                        @grab="start"
                        @hover="hovered = $event"
                        @open="onOpen"
                    />
                </template>
            </template>

            <!-- Time span of the hovered or dragged bar, behind the bars of every row -->
            <div
                v-if="span"
                class="schedule-span"
                :class="{ point: span.from === span.to }"
                :style="spanStyle(span, range.start, pxPerHour, LABEL_WIDTH)"
                data-test="span"
            />

            <!-- Day boundaries and current time, drawn over all rows -->
            <div
                v-for="day in days.slice(1)"
                :key="`line-${day.start}`"
                class="schedule-day-line"
                :style="{ left: `${LABEL_WIDTH + x(day.start)}px` }"
            />
            <div
                v-if="now >= range.start && now <= range.end"
                class="schedule-now-line"
                :style="{ left: `${LABEL_WIDTH + x(now)}px` }"
                data-test="now-line"
            />
        </div>

        <div
            v-if="drag && dragLabel"
            class="schedule-drag-label"
            :style="{ left: `${drag.clientX + 14}px`, top: `${drag.clientY - 34}px` }"
        >
            {{ dragLabel }}
        </div>
    </div>
</template>

<script setup lang="ts">
/**
 * Timeline of compos, competitions and program events, in collapsible sections. Items of
 * editable sections can be dragged to change their times; the new times are reported with
 * `change` and drawn once the parent passes them back in `sections`.
 */
import { computed, ref, toRef } from "vue";
import { useI18n } from "vue-i18n";

import {
    HOUR_MS,
    type ScheduleItem,
    type ScheduleKind,
    getDays,
    getHourLabelInterval,
    itemKey,
} from "@/utils/schedule";

import { LABEL_WIDTH, type SpanSource, spanStyle, timeToX } from "./geometry";
import ScheduleAxis from "./ScheduleAxis.vue";
import ScheduleRow from "./ScheduleRow.vue";
import ScheduleSectionHeader from "./ScheduleSectionHeader.vue";
import { useScheduleDrag } from "./useScheduleDrag";
import { useTimelineZoom } from "./useTimelineZoom";
import "./schedule.css";

export type ScheduleSection = {
    kind: ScheduleKind;
    title: string;
    items: ScheduleItem[];
    editable: boolean;
};

const pxPerHour = defineModel<number>("pxPerHour", { required: true });

const props = defineProps<{
    sections: ScheduleSection[];
    range: { start: number; end: number };
    snapMinutes: number;
    now: number;
    emptyText: string;
    /** Keys (`itemKey`) of items with unsaved changes. */
    changedKeys: ReadonlySet<string>;
    changedText: string;
    /** Translated name of each field, for labels. */
    fieldLabel: (item: ScheduleItem, index: number) => string;
}>();

const emit = defineEmits<{
    change: [item: ScheduleItem, times: (number | null)[]];
    open: [item: ScheduleItem];
    /** The user scrolled the timeline (not scrolling done by `scrollToTime`, `fit` etc.). */
    userScroll: [];
}>();

const { locale } = useI18n();

const scroller = ref<HTMLElement | null>(null);
const collapsed = ref(new Set<ScheduleKind>());
const hovered = ref<SpanSource | null>(null);

const {
    drag,
    label: dragLabel,
    start,
    isDragClick,
    isDragging,
    isDragged,
    timesOf,
} = useScheduleDrag({
    scroller,
    pxPerHour,
    snapMinutes: () => props.snapMinutes,
    locale: toRef(() => locale.value),
    fieldLabel: (item, index) => props.fieldLabel(item, index),
    onChange: (item, times) => emit("change", item, times),
});

const { scrollToTime, zoomStep, fit, isUserScroll } = useTimelineZoom({
    scroller,
    pxPerHour,
    range: () => props.range,
});

const trackWidth = computed(
    () => ((props.range.end - props.range.start) / HOUR_MS) * pxPerHour.value
);
const trackStyle = computed(() => ({
    width: `${trackWidth.value}px`,
    backgroundSize: `${pxPerHour.value * getHourLabelInterval(pxPerHour.value)}px 100%`,
}));
const days = computed(() => getDays(props.range));

function x(epochMs: number): number {
    return timeToX(epochMs, props.range.start, pxPerHour.value);
}

function onScroll(): void {
    if (isUserScroll()) {
        emit("userScroll");
    }
}

function toggleSection(kind: ScheduleKind): void {
    const next = new Set(collapsed.value);
    if (next.has(kind)) {
        next.delete(kind);
    } else {
        next.add(kind);
    }
    collapsed.value = next;
}

function onOpen(item: ScheduleItem): void {
    if (!isDragClick()) {
        emit("open", item);
    }
}

/** Items of all sections by `itemKey`. */
const itemsByKey = computed(
    () =>
        new Map(
            props.sections.flatMap((section) => section.items.map((item) => [itemKey(item), item]))
        )
);

/**
 * Time span to highlight across all rows: the bar being dragged (following the drag), or
 * else the bar under the pointer. The item is looked up again, since the item objects are
 * replaced when their times change (by a drop or an undo) while the pointer stays put.
 */
const span = computed((): { from: number; to: number } | null => {
    const source = drag.value?.span ?? hovered.value;
    if (!source) return null;
    const item = itemsByKey.value.get(itemKey(source.item));
    if (!item) return null;
    const times = timesOf(item);
    const to = times[source.toIndex];
    const from = source.fromIndex === null ? to : times[source.fromIndex];
    if (from === null || from === undefined || to === null || to === undefined) return null;
    return { from, to };
});

defineExpose({ scrollToTime, zoomStep, fit, isDragging });
</script>
