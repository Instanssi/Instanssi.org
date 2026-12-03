<template>
    <LayoutBase :key="`schedule-${eventId}`" :breadcrumbs="breadcrumbs">
        <v-col>
            <v-row align="center">
                <template v-if="anyEditable">
                    <v-btn
                        color="primary"
                        :disabled="changes.length === 0"
                        :loading="saving"
                        data-test="save"
                        @click="saveChanges"
                    >
                        <template #prepend>
                            <FontAwesomeIcon :icon="faFloppyDisk" />
                        </template>
                        {{ t("ScheduleView.save") }}
                        <v-badge
                            v-if="changes.length > 0"
                            :content="changes.length"
                            color="warning"
                            inline
                            class="ml-1"
                        />
                    </v-btn>
                    <v-btn
                        variant="tonal"
                        class="ml-2"
                        :disabled="history.length === 0 || saving"
                        :title="t('ScheduleView.undoHint')"
                        data-test="undo"
                        @click="undo"
                    >
                        <template #prepend>
                            <FontAwesomeIcon :icon="faRotateLeft" />
                        </template>
                        {{ t("ScheduleView.undo") }}
                    </v-btn>
                </template>
                <v-btn-group
                    variant="tonal"
                    density="compact"
                    divided
                    :class="{ 'ml-4': anyEditable }"
                >
                    <v-btn
                        :title="t('ScheduleView.zoomOut')"
                        :aria-label="t('ScheduleView.zoomOut')"
                        :disabled="pxPerHour <= ZOOM_LEVELS[0]!"
                        data-test="zoom-out"
                        @click="timeline?.zoomStep(-1)"
                    >
                        <FontAwesomeIcon :icon="faMagnifyingGlassMinus" />
                    </v-btn>
                    <v-btn
                        :title="t('ScheduleView.zoomIn')"
                        :aria-label="t('ScheduleView.zoomIn')"
                        :disabled="pxPerHour >= MAX_PX_PER_HOUR"
                        data-test="zoom-in"
                        @click="timeline?.zoomStep(1)"
                    >
                        <FontAwesomeIcon :icon="faMagnifyingGlassPlus" />
                    </v-btn>
                    <v-btn
                        :title="t('ScheduleView.eventDays')"
                        data-test="zoom-event"
                        @click="showEventDays"
                    >
                        <FontAwesomeIcon :icon="faCalendarDays" class="mr-2" />
                        {{ t("ScheduleView.eventDays") }}
                    </v-btn>
                    <v-btn
                        :title="t('ScheduleView.fitAll')"
                        data-test="zoom-fit"
                        @click="timeline?.fit()"
                    >
                        <FontAwesomeIcon :icon="faExpand" class="mr-2" />
                        {{ t("ScheduleView.fitAll") }}
                    </v-btn>
                    <v-btn :title="t('ScheduleView.goToNow')" data-test="go-now" @click="goToNow">
                        <FontAwesomeIcon :icon="faClock" class="mr-2" />
                        {{ t("ScheduleView.goToNow") }}
                    </v-btn>
                </v-btn-group>
                <v-select
                    v-if="anyEditable"
                    v-model="snapMinutes"
                    :items="snapOptions"
                    :label="t('ScheduleView.snap')"
                    variant="outlined"
                    density="compact"
                    hide-details
                    style="max-width: 160px"
                    class="ml-4"
                />
                <v-switch
                    v-model="showInactive"
                    :label="t('ScheduleView.showInactive')"
                    color="primary"
                    density="compact"
                    hide-details
                    class="ml-4 flex-grow-0"
                />
                <v-spacer />
                <div class="d-flex flex-wrap ga-3 text-caption" data-test="legend">
                    <span v-for="entry in legend" :key="entry.style" class="d-flex align-center">
                        <span
                            :class="['legend-swatch', `schedule-style-${entry.style}`, entry.shape]"
                        />
                        {{ entry.label }}
                    </span>
                </div>
            </v-row>
            <v-row v-if="anyEditable" class="mt-4">
                <span class="text-caption text-medium-emphasis">{{ t("ScheduleView.help") }}</span>
            </v-row>
        </v-col>
        <v-col>
            <v-progress-linear v-if="loading" indeterminate color="primary" class="mb-2" />
            <ScheduleTimeline
                ref="timeline"
                v-model:px-per-hour="pxPerHour"
                :sections="sections"
                :range="range"
                :snap-minutes="snapMinutes"
                :now="now"
                :empty-text="t('ScheduleView.empty')"
                :field-label="fieldLabel"
                :changed-keys="changedKeys"
                :changed-text="t('ScheduleView.unsaved')"
                @change="onChange"
                @open="openItem"
            />
        </v-col>
        <ScheduleSaveDialog ref="saveDialog" :changes="changes" :field-label="fieldLabel" />
        <ScheduleItemDialog
            v-model="itemDialogOpen"
            :item="openedItem"
            :saved-times="openedItem ? savedTimes.get(itemKey(openedItem)) : undefined"
            :edit-to="openedItemEditRoute"
            :field-label="fieldLabel"
        />
    </LayoutBase>
</template>

<script setup lang="ts">
import {
    faCalendarDays,
    faClock,
    faExpand,
    faFloppyDisk,
    faMagnifyingGlassMinus,
    faMagnifyingGlassPlus,
    faRotateLeft,
} from "@fortawesome/free-solid-svg-icons";
import { FontAwesomeIcon } from "@fortawesome/vue-fontawesome";
import { parseInt } from "lodash-es";
import { computed, inject, nextTick, onBeforeUnmount, onMounted, ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import { type RouteLocationRaw, onBeforeRouteLeave, onBeforeRouteUpdate } from "vue-router";
import { useToast } from "vue-toastification";
import * as api from "@instanssi/api";
import { type Compo, type Competition, type ProgramEvent, TransportError } from "@instanssi/api";

import LayoutBase, { type BreadcrumbItem } from "@/components/layout/LayoutBase.vue";
import ScheduleItemDialog from "@/components/schedule/ScheduleItemDialog.vue";
import ScheduleSaveDialog from "@/components/schedule/ScheduleSaveDialog.vue";
import ScheduleTimeline, { type ScheduleSection } from "@/components/schedule/ScheduleTimeline.vue";
import "@/components/schedule/schedule.css";
import { PermissionTarget, useAuth } from "@/services/auth";
import { useEvents } from "@/services/events";
import { type ConfirmDialogType, confirmDialogKey } from "@/symbols";
import {
    type ScheduleItem,
    type ScheduleKind,
    buildScheduleUpdate,
    competitionToItem,
    compoToItem,
    formatIso,
    getRange,
    itemKey,
    listChanges,
    MAX_PX_PER_HOUR,
    programEventToItem,
    sortTime,
    startOfDate,
    ZOOM_LEVELS,
} from "@/utils/schedule";

const props = defineProps<{ eventId: string }>();
const { t } = useI18n();
const toast = useToast();
const confirmDialog: ConfirmDialogType = inject(confirmDialogKey)!;
const auth = useAuth();
const { getEventById } = useEvents();
const eventId = computed(() => parseInt(props.eventId, 10));

/** How many hours "event days" shows: the party itself, plus the voting that ends after it. */
const EVENT_DAYS_HOURS = 4 * 24;

const PERMISSIONS: Record<ScheduleKind, PermissionTarget> = {
    compo: PermissionTarget.COMPO,
    competition: PermissionTarget.COMPETITION,
    program: PermissionTarget.PROGRAMME_EVENT,
};
const EDIT_ROUTES: Record<ScheduleKind, string> = {
    compo: "compos-edit",
    competition: "competitions-edit",
    program: "program-edit",
};

const loading = ref(false);
const compos = ref<Compo[]>([]);
const competitions = ref<Competition[]>([]);
const programEvents = ref<ProgramEvent[]>([]);
const pxPerHour = ref(24);
const snapMinutes = ref(15);
const showInactive = ref(true);
const now = ref(Date.now());
const timeline = ref<InstanceType<typeof ScheduleTimeline> | null>(null);
const saveDialog = ref<InstanceType<typeof ScheduleSaveDialog> | null>(null);
const saving = ref(false);

type Times = (number | null)[];
/** Saved times of items changed since loading or saving, keyed by `itemKey`. */
const savedTimes = ref(new Map<string, Times>());
/** Unsaved changes in the order they were made, for undo. */
const history = ref<{ item: ScheduleItem; before: Times }[]>([]);

const breadcrumbs = computed<BreadcrumbItem[]>(() => [
    {
        title: getEventById(eventId.value)?.name ?? "...",
        to: { name: "dashboard", params: { eventId: props.eventId } },
    },
    { title: t("ScheduleView.title"), disabled: true },
]);

const snapOptions = computed(() =>
    [5, 15, 30, 60].map((minutes) => ({
        title: t("ScheduleView.snapMinutes", { minutes }),
        value: minutes,
    }))
);

const legend = computed(() => {
    const entries: { style: string; label: string; shape: string }[] = [];
    if (auth.canView(PermissionTarget.COMPO)) {
        entries.push(
            { style: "adding", label: t("ScheduleView.legend.adding"), shape: "bar" },
            { style: "editing", label: t("ScheduleView.legend.editing"), shape: "bar" },
            { style: "compo", label: t("ScheduleView.legend.compoStart"), shape: "diamond" },
            { style: "voting", label: t("ScheduleView.legend.voting"), shape: "bar" }
        );
    }
    if (auth.canView(PermissionTarget.COMPETITION)) {
        entries.push(
            { style: "participation", label: t("ScheduleView.legend.participation"), shape: "bar" },
            { style: "competition", label: t("ScheduleView.legend.competition"), shape: "bar" }
        );
    }
    if (auth.canView(PermissionTarget.PROGRAMME_EVENT)) {
        entries.push({ style: "program", label: t("ScheduleView.legend.program"), shape: "bar" });
    }
    return entries;
});

function byTime(items: ScheduleItem[]): ScheduleItem[] {
    return items
        .filter((item) => showInactive.value || item.active)
        .sort((a, b) => sortTime(a) - sortTime(b) || a.title.localeCompare(b.title));
}

const allItems = computed(() => ({
    compo: compos.value.map(compoToItem),
    competition: competitions.value.map(competitionToItem),
    program: programEvents.value.map(programEventToItem),
}));

const visibleKinds = computed(() =>
    (["compo", "competition", "program"] as ScheduleKind[]).filter((kind) =>
        auth.canView(PERMISSIONS[kind])
    )
);

const sections = computed<ScheduleSection[]>(() =>
    visibleKinds.value.map((kind) => ({
        kind,
        title: t(`ScheduleView.sections.${kind}`),
        items: byTime(allItems.value[kind]),
        // Nothing can be moved while saving, as saving clears the list of changes.
        editable: canChange(kind) && !saving.value,
    }))
);

function canChange(kind: ScheduleKind): boolean {
    return auth.canChange(PERMISSIONS[kind]);
}

const anyEditable = computed(() => visibleKinds.value.some(canChange));

const range = computed(() =>
    getRange(
        visibleKinds.value.flatMap((kind) => allItems.value[kind]),
        getEventById(eventId.value)?.date ?? null
    )
);

function fieldLabel(item: ScheduleItem, index: number): string {
    return t(`ScheduleView.fields.${item.kind}.${item.fields[index]}`);
}

// --- Loading ---

/** Counts calls of `load`, so that only the latest one (for the current event) is used. */
let loadCount = 0;

/**
 * Load the items of the event, dropping any unsaved changes. On failure the page is left
 * empty rather than showing the items of the previously loaded event.
 */
async function load(): Promise<void> {
    const current = ++loadCount;
    loading.value = true;
    const path = { event_pk: eventId.value };
    const query = { limit: 1000 };
    let loaded: [Compo[], Competition[], ProgramEvent[]] = [[], [], []];
    try {
        const [compoResponse, competitionResponse, programResponse] = await Promise.all([
            auth.canView(PermissionTarget.COMPO)
                ? api.adminEventKompomaattiComposList({ path, query })
                : null,
            auth.canView(PermissionTarget.COMPETITION)
                ? api.adminEventKompomaattiCompetitionsList({ path, query })
                : null,
            auth.canView(PermissionTarget.PROGRAMME_EVENT)
                ? api.adminEventProgramEventsList({ path, query })
                : null,
        ]);
        loaded = [
            compoResponse?.data?.results ?? [],
            competitionResponse?.data?.results ?? [],
            programResponse?.data?.results ?? [],
        ];
    } catch (e) {
        console.error(e);
        if (current === loadCount) {
            toast.error(t("ScheduleView.loadFailure"));
        }
    }
    if (current !== loadCount) return;
    [compos.value, competitions.value, programEvents.value] = loaded;
    clearChanges();
    loading.value = false;
    await nextTick();
    await showEventDays();
}

// --- Changes ---

const changes = computed(() =>
    listChanges(
        visibleKinds.value.flatMap((kind) => allItems.value[kind]),
        savedTimes.value
    )
);
const changedKeys = computed(() => new Set(changes.value.map((change) => itemKey(change.item))));

/** Write times into the loaded object, which redraws the item. */
function setTimes(item: ScheduleItem, times: Times): void {
    const list: { id: number }[] =
        item.kind === "compo"
            ? compos.value
            : item.kind === "competition"
              ? competitions.value
              : programEvents.value;
    const target = list.find((entry) => entry.id === item.id) as
        Record<string, unknown> | undefined;
    if (!target) return;
    item.fields.forEach((field, index) => {
        const value = times[index];
        target[field] = value === null || value === undefined ? null : formatIso(value);
    });
}

/** A drag changes the times on the page only; saving is a separate step. */
function onChange(item: ScheduleItem, times: Times): void {
    const key = itemKey(item);
    if (!savedTimes.value.has(key)) {
        savedTimes.value.set(key, [...item.times]);
    }
    history.value.push({ item, before: [...item.times] });
    setTimes(item, [...times]);
}

function undo(): void {
    if (saving.value) return;
    const last = history.value.pop();
    if (last) {
        setTimes(last.item, last.before);
    }
}

function clearChanges(): void {
    savedTimes.value = new Map();
    history.value = [];
}

/**
 * Show the list of changes, and save them if the user confirms. The backend saves all
 * changes together or none of them, so on failure every change stays unsaved (and can be
 * undone or saved again). Saving again is safe even when a timed-out save went through,
 * since the request sets the times rather than moving them.
 */
async function saveChanges(): Promise<void> {
    if (changes.value.length === 0 || !(await saveDialog.value?.modal())) return;
    const count = changes.value.length;
    saving.value = true;
    try {
        await api.adminEventSchedulePartialUpdate({
            path: { event_pk: eventId.value },
            body: buildScheduleUpdate(changes.value),
        });
        clearChanges();
        toast.success(t("ScheduleView.saveSuccess", { count }));
    } catch (e) {
        if (e instanceof TransportError && e.kind === "timeout") {
            toast.error(t("ScheduleView.saveTimeout"));
        } else {
            toast.error(t("ScheduleView.saveFailure"));
        }
        console.error(e);
    } finally {
        saving.value = false;
    }
}

/** Ask before leaving the page (or switching events) with unsaved changes. */
async function confirmDiscard(): Promise<boolean> {
    if (changes.value.length === 0) return true;
    return (await confirmDialog.value?.confirm(t("ScheduleView.confirmDiscard"))) ?? false;
}

onBeforeRouteLeave(confirmDiscard);
onBeforeRouteUpdate(confirmDiscard);

function onBeforeUnload(event: BeforeUnloadEvent): void {
    if (changes.value.length > 0) {
        event.preventDefault();
    }
}

/** Ctrl+Z (Cmd+Z) undoes, unless typing in a field or dragging. */
function onKeyDown(event: KeyboardEvent): void {
    const target = event.target;
    const typing =
        target instanceof Element &&
        target.closest("input, textarea, select, [contenteditable='true']") !== null;
    if (
        (event.ctrlKey || event.metaKey) &&
        event.key.toLowerCase() === "z" &&
        !event.shiftKey &&
        !typing &&
        !timeline.value?.isDragging()
    ) {
        event.preventDefault();
        undo();
    }
}

window.addEventListener("beforeunload", onBeforeUnload);
window.addEventListener("keydown", onKeyDown);
onBeforeUnmount(() => {
    window.removeEventListener("beforeunload", onBeforeUnload);
    window.removeEventListener("keydown", onKeyDown);
});

// --- Navigation ---

const openedItem = ref<ScheduleItem | null>(null);
const itemDialogOpen = ref(false);

/** The edit page of the opened item, when the user may edit it. */
const openedItemEditRoute = computed((): RouteLocationRaw | null => {
    const item = openedItem.value;
    if (!item || !canChange(item.kind)) return null;
    return { name: EDIT_ROUTES[item.kind], params: { eventId: props.eventId, id: item.id } };
});

function openItem(item: ScheduleItem): void {
    openedItem.value = item;
    itemDialogOpen.value = true;
}

/** Zoom to the days of the party, starting from the event's date. */
async function showEventDays(): Promise<void> {
    const date = getEventById(eventId.value)?.date;
    const start = date ? startOfDate(date) : range.value.start;
    await timeline.value?.fit(
        EVENT_DAYS_HOURS,
        Math.min(Math.max(start, range.value.start), range.value.end)
    );
}

function goToNow(): void {
    timeline.value?.scrollToTime(Date.now() - 2 * 60 * 60 * 1000);
}

// Keep the "now" line moving.
const nowTimer = setInterval(() => (now.value = Date.now()), 60_000);
onBeforeUnmount(() => clearInterval(nowTimer));

onMounted(load);
watch(eventId, load);
</script>

<style scoped>
.legend-swatch {
    display: inline-block;
    margin-right: 6px;
}

.legend-swatch.bar {
    width: 18px;
    height: 10px;
    border-radius: 2px;
}

.legend-swatch.diamond {
    width: 10px;
    height: 10px;
    margin-left: 4px;
    margin-right: 8px;
    transform: rotate(45deg);
}
</style>
