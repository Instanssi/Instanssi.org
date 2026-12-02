<template>
    <BaseDialog ref="dialog" :title="title" :width="900">
        <v-card-text>
            <v-alert v-if="sourceEvents.length === 0" type="info" variant="tonal">
                {{ t("ImportFromEventDialog.noOtherEvents") }}
            </v-alert>
            <template v-else>
                <v-row dense>
                    <v-col cols="12" :md="timeOffset ? 6 : 12">
                        <v-select
                            v-model="sourceEventId"
                            :items="sourceEvents"
                            item-title="name"
                            item-value="id"
                            :label="t('ImportFromEventDialog.sourceEvent')"
                            variant="outlined"
                            density="compact"
                            hide-details
                        />
                    </v-col>
                    <template v-if="timeOffset">
                        <v-col cols="6" md="3">
                            <v-text-field
                                v-model.number="offsetDays"
                                type="number"
                                :label="t('ImportFromEventDialog.offsetDays')"
                                variant="outlined"
                                density="compact"
                                hide-details
                            />
                        </v-col>
                        <v-col cols="6" md="3">
                            <v-text-field
                                v-model.number="offsetHours"
                                type="number"
                                :label="t('ImportFromEventDialog.offsetHours')"
                                variant="outlined"
                                density="compact"
                                hide-details
                            />
                        </v-col>
                    </template>
                </v-row>
                <p v-if="note" class="text-body-2 text-medium-emphasis mt-3">{{ note }}</p>
                <v-data-table
                    v-model="selected"
                    class="mt-3"
                    :headers="headers"
                    :items="items"
                    item-value="id"
                    show-select
                    density="compact"
                    :loading="loading"
                    :items-per-page="-1"
                    hide-default-footer
                    :no-data-text="t('ImportFromEventDialog.noItems')"
                >
                    <template #item.name="{ item }">
                        {{ item.name }}
                        <v-chip
                            v-if="isDuplicate(item)"
                            size="x-small"
                            color="warning"
                            class="ml-2"
                        >
                            {{ t("ImportFromEventDialog.alreadyExists") }}
                        </v-chip>
                    </template>
                    <template
                        v-for="column in datetimeColumns"
                        :key="column.key"
                        #[`item.${column.key}`]="{ item }"
                    >
                        <template v-if="item[column.key]">
                            <DateTimeCell
                                :value="
                                    shiftWallClock(item[column.key] as string, offsetTotalHours)
                                "
                                format="short"
                            />
                            <div
                                v-if="offsetTotalHours !== 0"
                                class="text-caption text-medium-emphasis"
                            >
                                {{ t("ImportFromEventDialog.was") }}
                                <DateTimeCell :value="item[column.key] as string" format="short" />
                            </div>
                        </template>
                        <span v-else>-</span>
                    </template>
                </v-data-table>
            </template>
        </v-card-text>
        <v-card-actions class="justify-end">
            <v-btn variant="text" @click="dialog?.setResult(false)">
                {{ t("General.cancel") }}
            </v-btn>
            <v-btn
                variant="elevated"
                color="primary"
                :loading="importing"
                :disabled="selected.length === 0 || loading"
                @click="runImport"
            >
                <template #prepend>
                    <FontAwesomeIcon :icon="faFileImport" />
                </template>
                {{ t("ImportFromEventDialog.import", { count: selected.length }) }}
            </v-btn>
        </v-card-actions>
    </BaseDialog>
</template>

<script setup lang="ts">
/**
 * Dialog for copying objects (compos, competitions, store items) from another event.
 *
 * The parent provides how to list the objects of an event and how to run the
 * import; the dialog handles choosing the source event, the time offset and
 * which objects to copy.
 */
import { faFileImport } from "@fortawesome/free-solid-svg-icons";
import { FontAwesomeIcon } from "@fortawesome/vue-fontawesome";
import { type Ref, computed, ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import { useToast } from "vue-toastification";

import BaseDialog from "@/components/dialogs/BaseDialog.vue";
import DateTimeCell from "@/components/table/DateTimeCell.vue";
import { useEvents } from "@/services/events";
import { shiftWallClock, suggestEventOffsetDays } from "@/utils/datetime";
import { getApiErrorMessage } from "@/utils/http";

export interface ImportSourceItem {
    id: number;
    name: string;
    [key: string]: unknown;
}

export interface ImportColumn {
    key: string;
    title: string;
    /** Datetime columns show the moved time, with the original below it. */
    datetime?: boolean;
}

const props = withDefaults(
    defineProps<{
        eventId: number;
        title: string;
        /** Text shown above the table, e.g. what is reset on import. */
        note?: string;
        /** Extra columns to show next to the name. */
        columns?: ImportColumn[];
        /** Whether the objects have datetimes that can be moved. */
        timeOffset?: boolean;
        loadItems: (eventId: number) => Promise<ImportSourceItem[]>;
        /**
         * Key for spotting items that already exist in this event; the name by default.
         * Gets the hours the source items are moved by, and 0 for this event's own items.
         */
        duplicateKey?: (item: ImportSourceItem, timeOffsetHours: number) => string;
        /** Runs the import and returns the number of objects created. */
        importItems: (
            sourceEventId: number,
            ids: number[],
            timeOffsetHours: number
        ) => Promise<number>;
    }>(),
    {
        note: "",
        columns: () => [],
        timeOffset: false,
        duplicateKey: (item: ImportSourceItem) => item.name.trim().toLowerCase(),
    }
);

const emit = defineEmits<{
    imported: [count: number];
}>();

const { t } = useI18n();
const toast = useToast();
const { getEvents, getEventById } = useEvents();

const dialog: Ref<InstanceType<typeof BaseDialog> | undefined> = ref(undefined);
const sourceEventId: Ref<number | null> = ref(null);
const offsetDays: Ref<number | string> = ref(0);
const offsetHours: Ref<number | string> = ref(0);
const items: Ref<ImportSourceItem[]> = ref([]);
const existingKeys: Ref<Set<string>> = ref(new Set());
const selected: Ref<number[]> = ref([]);
const loading = ref(false);
const importing = ref(false);
let loadCounter = 0;

defineExpose({ open });

const targetEvent = computed(() => getEventById(props.eventId));

/** All other events, newest first. */
const sourceEvents = computed(() =>
    getEvents()
        .filter((e) => e.id !== props.eventId)
        .sort((a, b) => b.date.localeCompare(a.date))
);

const datetimeColumns = computed(() => props.columns.filter((c) => c.datetime));

const headers = computed(() => [
    { title: t("General.name"), key: "name", sortable: false },
    ...props.columns.map((c) => ({ title: c.title, key: c.key, sortable: false })),
]);

/** Number input fields give "" when cleared; treat that and fractions sanely. */
function toInt(value: number | string): number {
    const num = Number(value);
    return Number.isFinite(num) ? Math.trunc(num) : 0;
}

const offsetTotalHours = computed(() =>
    props.timeOffset ? toInt(offsetDays.value) * 24 + toInt(offsetHours.value) : 0
);

function isDuplicate(item: ImportSourceItem): boolean {
    return existingKeys.value.has(props.duplicateKey(item, offsetTotalHours.value));
}

/** The latest event before the target event, or the newest one if there is none. */
function defaultSourceEventId(): number | null {
    const target = targetEvent.value;
    const earlier = target ? sourceEvents.value.find((e) => e.date < target.date) : undefined;
    return (earlier ?? sourceEvents.value[0])?.id ?? null;
}

async function loadSourceItems(id: number) {
    const counter = ++loadCounter;
    loading.value = true;
    items.value = [];
    selected.value = [];
    try {
        const result = await props.loadItems(id);
        if (counter !== loadCounter) return;
        items.value = result;
        selected.value = result.filter((item) => !isDuplicate(item)).map((item) => item.id);
    } catch (e) {
        if (counter !== loadCounter) return;
        toast.error(getApiErrorMessage(e, t("ImportFromEventDialog.loadFailure")));
        console.error(e);
    } finally {
        if (counter === loadCounter) {
            loading.value = false;
        }
    }
}

watch(sourceEventId, (id) => {
    if (id === null) return;
    const source = getEventById(id);
    const target = targetEvent.value;
    offsetDays.value = source && target ? suggestEventOffsetDays(source.date, target.date) : 0;
    offsetHours.value = 0;
    loadSourceItems(id);
});

async function loadExistingKeys() {
    try {
        const existing = await props.loadItems(props.eventId);
        existingKeys.value = new Set(existing.map((item) => props.duplicateKey(item, 0)));
    } catch (e) {
        // Only used for marking duplicates; the import works without it.
        existingKeys.value = new Set();
        console.error(e);
    }
}

async function open() {
    items.value = [];
    selected.value = [];
    sourceEventId.value = null;
    const modal = dialog.value?.modal();
    await loadExistingKeys();
    sourceEventId.value = defaultSourceEventId();
    await modal;
}

async function runImport() {
    if (sourceEventId.value === null || selected.value.length === 0) return;
    importing.value = true;
    try {
        const count = await props.importItems(
            sourceEventId.value,
            [...selected.value],
            offsetTotalHours.value
        );
        emit("imported", count);
        dialog.value?.setResult(true);
    } catch (e) {
        toast.error(getApiErrorMessage(e, t("ImportFromEventDialog.importFailure")));
        console.error(e);
    } finally {
        importing.value = false;
    }
}
</script>
