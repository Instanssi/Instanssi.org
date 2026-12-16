<template>
    <BaseInfoDialog
        ref="dialog"
        :title="t('ScheduleView.saveDialog.title')"
        :width="760"
        :ok-text="t('ScheduleView.save')"
        :ok-icon="faFloppyDisk"
    >
        <p class="mb-4">{{ t("ScheduleView.saveDialog.intro") }}</p>
        <v-table density="compact" data-test="change-list">
            <thead>
                <tr>
                    <th>{{ t("ScheduleView.saveDialog.item") }}</th>
                    <th>{{ t("ScheduleView.saveDialog.field") }}</th>
                    <th>{{ t("ScheduleView.saveDialog.before") }}</th>
                    <th>{{ t("ScheduleView.saveDialog.after") }}</th>
                    <th class="text-right">{{ t("ScheduleView.saveDialog.difference") }}</th>
                </tr>
            </thead>
            <tbody>
                <template v-for="change in changes" :key="itemKey(change.item)">
                    <tr
                        v-for="(entry, index) in change.fields"
                        :key="entry.field"
                        :data-test="`change-${itemKey(change.item)}-${entry.field}`"
                    >
                        <td v-if="index === 0" :rowspan="change.fields.length" class="align-top">
                            <div class="font-weight-bold">{{ change.item.title }}</div>
                            <div class="text-caption text-medium-emphasis">
                                {{ t(`ScheduleView.sections.${change.item.kind}`) }}
                            </div>
                        </td>
                        <td>{{ fieldLabel(change.item, entry.index) }}</td>
                        <td class="text-medium-emphasis">{{ formatValue(entry.before) }}</td>
                        <td>{{ formatValue(entry.after) }}</td>
                        <td class="text-right text-no-wrap">{{ formatDifference(entry) }}</td>
                    </tr>
                </template>
            </tbody>
        </v-table>
    </BaseInfoDialog>
</template>

<script setup lang="ts">
import { faFloppyDisk } from "@fortawesome/free-solid-svg-icons";
import { ref } from "vue";
import { useI18n } from "vue-i18n";

import BaseInfoDialog from "@/components/dialogs/BaseInfoDialog.vue";
import {
    type ScheduleChange,
    type ScheduleItem,
    formatDateTimeLabel,
    formatDelta,
    itemKey,
} from "@/utils/schedule";

defineProps<{
    changes: ScheduleChange[];
    fieldLabel: (item: ScheduleItem, index: number) => string;
}>();

const { t, locale } = useI18n();
const dialog = ref<InstanceType<typeof BaseInfoDialog> | undefined>(undefined);

function formatValue(value: number | null): string {
    return value === null ? "–" : formatDateTimeLabel(value, locale.value);
}

function formatDifference(entry: ScheduleChange["fields"][number]): string {
    if (entry.before === null || entry.after === null) return "";
    return formatDelta(entry.after - entry.before);
}

/** Show the changes; resolves to true when the user chooses to save them. */
async function modal(): Promise<boolean> {
    return (await dialog.value?.modal()) ?? false;
}

defineExpose({ modal });
</script>
