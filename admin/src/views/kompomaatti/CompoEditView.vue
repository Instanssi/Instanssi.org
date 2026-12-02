<template>
    <LayoutBase :breadcrumbs="breadcrumbs">
        <v-col v-if="loading" class="d-flex justify-center my-8">
            <v-progress-circular indeterminate size="64" />
        </v-col>
        <v-col v-else>
            <v-card>
                <v-card-text>
                    <v-form @submit.prevent="submit">
                        <v-text-field
                            v-model="name.value.value"
                            :error-messages="name.errorMessage.value"
                            variant="outlined"
                            :label="t('General.name') + ' *'"
                        />
                        <RichTextEditor v-model="description.value.value" :event-id="eventId" />
                        <div
                            v-if="description.errorMessage.value"
                            class="text-error text-caption mb-4"
                        >
                            {{ description.errorMessage.value }}
                        </div>

                        <FormSection>
                            {{ t("CompoEditView.sections.schedule") }}
                        </FormSection>
                        <v-row>
                            <v-col cols="12" md="6">
                                <v-text-field
                                    v-model="addingEnd.value.value"
                                    type="datetime-local"
                                    :error-messages="addingEnd.errorMessage.value"
                                    variant="outlined"
                                    :label="t('CompoEditView.labels.addingEnd') + ' *'"
                                />
                            </v-col>
                            <v-col cols="12" md="6">
                                <v-text-field
                                    v-model="editingEnd.value.value"
                                    type="datetime-local"
                                    :error-messages="editingEnd.errorMessage.value"
                                    variant="outlined"
                                    :label="t('CompoEditView.labels.editingEnd') + ' *'"
                                />
                            </v-col>
                        </v-row>
                        <v-row>
                            <v-col cols="12" md="6">
                                <v-text-field
                                    v-model="compoStart.value.value"
                                    type="datetime-local"
                                    :error-messages="compoStart.errorMessage.value"
                                    variant="outlined"
                                    :label="t('CompoEditView.labels.compoStart') + ' *'"
                                />
                            </v-col>
                            <v-col cols="12" md="6">
                                <v-text-field
                                    v-model="votingEnd.value.value"
                                    type="datetime-local"
                                    :error-messages="votingEnd.errorMessage.value"
                                    variant="outlined"
                                    :label="t('CompoEditView.labels.votingEnd') + ' *'"
                                />
                            </v-col>
                        </v-row>

                        <FormSection>
                            {{ t("CompoEditView.sections.fileSettings") }}
                        </FormSection>
                        <v-row>
                            <v-col cols="12" md="4">
                                <FileSizeInputField
                                    v-model="entrySizelimit.value.value"
                                    :error-message="entrySizelimit.errorMessage.value"
                                    :label="t('CompoEditView.labels.entrySizelimit') + ' *'"
                                />
                            </v-col>
                            <v-col cols="12" md="4">
                                <FileSizeInputField
                                    v-model="sourceSizelimit.value.value"
                                    :error-message="sourceSizelimit.errorMessage.value"
                                    :label="t('CompoEditView.labels.sourceSizelimit') + ' *'"
                                />
                            </v-col>
                            <v-col cols="12" md="4">
                                <FileSizeInputField
                                    v-model="imageSizelimit.value.value"
                                    :error-message="imageSizelimit.errorMessage.value"
                                    :label="t('CompoEditView.labels.imageSizelimit') + ' *'"
                                />
                            </v-col>
                        </v-row>
                        <v-row>
                            <v-col cols="12" md="4">
                                <FormatComboboxField
                                    v-model="formats.value.value"
                                    :suggestions="commonEntryFormats"
                                    :error-message="formats.errorMessage.value"
                                    :label="t('CompoEditView.labels.formats') + ' *'"
                                />
                            </v-col>
                            <v-col cols="12" md="4">
                                <FormatComboboxField
                                    v-model="sourceFormats.value.value"
                                    :suggestions="commonSourceFormats"
                                    :error-message="sourceFormats.errorMessage.value"
                                    :label="t('CompoEditView.labels.sourceFormats') + ' *'"
                                />
                            </v-col>
                            <v-col cols="12" md="4">
                                <FormatComboboxField
                                    v-model="imageFormats.value.value"
                                    :suggestions="commonImageFormats"
                                    :error-message="imageFormats.errorMessage.value"
                                    :label="t('CompoEditView.labels.imageFormats') + ' *'"
                                />
                            </v-col>
                        </v-row>

                        <FormSection>
                            {{ t("CompoEditView.sections.displaySettings") }}
                        </FormSection>
                        <v-row>
                            <v-col cols="12" md="6">
                                <v-select
                                    v-model.number="entryViewType.value.value"
                                    :items="entryViewTypeOptions"
                                    :error-messages="entryViewType.errorMessage.value"
                                    variant="outlined"
                                    :label="t('CompoEditView.labels.entryViewType')"
                                >
                                    <template #item="{ props: itemProps, item }">
                                        <v-list-item v-bind="itemProps">
                                            <v-list-item-subtitle>
                                                {{ item.raw.description }}
                                            </v-list-item-subtitle>
                                        </v-list-item>
                                    </template>
                                </v-select>
                            </v-col>
                            <v-col cols="12" md="6">
                                <v-select
                                    v-model.number="thumbnailPref.value.value"
                                    :items="thumbnailPrefOptions"
                                    :error-messages="thumbnailPref.errorMessage.value"
                                    variant="outlined"
                                    :label="t('CompoEditView.labels.thumbnailPref')"
                                >
                                    <template #item="{ props: itemProps, item }">
                                        <v-list-item v-bind="itemProps">
                                            <v-list-item-subtitle>
                                                {{ item.raw.description }}
                                            </v-list-item-subtitle>
                                        </v-list-item>
                                    </template>
                                </v-select>
                            </v-col>
                        </v-row>

                        <FormSection>
                            {{ t("CompoEditView.sections.visibility") }}
                        </FormSection>
                        <ToggleSwitch
                            v-model="active.value.value"
                            :error-message="active.errorMessage.value"
                            :label-on="t('CompoEditView.labels.activeOn')"
                            :label-off="t('CompoEditView.labels.activeOff')"
                            :hint-on="t('CompoEditView.labels.activeHintOn')"
                            :hint-off="t('CompoEditView.labels.activeHintOff')"
                        />
                        <ToggleSwitch
                            v-model="showVotingResults.value.value"
                            :error-message="showVotingResults.errorMessage.value"
                            :label-on="t('CompoEditView.labels.showVotingResultsOn')"
                            :label-off="t('CompoEditView.labels.showVotingResultsOff')"
                            :hint-on="t('CompoEditView.labels.showVotingResultsHintOn')"
                            :hint-off="t('CompoEditView.labels.showVotingResultsHintOff')"
                        />
                        <ToggleSwitch
                            v-model="showInArchive"
                            :error-message="hideFromArchive.errorMessage.value"
                            :label-on="t('CompoEditView.labels.hideFromArchiveOff')"
                            :label-off="t('CompoEditView.labels.hideFromArchiveOn')"
                            :hint-on="t('CompoEditView.labels.hideFromArchiveHintOn')"
                            :hint-off="t('CompoEditView.labels.hideFromArchiveHintOff')"
                        />
                        <ToggleSwitch
                            v-model="showOnFrontpage"
                            :error-message="hideFromFrontpage.errorMessage.value"
                            :label-on="t('CompoEditView.labels.hideFromFrontpageOff')"
                            :label-off="t('CompoEditView.labels.hideFromFrontpageOn')"
                            :hint-on="t('CompoEditView.labels.hideFromFrontpageHintOn')"
                            :hint-off="t('CompoEditView.labels.hideFromFrontpageHintOff')"
                        />
                    </v-form>
                </v-card-text>
                <v-card-actions class="justify-end">
                    <AuditLogButton
                        v-if="isEditMode"
                        app-label="kompomaatti"
                        model="compo"
                        :object-pk="props.id"
                    />
                    <v-spacer />
                    <v-btn variant="text" @click="goBack">
                        {{ t("General.cancel") }}
                    </v-btn>
                    <v-btn
                        variant="elevated"
                        color="primary"
                        :loading="saving"
                        :disabled="!meta.valid"
                        @click="submit"
                    >
                        <template #prepend>
                            <FontAwesomeIcon :icon="faSave" />
                        </template>
                        {{ t("General.save") }}
                    </v-btn>
                </v-card-actions>
            </v-card>
        </v-col>
    </LayoutBase>
</template>

<script setup lang="ts">
import { faFloppyDisk as faSave } from "@fortawesome/free-solid-svg-icons";
import { FontAwesomeIcon } from "@fortawesome/vue-fontawesome";
import { parseInt } from "lodash-es";
import { type GenericObject, useField, useForm } from "vee-validate";
import { computed, onMounted, ref } from "vue";
import { useI18n } from "vue-i18n";
import { useRoute, useRouter } from "vue-router";
import { useToast } from "vue-toastification";
import {
    boolean as yupBoolean,
    number as yupNumber,
    object as yupObject,
    string as yupString,
} from "yup";

import * as api from "@instanssi/api";
import AuditLogButton from "@/components/auditlog/AuditLogButton.vue";
import FileSizeInputField from "@/components/form/FileSizeInputField.vue";
import RichTextEditor from "@/components/form/RichTextEditor.vue";
import FormatComboboxField from "@/components/form/FormatComboboxField.vue";
import FormSection from "@/components/form/FormSection.vue";
import LayoutBase, { type BreadcrumbItem } from "@/components/layout/LayoutBase.vue";
import ToggleSwitch from "@/components/form/ToggleSwitch.vue";
import { useEvents } from "@/services/events";
import { toISODatetime, toLocalDatetime } from "@/utils/datetime";
import { handleApiError, type FieldMapping } from "@/utils/http";

/** Maps API field names (snake_case) to form field names (camelCase) */
const API_FIELD_MAPPING: FieldMapping = {
    name: "name",
    description: "description",
    adding_end: "addingEnd",
    editing_end: "editingEnd",
    compo_start: "compoStart",
    voting_end: "votingEnd",
    entry_sizelimit: "entrySizelimit",
    source_sizelimit: "sourceSizelimit",
    imagefile_sizelimit: "imageSizelimit",
    formats: "formats",
    source_formats: "sourceFormats",
    image_formats: "imageFormats",
    active: "active",
    show_voting_results: "showVotingResults",
    entry_view_type: "entryViewType",
    thumbnail_pref: "thumbnailPref",
    hide_from_archive: "hideFromArchive",
    hide_from_frontpage: "hideFromFrontpage",
};

const props = defineProps<{
    eventId: string;
    id?: string;
}>();

const { t } = useI18n();
const route = useRoute();
const router = useRouter();
const toast = useToast();
const { getEventById } = useEvents();

const loading = ref(false);
const saving = ref(false);
const compoName = ref<string>("");
const eventId = computed(() => parseInt(props.eventId, 10));
const isEditMode = computed(() => props.id !== undefined);

const breadcrumbs = computed<BreadcrumbItem[]>(() => {
    const items: BreadcrumbItem[] = [
        {
            title: getEventById(eventId.value)?.name ?? "...",
            to: { name: "dashboard", params: { eventId: props.eventId } },
        },
        {
            title: t("ComposView.title"),
            to: { name: "compos", params: { eventId: props.eventId } },
        },
    ];
    if (isEditMode.value) {
        items.push({ title: compoName.value || "...", disabled: true });
    } else {
        items.push({ title: t("Breadcrumbs.newCompo"), disabled: true });
    }
    return items;
});

const entryViewTypeOptions = computed(() => [
    {
        title: t("CompoEditView.entryViewTypes.0.title"),
        description: t("CompoEditView.entryViewTypes.0.description"),
        value: 0,
    },
    {
        title: t("CompoEditView.entryViewTypes.1.title"),
        description: t("CompoEditView.entryViewTypes.1.description"),
        value: 1,
    },
    {
        title: t("CompoEditView.entryViewTypes.2.title"),
        description: t("CompoEditView.entryViewTypes.2.description"),
        value: 2,
    },
]);

const thumbnailPrefOptions = computed(() => [
    {
        title: t("CompoEditView.thumbnailPrefs.0.title"),
        description: t("CompoEditView.thumbnailPrefs.0.description"),
        value: 0,
    },
    {
        title: t("CompoEditView.thumbnailPrefs.1.title"),
        description: t("CompoEditView.thumbnailPrefs.1.description"),
        value: 1,
    },
    {
        title: t("CompoEditView.thumbnailPrefs.2.title"),
        description: t("CompoEditView.thumbnailPrefs.2.description"),
        value: 2,
    },
    {
        title: t("CompoEditView.thumbnailPrefs.3.title"),
        description: t("CompoEditView.thumbnailPrefs.3.description"),
        value: 3,
    },
]);

// Common file formats
const commonEntryFormats = ["zip", "7z", "rar", "tar.gz", "exe", "com", "prg", "d64", "sid"];
const commonSourceFormats = ["zip", "7z", "rar", "tar.gz"];
const commonImageFormats = ["png", "jpg", "jpeg", "gif", "webp", "bmp"];

/**
 * Starting values for a new compo. The backend requires all of these, so the form starts
 * from the same defaults the Compo model uses instead of leaving them empty.
 */
const NEW_COMPO_DEFAULTS = {
    entrySizelimit: 128 * 1024 * 1024,
    sourceSizelimit: 128 * 1024 * 1024,
    imageSizelimit: 6 * 1024 * 1024,
    formats: "zip|7z|gz|bz2",
    sourceFormats: "zip|7z|gz|bz2",
    imageFormats: "png|jpg",
};

// Form validation
/** Largest value the backend's integer size limit columns hold */
const MAX_SIZELIMIT = 2147483647;

/** The rich-text editor emits "<p></p>" when cleared, so look for visible content. */
function hasRichTextContent(html: string | undefined): boolean {
    if (!html) return false;
    const body = new DOMParser().parseFromString(html, "text/html").body;
    return (
        (body.textContent ?? "").trim() !== "" || body.querySelector("img, iframe, video") !== null
    );
}

const sizelimit = () => yupNumber().nullable().required().integer().min(1).max(MAX_SIZELIMIT);

const validationSchema = yupObject({
    name: yupString().trim().required().max(32),
    description: yupString()
        .required()
        .test("required", "${path} is a required field", hasRichTextContent),
    addingEnd: yupString().required(),
    editingEnd: yupString().required(),
    compoStart: yupString().required(),
    votingEnd: yupString().required(),
    entrySizelimit: sizelimit(),
    sourceSizelimit: sizelimit(),
    imageSizelimit: sizelimit(),
    formats: yupString().required().max(128),
    sourceFormats: yupString().required().max(128),
    imageFormats: yupString().required().max(128),
    active: yupBoolean(),
    showVotingResults: yupBoolean(),
    entryViewType: yupNumber(),
    thumbnailPref: yupNumber(),
    hideFromArchive: yupBoolean(),
    hideFromFrontpage: yupBoolean(),
});

const { handleSubmit, setValues, setErrors, meta } = useForm({
    validationSchema,
    initialValues: {
        name: "",
        description: "",
        addingEnd: "",
        editingEnd: "",
        compoStart: "",
        votingEnd: "",
        entrySizelimit: NEW_COMPO_DEFAULTS.entrySizelimit as number | null,
        sourceSizelimit: NEW_COMPO_DEFAULTS.sourceSizelimit as number | null,
        imageSizelimit: NEW_COMPO_DEFAULTS.imageSizelimit as number | null,
        formats: NEW_COMPO_DEFAULTS.formats,
        sourceFormats: NEW_COMPO_DEFAULTS.sourceFormats,
        imageFormats: NEW_COMPO_DEFAULTS.imageFormats,
        active: true,
        showVotingResults: false,
        entryViewType: 0,
        thumbnailPref: 0,
        hideFromArchive: false,
        hideFromFrontpage: false,
    },
});

const name = useField<string>("name");
const description = useField<string>("description");
const addingEnd = useField<string>("addingEnd");
const editingEnd = useField<string>("editingEnd");
const compoStart = useField<string>("compoStart");
const votingEnd = useField<string>("votingEnd");
const entrySizelimit = useField<number | null>("entrySizelimit");
const sourceSizelimit = useField<number | null>("sourceSizelimit");
const imageSizelimit = useField<number | null>("imageSizelimit");
const formats = useField<string>("formats");
const sourceFormats = useField<string>("sourceFormats");
const imageFormats = useField<string>("imageFormats");
const active = useField<boolean>("active");
const showVotingResults = useField<boolean>("showVotingResults");
const entryViewType = useField<number>("entryViewType");
const thumbnailPref = useField<number>("thumbnailPref");
const hideFromArchive = useField<boolean>("hideFromArchive");
const hideFromFrontpage = useField<boolean>("hideFromFrontpage");

// Inverted computed properties: toggle ON = visible (stores false in hideFrom fields)
const showInArchive = computed({
    get: () => !hideFromArchive.value.value,
    set: (val: boolean) => {
        hideFromArchive.value.value = !val;
    },
});
const showOnFrontpage = computed({
    get: () => !hideFromFrontpage.value.value,
    set: (val: boolean) => {
        hideFromFrontpage.value.value = !val;
    },
});

const submit = handleSubmit(async (values) => {
    saving.value = true;
    let ok: boolean;
    if (isEditMode.value) {
        ok = await editItem(parseInt(props.id!, 10), values);
    } else {
        ok = await createItem(values);
    }
    saving.value = false;
    if (ok) {
        goBack();
    }
});

function buildBody(values: GenericObject) {
    return {
        name: values.name,
        description: values.description || "",
        adding_end: toISODatetime(values.addingEnd)!,
        editing_end: toISODatetime(values.editingEnd)!,
        compo_start: toISODatetime(values.compoStart)!,
        voting_end: toISODatetime(values.votingEnd)!,
        entry_sizelimit: values.entrySizelimit,
        source_sizelimit: values.sourceSizelimit,
        imagefile_sizelimit: values.imageSizelimit,
        formats: values.formats || "",
        source_formats: values.sourceFormats || "",
        image_formats: values.imageFormats || "",
        active: values.active,
        show_voting_results: values.showVotingResults,
        entry_view_type: values.entryViewType,
        thumbnail_pref: values.thumbnailPref,
        hide_from_archive: values.hideFromArchive,
        hide_from_frontpage: values.hideFromFrontpage,
    };
}

async function createItem(values: GenericObject) {
    try {
        await api.adminEventKompomaattiComposCreate({
            path: { event_pk: eventId.value },
            body: buildBody(values),
        });
        toast.success(t("CompoEditView.createSuccess"));
        return true;
    } catch (e) {
        handleApiError(e, setErrors, toast, t("CompoEditView.createFailure"), API_FIELD_MAPPING);
    }
    return false;
}

async function editItem(itemId: number, values: GenericObject) {
    try {
        await api.adminEventKompomaattiComposPartialUpdate({
            path: { event_pk: eventId.value, id: itemId },
            body: buildBody(values),
        });
        toast.success(t("CompoEditView.editSuccess"));
        return true;
    } catch (e) {
        handleApiError(e, setErrors, toast, t("CompoEditView.editFailure"), API_FIELD_MAPPING);
    }
    return false;
}

function goBack() {
    router.push({ name: "compos", params: { eventId: props.eventId }, query: route.query });
}

onMounted(async () => {
    if (isEditMode.value) {
        loading.value = true;
        try {
            const response = await api.adminEventKompomaattiComposRetrieve({
                path: { event_pk: eventId.value, id: parseInt(props.id!, 10) },
            });
            const item = response.data!;
            compoName.value = item.name;
            setValues({
                name: item.name,
                description: item.description ?? "",
                addingEnd: toLocalDatetime(item.adding_end),
                editingEnd: toLocalDatetime(item.editing_end),
                compoStart: toLocalDatetime(item.compo_start),
                votingEnd: toLocalDatetime(item.voting_end),
                entrySizelimit: item.entry_sizelimit ?? null,
                sourceSizelimit: item.source_sizelimit ?? null,
                imageSizelimit: item.imagefile_sizelimit ?? null,
                formats: item.formats ?? "",
                sourceFormats: item.source_formats ?? "",
                imageFormats: item.image_formats ?? "",
                active: item.active ?? true,
                showVotingResults: item.show_voting_results ?? false,
                entryViewType: item.entry_view_type ?? 0,
                thumbnailPref: item.thumbnail_pref ?? 0,
                hideFromArchive: item.hide_from_archive ?? false,
                hideFromFrontpage: item.hide_from_frontpage ?? false,
            });
        } catch (e) {
            toast.error(t("CompoEditView.loadFailure"));
            console.error(e);
            goBack();
        } finally {
            loading.value = false;
        }
    }
});
</script>
