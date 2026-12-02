<template>
    <LayoutBase :key="`program-${eventId}`" :breadcrumbs="breadcrumbs">
        <v-col>
            <v-row>
                <v-btn
                    v-if="auth.canAdd(PermissionTarget.PROGRAMME_EVENT)"
                    color="primary"
                    @click="createItem"
                >
                    <template #prepend>
                        <FontAwesomeIcon :icon="faPlus" />
                    </template>
                    {{ t("ProgramEventsView.newProgramEvent") }}
                </v-btn>
                <v-btn v-if="auth.isSuperUser()" class="ml-2" variant="tonal" @click="openImport">
                    <template #prepend>
                        <FontAwesomeIcon :icon="faFileImport" />
                    </template>
                    {{ t("ProgramEventsView.importFromEvent") }}
                </v-btn>
                <v-text-field
                    v-model="tableState.search.value"
                    variant="outlined"
                    density="compact"
                    :label="t('General.search')"
                    style="max-width: 400px"
                    class="ma-0 pa-0 ml-4"
                    clearable
                />
                <v-select
                    v-model="filterEventType"
                    variant="outlined"
                    density="compact"
                    :label="t('ProgramEventsView.filterEventType')"
                    :items="eventTypeFilterOptions"
                    style="max-width: 200px"
                    class="ma-0 pa-0 ml-4"
                    clearable
                />
                <v-select
                    v-model="filterActive"
                    :items="[
                        { title: t('ProgramEventsView.allStatuses'), value: null },
                        { title: t('ProgramEventsView.activeOnly'), value: true },
                        { title: t('ProgramEventsView.inactiveOnly'), value: false },
                    ]"
                    variant="outlined"
                    density="compact"
                    :label="t('ProgramEventsView.filterActive')"
                    style="max-width: 200px"
                    class="ma-0 pa-0 ml-4"
                />
            </v-row>
        </v-col>
        <v-col>
            <v-row>
                <v-data-table-server
                    v-model:items-per-page="tableState.perPage.value"
                    :sort-by="tableState.sortByArray.value"
                    class="elevation-1 primary"
                    item-value="id"
                    density="compact"
                    :headers="headers"
                    :items="items"
                    :items-length="totalItems"
                    :loading="loading"
                    :search="tableState.search.value"
                    :page="tableState.page.value"
                    :items-per-page-options="tableState.pageSizeOptions"
                    :no-data-text="t('ProgramEventsView.noProgramEventsFound')"
                    :loading-text="t('ProgramEventsView.loadingProgramEvents')"
                    @update:options="onTableOptionsUpdate"
                >
                    <template #item.icon_small_url="{ item }">
                        <ImageCell :url="item.icon_small_url" />
                    </template>
                    <template #item.icon2_small_url="{ item }">
                        <ImageCell :url="item.icon2_small_url" />
                    </template>
                    <template #item.start="{ item }">
                        <DateTimeCell :value="item.start" />
                    </template>
                    <template #item.end="{ item }">
                        <DateTimeCell :value="item.end" />
                    </template>
                    <template #item.social_links="{ item }">
                        <SocialLinksCell
                            :home-url="item.home_url"
                            :twitter-url="item.twitter_url"
                            :github-url="item.github_url"
                            :facebook-url="item.facebook_url"
                            :linkedin-url="item.linkedin_url"
                            :wiki-url="item.wiki_url"
                        />
                    </template>
                    <template #item.event_type="{ item }">
                        {{ t(`ProgramEventsView.eventTypes.${item.event_type}`) }}
                    </template>
                    <template #item.active="{ item }">
                        <BooleanIcon :value="item.active" />
                    </template>
                    <template #item.description="{ item }">
                        <LongTextCell :value="item.description" :sanitized-html="true" />
                    </template>
                    <template #item.actions="{ item }">
                        <TableActionButtons
                            :can-edit="auth.canChange(PermissionTarget.PROGRAMME_EVENT)"
                            :can-delete="auth.canDelete(PermissionTarget.PROGRAMME_EVENT)"
                            :audit-log="{
                                appLabel: 'ext_programme',
                                model: 'programmeevent',
                                objectPk: item.id,
                            }"
                            @edit="editItem(item.id)"
                            @delete="deleteItem(item)"
                        />
                    </template>
                </v-data-table-server>
            </v-row>
        </v-col>
        <ImportFromEventDialog
            ref="importDialog"
            :event-id="eventId"
            :title="t('ProgramEventsView.importTitle')"
            :note="t('ProgramEventsView.importNote')"
            :columns="importColumns"
            time-offset
            :load-items="loadImportItems"
            :duplicate-key="importDuplicateKey"
            :import-items="importItems"
            @imported="onImported"
        />
    </LayoutBase>
</template>

<script setup lang="ts">
import { faFileImport, faPlus } from "@fortawesome/free-solid-svg-icons";
import { FontAwesomeIcon } from "@fortawesome/vue-fontawesome";
import { debounce, parseInt } from "lodash-es";
import { type Ref, computed, inject, ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import { useRoute, useRouter } from "vue-router";
import { useToast } from "vue-toastification";
import * as api from "@instanssi/api";
import type { ProgramEvent } from "@instanssi/api";
import BooleanIcon from "@/components/table/BooleanIcon.vue";
import DateTimeCell from "@/components/table/DateTimeCell.vue";
import ImportFromEventDialog, {
    type ImportColumn,
    type ImportSourceItem,
} from "@/components/dialogs/ImportFromEventDialog.vue";
import ImageCell from "@/components/table/ImageCell.vue";
import LayoutBase, { type BreadcrumbItem } from "@/components/layout/LayoutBase.vue";
import LongTextCell from "@/components/table/LongTextCell.vue";
import SocialLinksCell from "@/components/table/SocialLinksCell.vue";
import TableActionButtons from "@/components/table/TableActionButtons.vue";
import { useResponsiveHeaders } from "@/composables/useResponsiveHeaders";
import { useTableState } from "@/composables/useTableState";
import { PermissionTarget, useAuth } from "@/services/auth";
import { useEvents } from "@/services/events";
import { type LoadArgs, getLoadArgs } from "@/services/utils/query_tools";
import { confirmDialogKey } from "@/symbols";
import type { ConfirmDialogType } from "@/symbols";
import { shiftWallClock } from "@/utils/datetime";
import { getApiErrorMessage } from "@/utils/http";

const props = defineProps<{ eventId: string }>();
const { t } = useI18n();
const route = useRoute();
const router = useRouter();
const confirmDialog: ConfirmDialogType = inject(confirmDialogKey)!;
const toast = useToast();
const auth = useAuth();
const { getEventById } = useEvents();
const eventId = computed(() => parseInt(props.eventId, 10));
const loading = ref(false);

const breadcrumbs = computed<BreadcrumbItem[]>(() => [
    {
        title: getEventById(eventId.value)?.name ?? "...",
        to: { name: "dashboard", params: { eventId: props.eventId } },
    },
    { title: t("ProgramEventsView.title"), disabled: true },
]);

const tableState = useTableState({
    filterKeys: ["eventType", "active"],
    initialSort: { key: "start", order: "desc" },
});
const totalItems = ref(0);
const items: Ref<ProgramEvent[]> = ref([]);
const lastLoadArgs: Ref<LoadArgs | null> = ref(null);

const filterEventType = computed({
    get: () => tableState.getFilterAsNumber("eventType") as 0 | 1 | null,
    set: (value: 0 | 1 | null) => {
        tableState.setFilter("eventType", value);
        tableState.resetPage();
    },
});

const filterActive = tableState.useBooleanFilter("active");

const eventTypeFilterOptions = computed(() => [
    { title: t("ProgramEventsView.eventTypes.0"), value: 0 },
    { title: t("ProgramEventsView.eventTypes.1"), value: 1 },
]);

const headers = useResponsiveHeaders(() => [
    {
        title: t("General.id"),
        sortable: true,
        key: "id",
    },
    {
        title: t("ProgramEventsView.headers.icon"),
        sortable: false,
        key: "icon_small_url",
        width: 60,
        minBreakpoint: "lg",
    },
    {
        title: t("ProgramEventsView.headers.icon2"),
        sortable: false,
        key: "icon2_small_url",
        width: 60,
        minBreakpoint: "lg",
    },
    {
        title: t("General.title"),
        sortable: true,
        key: "title",
    },
    {
        title: t("ProgramEventsView.headers.start"),
        sortable: true,
        key: "start",
    },
    {
        title: t("ProgramEventsView.headers.end"),
        sortable: true,
        key: "end",
        minBreakpoint: "md",
    },
    {
        title: t("ProgramEventsView.headers.place"),
        sortable: false,
        key: "place",
        minBreakpoint: "lg",
    },
    {
        title: t("ProgramEventsView.headers.socialLinks"),
        sortable: false,
        key: "social_links",
        minBreakpoint: "xl",
    },
    {
        title: t("ProgramEventsView.headers.eventType"),
        sortable: true,
        key: "event_type",
        minBreakpoint: "lg",
    },
    {
        title: t("General.active"),
        sortable: false,
        key: "active",
    },
    {
        title: t("General.description"),
        sortable: false,
        key: "description",
        minBreakpoint: "lg",
    },
    {
        title: t("General.actions"),
        sortable: false,
        key: "actions",
        align: "end",
    },
]);

function flushData() {
    if (lastLoadArgs.value) {
        load(lastLoadArgs.value);
    }
}

async function load(args: LoadArgs) {
    loading.value = true;
    lastLoadArgs.value = args;
    try {
        const response = await api.adminEventProgramEventsList({
            path: { event_pk: eventId.value },
            query: {
                ...getLoadArgs(args, "-id"),
                ...(filterEventType.value !== null ? { event_type: filterEventType.value } : {}),
                ...(filterActive.value !== null ? { active: filterActive.value } : {}),
            },
        });
        items.value = response.data!.results;
        totalItems.value = response.data!.count;
    } catch (e) {
        toast.error(t("ProgramEventsView.loadFailure"));
        console.error(e);
    } finally {
        loading.value = false;
    }
}

const debouncedLoad = debounce(load, 250);

function onTableOptionsUpdate(args: LoadArgs) {
    tableState.onOptionsUpdate(args);
    debouncedLoad(args);
}

// Watch filters and reload when they change
watch([filterEventType, filterActive], () => {
    if (lastLoadArgs.value) {
        debouncedLoad({ ...lastLoadArgs.value, page: 1 });
    }
});

function refresh() {
    tableState.setFilter("eventType", null);
    tableState.setFilter("active", null);
    tableState.search.value = "";
    tableState.page.value = 1;
    debouncedLoad({
        page: 1,
        itemsPerPage: tableState.perPage.value ?? 25,
        sortBy: [],
        groupBy: [] as never,
        search: "",
    });
}

// Reload when event changes
watch(eventId, refresh);

async function deleteItem(item: ProgramEvent): Promise<void> {
    const text = t("ProgramEventsView.confirmDelete", item);
    await confirmDialog.value!.ifConfirmed(text, async () => {
        try {
            await api.adminEventProgramEventsDestroy({
                path: { event_pk: eventId.value, id: item.id },
            });
            toast.success(t("ProgramEventsView.deleteSuccess"));
            flushData();
        } catch (e) {
            toast.error(getApiErrorMessage(e, t("ProgramEventsView.deleteFailure")));
            console.error(e);
        }
    });
}

function editItem(id: number): void {
    router.push({
        name: "program-edit",
        params: { eventId: eventId.value, id },
        query: route.query,
    });
}

function createItem(): void {
    router.push({ name: "program-new", params: { eventId: eventId.value }, query: route.query });
}

const importDialog: Ref<InstanceType<typeof ImportFromEventDialog> | undefined> = ref(undefined);
const importColumns = computed<ImportColumn[]>(() => [
    { key: "start", title: t("ProgramEventsView.headers.start"), datetime: true },
    { key: "end", title: t("ProgramEventsView.headers.end"), datetime: true },
    { key: "place", title: t("ProgramEventsView.headers.place") },
]);

function openImport(): void {
    importDialog.value?.open();
}

async function loadImportItems(sourceEventId: number): Promise<ImportSourceItem[]> {
    const response = await api.adminEventProgramEventsList({
        path: { event_pk: sourceEventId },
        query: { limit: 500, ordering: "start" },
    });
    // The dialog lists and matches items by name; program events have a title instead
    return response.data!.results.map((programEvent) => ({
        ...programEvent,
        name: programEvent.title,
    }));
}

/** Titles like "Sauna" repeat on several days, so a duplicate must also start at the same time. */
function importDuplicateKey(item: ImportSourceItem, timeOffsetHours: number): string {
    const start = shiftWallClock(item.start as string, timeOffsetHours);
    return `${item.name.trim().toLowerCase()} ${start}`;
}

async function importItems(
    sourceEventId: number,
    ids: number[],
    timeOffsetHours: number
): Promise<number> {
    const response = await api.adminEventProgramEventsImportCreate({
        path: { event_pk: eventId.value },
        body: { source_event: sourceEventId, ids, time_offset_hours: timeOffsetHours },
    });
    return response.data!.length;
}

function onImported(count: number): void {
    toast.success(t("ProgramEventsView.importSuccess", { count }));
    flushData();
}
</script>
