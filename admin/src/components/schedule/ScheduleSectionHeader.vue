<template>
    <div class="schedule-row schedule-section">
        <button
            type="button"
            class="schedule-label schedule-section-label"
            :aria-expanded="!collapsed"
            @click="emit('toggle')"
        >
            <FontAwesomeIcon
                :icon="collapsed ? faChevronRight : faChevronDown"
                class="mr-2"
                fixed-width
            />
            {{ title }}
            <span class="text-medium-emphasis ml-1">({{ count }})</span>
        </button>
        <div class="schedule-track" :style="trackStyle" />
    </div>
</template>

<script setup lang="ts">
/** Heading row of a section of the schedule timeline; a click collapses or expands it. */
import { faChevronDown, faChevronRight } from "@fortawesome/free-solid-svg-icons";
import { FontAwesomeIcon } from "@fortawesome/vue-fontawesome";

import "./schedule.css";

defineProps<{
    title: string;
    /** Number of items in the section. */
    count: number;
    collapsed: boolean;
    trackStyle: Record<string, string>;
}>();

const emit = defineEmits<{ toggle: [] }>();
</script>
