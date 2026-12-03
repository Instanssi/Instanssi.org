<template>
    <ContentDialog v-model="visible" :title="item?.title ?? ''" :max-width="520">
        <template v-if="item" #title-actions>
            <v-btn
                v-if="editTo"
                variant="text"
                color="primary"
                density="comfortable"
                :to="editTo"
                data-test="edit"
            >
                <template #prepend>
                    <FontAwesomeIcon :icon="faPenToSquare" />
                </template>
                {{ t("General.edit") }}
            </v-btn>
        </template>
        <template v-if="item">
            <div class="d-flex align-center ga-2 mb-3">
                <span class="text-medium-emphasis">{{ t(`ScheduleView.kinds.${item.kind}`) }}</span>
                <v-chip v-if="!item.active" size="small" label data-test="inactive">
                    {{ t("ScheduleView.itemDialog.inactive") }}
                </v-chip>
            </div>
            <v-table density="compact" data-test="times">
                <tbody>
                    <tr
                        v-for="(field, index) in item.fields"
                        :key="field"
                        :data-test="`time-${field}`"
                    >
                        <td class="text-medium-emphasis">{{ fieldLabel(item, index) }}</td>
                        <td class="text-right">
                            {{ formatValue(item.times[index] ?? null) }}
                            <div
                                v-if="isChanged(index)"
                                class="text-caption text-warning"
                                data-test="saved-time"
                            >
                                {{ t("ScheduleView.itemDialog.saved") }}
                                {{ formatValue(savedTimes?.[index] ?? null) }}
                            </div>
                        </td>
                    </tr>
                </tbody>
            </v-table>
        </template>
    </ContentDialog>
</template>

<script setup lang="ts">
/**
 * Details of a schedule item: its times, and the saved ones of times with unsaved changes.
 * Offers a link to the item's edit page when `editTo` is given.
 */
import { faPenToSquare } from "@fortawesome/free-solid-svg-icons";
import { FontAwesomeIcon } from "@fortawesome/vue-fontawesome";
import { useI18n } from "vue-i18n";
import { type RouteLocationRaw } from "vue-router";

import ContentDialog from "@/components/dialogs/ContentDialog.vue";
import { type ScheduleItem, formatDateTimeLabel } from "@/utils/schedule";

const props = defineProps<{
    item: ScheduleItem | null;
    /** Saved times of the item, when it has unsaved changes. */
    savedTimes: (number | null)[] | undefined;
    /** Where the edit button leads; no button without it. */
    editTo: RouteLocationRaw | null;
    fieldLabel: (item: ScheduleItem, index: number) => string;
}>();

const visible = defineModel<boolean>({ default: false });
const { t, locale } = useI18n();

function formatValue(value: number | null): string {
    return value === null ? "–" : formatDateTimeLabel(value, locale.value);
}

function isChanged(index: number): boolean {
    return (
        props.savedTimes !== undefined &&
        props.item !== null &&
        props.savedTimes[index] !== props.item.times[index]
    );
}
</script>
