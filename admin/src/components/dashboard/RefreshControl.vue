<template>
    <div class="d-flex justify-end align-center text-grey-darken-1 text-caption">
        <span v-if="lastRefreshTime" class="mr-2">
            {{ t("RefreshControl.lastRefresh") }}: {{ d(lastRefreshTime, "long") }}
        </span>
        <v-select
            v-model="interval"
            :items="intervalOptions"
            density="compact"
            variant="outlined"
            hide-details
            style="max-width: 140px"
            data-test="refresh-interval"
        />
    </div>
</template>

<script setup lang="ts">
import { onMounted, onUnmounted, ref, watch } from "vue";
import { useI18n } from "vue-i18n";

const props = withDefaults(defineProps<{ defaultInterval?: number }>(), {
    defaultInterval: 5 * 60 * 1000,
});

const emit = defineEmits<{
    refresh: [];
}>();

const { t, d } = useI18n();

const intervalOptions = [
    { title: "10s", value: 10 * 1000 },
    { title: "30s", value: 30 * 1000 },
    { title: "1m", value: 60 * 1000 },
    { title: "5m", value: 5 * 60 * 1000 },
    { title: "15m", value: 15 * 60 * 1000 },
    { title: t("RefreshControl.off"), value: 0 },
];

const interval = ref(props.defaultInterval);
const lastRefreshTime = ref<Date | null>(null);
let refreshTimer: ReturnType<typeof setInterval> | null = null;

/** Refresh, unless the page is hidden: it refreshes when it is shown again (see below). */
function triggerRefresh() {
    if (document.hidden) return;
    lastRefreshTime.value = new Date();
    emit("refresh");
}

function startTimer() {
    if (refreshTimer) {
        clearInterval(refreshTimer);
    }
    refreshTimer = interval.value > 0 ? setInterval(triggerRefresh, interval.value) : null;
}

function onVisibilityChange() {
    if (interval.value > 0) {
        triggerRefresh();
    }
}

watch(interval, startTimer);

onMounted(() => {
    triggerRefresh();
    startTimer();
    document.addEventListener("visibilitychange", onVisibilityChange);
});

onUnmounted(() => {
    document.removeEventListener("visibilitychange", onVisibilityChange);
    if (refreshTimer) {
        clearInterval(refreshTimer);
        refreshTimer = null;
    }
});
</script>
