<template>
    <div class="schedule-header">
        <div class="schedule-row schedule-days">
            <div class="schedule-label schedule-corner" />
            <div class="schedule-track" :style="{ width: `${trackWidth}px` }">
                <div
                    v-for="day in days"
                    :key="day.start"
                    class="schedule-day"
                    :style="{ left: `${x(day.start)}px`, width: `${x(day.end) - x(day.start)}px` }"
                >
                    <span class="schedule-day-text">{{
                        formatDay(day.date, x(day.end) - x(day.start))
                    }}</span>
                </div>
            </div>
        </div>
        <div class="schedule-row schedule-hours">
            <div class="schedule-label schedule-corner" />
            <div class="schedule-track" :style="{ width: `${trackWidth}px` }">
                <span
                    v-for="hour in hours"
                    :key="hour.at"
                    class="schedule-hour"
                    :style="{ left: `${x(hour.at)}px` }"
                >
                    {{ String(hour.hour).padStart(2, "0") }}
                </span>
                <div
                    v-if="span"
                    class="schedule-span-header"
                    :class="{ point: span.from === span.to }"
                    :style="spanStyle(span, range.start, pxPerHour)"
                    data-test="span-header"
                >
                    <span class="schedule-span-time">{{ spanText(span) }}</span>
                </div>
            </div>
        </div>
    </div>
</template>

<script setup lang="ts">
/**
 * Time axis of the schedule timeline: a row of days and a row of hours, with the times of the
 * hovered or dragged bar marked on it.
 */
import type { Temporal } from "temporal-polyfill";
import { computed } from "vue";
import { useI18n } from "vue-i18n";

import { formatTimeLabel, getDays, getHourLabelInterval, getHours } from "@/utils/schedule";

import { spanStyle, timeToX } from "./geometry";
import "./schedule.css";

const props = defineProps<{
    range: { start: number; end: number };
    pxPerHour: number;
    trackWidth: number;
    /** Time span to mark, or null for none. */
    span: { from: number; to: number } | null;
}>();

const { locale } = useI18n();

const days = computed(() => getDays(props.range));
const hours = computed(() => getHours(props.range, getHourLabelInterval(props.pxPerHour)));

function x(epochMs: number): number {
    return timeToX(epochMs, props.range.start, props.pxPerHour);
}

/** Day heading; shorter when the day is narrow, and nothing but the date when very narrow. */
function formatDay(date: Temporal.PlainDate, widthPx: number): string {
    if (widthPx < 60) {
        return date.toLocaleString(locale.value, { day: "numeric" });
    }
    return date.toLocaleString(locale.value, {
        weekday: widthPx < 180 ? "short" : "long",
        day: "numeric",
        month: "numeric",
    });
}

function spanText(value: { from: number; to: number }): string {
    const from = formatTimeLabel(value.from, locale.value);
    return value.from === value.to ? from : `${from} – ${formatTimeLabel(value.to, locale.value)}`;
}
</script>
