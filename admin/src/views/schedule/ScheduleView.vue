<template>
    <LayoutBase :key="`schedule-${eventId}`" :breadcrumbs="breadcrumbs">
        <v-col>
            <v-row align="center">
                <v-btn
                    v-if="anyEditable && !editing"
                    color="primary"
                    :loading="startingEdit"
                    data-test="edit"
                    @click="startEditing"
                >
                    <template #prepend>
                        <FontAwesomeIcon :icon="faPen" />
                    </template>
                    {{ t("ScheduleView.edit") }}
                </v-btn>
                <template v-if="editing">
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
                    <v-btn
                        variant="tonal"
                        class="ml-2"
                        :disabled="saving"
                        data-test="done"
                        @click="stopEditing"
                    >
                        <template #prepend>
                            <FontAwesomeIcon :icon="faCheck" />
                        </template>
                        {{ t("ScheduleView.done") }}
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
                        @click="zoom(-1)"
                    >
                        <FontAwesomeIcon :icon="faMagnifyingGlassMinus" />
                    </v-btn>
                    <v-btn
                        :title="t('ScheduleView.zoomIn')"
                        :aria-label="t('ScheduleView.zoomIn')"
                        :disabled="pxPerHour >= MAX_PX_PER_HOUR"
                        data-test="zoom-in"
                        @click="zoom(1)"
                    >
                        <FontAwesomeIcon :icon="faMagnifyingGlassPlus" />
                    </v-btn>
                    <v-btn
                        :title="t('ScheduleView.eventDays')"
                        data-test="zoom-event"
                        @click="onEventDays"
                    >
                        <FontAwesomeIcon :icon="faCalendarDays" class="mr-2" />
                        {{ t("ScheduleView.eventDays") }}
                    </v-btn>
                    <v-btn :title="t('ScheduleView.fitAll')" data-test="zoom-fit" @click="fitAll">
                        <FontAwesomeIcon :icon="faExpand" class="mr-2" />
                        {{ t("ScheduleView.fitAll") }}
                    </v-btn>
                    <v-btn
                        :title="t('ScheduleView.followNowHint')"
                        :active="following"
                        :aria-pressed="following"
                        data-test="go-now"
                        @click="followNow"
                    >
                        <FontAwesomeIcon :icon="faClock" class="mr-2" />
                        {{ t("ScheduleView.goToNow") }}
                    </v-btn>
                </v-btn-group>
                <v-select
                    v-if="!editing"
                    v-model="refreshSeconds"
                    :items="refreshOptions"
                    :label="t('ScheduleView.refresh')"
                    variant="outlined"
                    density="compact"
                    hide-details
                    style="max-width: 160px"
                    class="ml-4"
                    data-test="refresh-interval"
                />
                <v-select
                    v-if="editing"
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
            <v-row class="mt-4">
                <span v-if="editing" class="text-caption text-medium-emphasis">
                    {{ t("ScheduleView.help") }}
                </span>
                <span v-else class="text-caption text-medium-emphasis" data-test="view-help">
                    {{ t("ScheduleView.viewHelp") }}
                    <template v-if="updatedAt !== null">
                        {{ t("ScheduleView.updatedAt", { time: formatClock(updatedAt) }) }}
                    </template>
                </span>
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
                @user-scroll="following = false"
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
    faCheck,
    faClock,
    faExpand,
    faFloppyDisk,
    faMagnifyingGlassMinus,
    faMagnifyingGlassPlus,
    faPen,
    faRotateLeft,
} from "@fortawesome/free-solid-svg-icons";
import { FontAwesomeIcon } from "@fortawesome/vue-fontawesome";
import { parseInt } from "lodash-es";
import { computed, inject, nextTick, onBeforeUnmount, onMounted, ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import { type RouteLocationRaw, onBeforeRouteLeave, onBeforeRouteUpdate } from "vue-router";
import { useToast } from "vue-toastification";
import * as api from "@instanssi/api";
import {
    ApiError,
    type Compo,
    type Competition,
    HttpStatus,
    type ProgramEvent,
    type ScheduleConflict,
    TransportError,
} from "@instanssi/api";

import LayoutBase, { type BreadcrumbItem } from "@/components/layout/LayoutBase.vue";
import ScheduleItemDialog from "@/components/schedule/ScheduleItemDialog.vue";
import ScheduleSaveDialog from "@/components/schedule/ScheduleSaveDialog.vue";
import ScheduleTimeline, { type ScheduleSection } from "@/components/schedule/ScheduleTimeline.vue";
import "@/components/schedule/schedule.css";
import { PermissionTarget, useAuth } from "@/services/auth";
import { ADMIN_TIMEZONE } from "@/utils/datetime";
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
    HOUR_MS,
    MAX_PX_PER_HOUR,
    programEventToItem,
    rebaseTimes,
    scheduleTimes,
    sortTime,
    startOfDate,
    ZOOM_LEVELS,
} from "@/utils/schedule";

const props = defineProps<{ eventId: string }>();
const { t, locale } = useI18n();
const toast = useToast();
const confirmDialog: ConfirmDialogType = inject(confirmDialogKey)!;
const auth = useAuth();
const { getEventById } = useEvents();
const eventId = computed(() => parseInt(props.eventId, 10));

/** How many hours "event days" shows: the party itself, plus the voting that ends after it. */
const EVENT_DAYS_HOURS = 4 * 24;
/** How far before the current time the view starts when following it. */
const FOLLOW_LEAD_MS = 2 * HOUR_MS;
/** Choices for how often the view refreshes itself, in seconds (0: never). */
const REFRESH_CHOICES = [10, 30, 60, 300, 0];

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
/**
 * Whether the schedule is being edited. Otherwise it is only shown, refreshes itself and can
 * follow the current time. Always starts off, also after reloading the page.
 */
const editing = ref(false);
const startingEdit = ref(false);
/** Whether the view keeps the current time in view; stops when the user scrolls or zooms. */
const following = ref(false);
const refreshSeconds = ref(10);
/** When the items were last loaded from the server. */
const updatedAt = ref<number | null>(null);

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

const refreshOptions = computed(() =>
    REFRESH_CHOICES.map((seconds) => ({
        title:
            seconds === 0
                ? t("ScheduleView.refreshOff")
                : seconds < 60
                  ? t("ScheduleView.refreshSeconds", { seconds })
                  : t("ScheduleView.refreshMinutes", { minutes: seconds / 60 }),
        value: seconds,
    }))
);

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
        editable: editing.value && canChange(kind) && !saving.value,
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

/** Fetch the items of the event that the user can view. Throws on failure. */
async function fetchItems(): Promise<[Compo[], Competition[], ProgramEvent[]]> {
    const path = { event_pk: eventId.value };
    const query = { limit: 1000 };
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
    return [
        compoResponse?.data?.results ?? [],
        competitionResponse?.data?.results ?? [],
        programResponse?.data?.results ?? [],
    ];
}

/**
 * Load the items of the event, dropping any unsaved changes. On failure the page is left
 * empty rather than showing the items of the previously loaded event.
 */
async function load(): Promise<void> {
    const current = ++loadCount;
    loading.value = true;
    editing.value = false;
    let loaded: [Compo[], Competition[], ProgramEvent[]] = [[], [], []];
    try {
        loaded = await fetchItems();
        updatedAt.value = Date.now();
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
    // During the party, follow the current time; otherwise show the days of the party.
    following.value = now.value >= range.value.start && now.value <= range.value.end;
    scrollToNowIfFollowing();
}

let refreshing = false;
/** Whether the latest refresh failed, so that a failure is told only once. */
let refreshFailed = false;

/**
 * Reload the items in place, keeping the view where it is. Only when not editing, so that
 * the user's changes are never overwritten; skipped while the page is hidden.
 */
async function refresh(): Promise<void> {
    if (editing.value || loading.value || refreshing || document.hidden) return;
    const current = loadCount;
    refreshing = true;
    try {
        const loaded = await fetchItems();
        if (current !== loadCount || editing.value) return;
        [compos.value, competitions.value, programEvents.value] = loaded;
        clearChanges();
        updatedAt.value = Date.now();
        refreshFailed = false;
    } catch (e) {
        console.error(e);
        if (!refreshFailed) {
            toast.error(t("ScheduleView.refreshFailure"));
        }
        refreshFailed = true;
    } finally {
        refreshing = false;
    }
}

let refreshTimer: ReturnType<typeof setInterval> | undefined;

function restartRefreshTimer(): void {
    clearInterval(refreshTimer);
    refreshTimer = undefined;
    if (refreshSeconds.value > 0) {
        refreshTimer = setInterval(refresh, refreshSeconds.value * 1000);
    }
}

function onVisibilityChange(): void {
    if (!document.hidden) {
        void refresh();
    }
}

watch(refreshSeconds, restartRefreshTimer);
restartRefreshTimer();
document.addEventListener("visibilitychange", onVisibilityChange);
onBeforeUnmount(() => {
    clearInterval(refreshTimer);
    document.removeEventListener("visibilitychange", onVisibilityChange);
});

// --- Editing ---

/** Start editing, from freshly loaded times. */
async function startEditing(): Promise<void> {
    startingEdit.value = true;
    const current = loadCount;
    try {
        const loaded = await fetchItems();
        if (current !== loadCount) return;
        [compos.value, competitions.value, programEvents.value] = loaded;
        updatedAt.value = Date.now();
    } catch (e) {
        console.error(e);
        toast.error(t("ScheduleView.loadFailure"));
        return;
    } finally {
        startingEdit.value = false;
    }
    clearChanges();
    following.value = false;
    editing.value = true;
}

/** Stop editing, after asking if there are unsaved changes, which are dropped. */
async function stopEditing(): Promise<void> {
    if (!(await confirmDiscard())) return;
    editing.value = false;
    // Put back the saved times of every changed item, so that the page never shows dropped
    // changes even if the refresh below fails; the refresh then brings in the latest times.
    for (const change of [...changes.value]) {
        setTimes(change.item, change.before);
    }
    clearChanges();
    await refresh();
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
    if (!editing.value) return;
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
 * Take the times saved on the server (keyed by `itemKey`) as the saved times of those items,
 * keeping the user's unsaved changes on top: a time the user changed stays, every other time
 * takes the server's value. A change that the server already has is no longer listed. The undo
 * history of the items is dropped, as undoing would bring back times the server no longer has.
 */
function rebase(server: Map<string, Times>): void {
    for (const item of visibleKinds.value.flatMap((kind) => allItems.value[kind])) {
        const key = itemKey(item);
        const serverTimes = server.get(key);
        const saved = savedTimes.value.get(key);
        if (!serverTimes || !saved) continue;
        setTimes(item, rebaseTimes(item.times, saved, serverTimes));
        savedTimes.value.set(key, [...serverTimes]);
        history.value = history.value.filter((entry) => itemKey(entry.item) !== key);
    }
}

/**
 * After a timed-out save, which may or may not have gone through, check what the server has
 * now and rebase the changed items on it. Returns false if that could not be checked.
 */
async function rebaseAfterTimeout(): Promise<boolean> {
    const current = loadCount;
    try {
        const [loadedCompos, loadedCompetitions, loadedProgram] = await fetchItems();
        if (current !== loadCount) return false;
        const server = new Map<string, Times>();
        for (const item of [
            ...loadedCompos.map(compoToItem),
            ...loadedCompetitions.map(competitionToItem),
            ...loadedProgram.map(programEventToItem),
        ]) {
            server.set(itemKey(item), item.times);
        }
        rebase(server);
        return true;
    } catch (e) {
        console.error(e);
        return false;
    }
}

function isConflict(e: unknown): e is ApiError<ScheduleConflict> {
    return e instanceof ApiError && e.response.status === HttpStatus.CONFLICT;
}

/**
 * Show the list of changes, and save them if the user confirms. The backend saves all
 * changes together or none of them, so on failure every change stays unsaved (and can be
 * undone or saved again). The request carries the saved times, so if someone else has changed
 * an item meanwhile the backend refuses the save; the changes are then rebased on the server's
 * times for the user to check. After a timeout the server is asked whether the save went
 * through, so that the page does not go on showing times the server no longer has.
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
        console.error(e);
        if (isConflict(e)) {
            rebase(scheduleTimes(e.response.data?.conflicts ?? {}));
            toast.error(t("ScheduleView.saveConflict"));
        } else if (e instanceof TransportError && e.kind === "timeout") {
            if (!(await rebaseAfterTimeout())) {
                toast.error(t("ScheduleView.saveTimeoutUnknown"));
            } else if (changes.value.length === 0) {
                toast.success(t("ScheduleView.saveSuccess", { count }));
            } else {
                toast.error(t("ScheduleView.saveTimeout"));
            }
        } else {
            toast.error(t("ScheduleView.saveFailure"));
        }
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

/** Keep the current time in view (from now on, until the user scrolls or zooms). */
function followNow(): void {
    following.value = true;
    scrollToNowIfFollowing();
}

function scrollToNowIfFollowing(): void {
    if (following.value) {
        timeline.value?.scrollToTime(now.value - FOLLOW_LEAD_MS);
    }
}

/** Zoom in or out; when following the current time, keep it in the same place. */
async function zoom(direction: 1 | -1): Promise<void> {
    await timeline.value?.zoomStep(direction);
    scrollToNowIfFollowing();
}

async function onEventDays(): Promise<void> {
    following.value = false;
    await showEventDays();
}

async function fitAll(): Promise<void> {
    following.value = false;
    await timeline.value?.fit();
}

/** Time of day in Helsinki, e.g. "18:05:12", for when the schedule was updated. */
function formatClock(epochMs: number): string {
    return new Intl.DateTimeFormat(locale.value, {
        timeZone: ADMIN_TIMEZONE,
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
        hour12: false,
    }).format(new Date(epochMs));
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

// Keep the "now" line moving, and the view with it when following.
const nowTimer = setInterval(() => {
    now.value = Date.now();
    scrollToNowIfFollowing();
}, 60_000);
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
