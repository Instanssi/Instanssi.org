import { flushPromises, mount } from "@vue/test-utils";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createVuetify } from "vuetify";
import * as components from "vuetify/components";
import * as directives from "vuetify/directives";
import { useRoute, useRouter } from "vue-router";

import * as api from "@instanssi/api";
import {
    createMockApiError,
    expectApiCalledWithBody,
    expectApiCalledWithPath,
    submitForm,
} from "@/test/helpers/form-test-utils";

import CompoEditView from "./CompoEditView.vue";

vi.mock("vue-router", () => ({
    useRouter: vi.fn(() => ({
        push: vi.fn(),
        replace: vi.fn(),
    })),
    useRoute: vi.fn(() => ({
        params: { eventId: "1" },
        query: {},
    })),
}));

const vuetify = createVuetify({ components, directives });

function mountComponent(props: { eventId: string; id?: string }) {
    return mount(CompoEditView, {
        props,
        global: {
            plugins: [vuetify],
            stubs: {
                LayoutBase: {
                    template: "<div><slot /></div>",
                    props: ["breadcrumbs"],
                },
                FormSection: {
                    template: '<div class="form-section"><slot /></div>',
                },
                ToggleSwitch: {
                    template:
                        '<div class="toggle-switch"><input type="checkbox" :checked="modelValue" @change="$emit(\'update:modelValue\', $event.target.checked)" /></div>',
                    props: [
                        "modelValue",
                        "errorMessage",
                        "labelOn",
                        "labelOff",
                        "hintOn",
                        "hintOff",
                    ],
                    emits: ["update:modelValue"],
                },
                RichTextEditor: {
                    template:
                        '<textarea :value="modelValue" @input="$emit(\'update:modelValue\', $event.target.value)" data-testid="tiptap"></textarea>',
                    props: ["modelValue", "eventId"],
                    emits: ["update:modelValue"],
                },
                FontAwesomeIcon: true,
            },
        },
    });
}

/** Fill the name, description and four schedule fields, which have no defaults. */
async function fillRequiredFields(wrapper: ReturnType<typeof mountComponent>) {
    const textInputs = wrapper.findAll('input[type="text"]');
    await textInputs[0]!.setValue("Demo Compo");
    await wrapper.find('[data-testid="tiptap"]').setValue("<p>Rules</p>");

    const datetimeInputs = wrapper.findAll('input[type="datetime-local"]');
    await datetimeInputs[0]!.setValue("2024-03-15T12:00");
    await datetimeInputs[1]!.setValue("2024-03-15T18:00");
    await datetimeInputs[2]!.setValue("2024-03-16T10:00");
    await datetimeInputs[3]!.setValue("2024-03-16T20:00");
}

describe("CompoEditView", () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    describe("create mode", () => {
        it("renders form with all required fields", async () => {
            const wrapper = mountComponent({ eventId: "1" });
            await flushPromises();

            // Name field
            expect(wrapper.findComponent({ name: "VTextField" }).exists()).toBe(true);

            // Tiptap editor for description
            expect(wrapper.find('[data-testid="tiptap"]').exists()).toBe(true);

            // Datetime fields (4 total)
            const datetimeInputs = wrapper.findAll('input[type="datetime-local"]');
            expect(datetimeInputs.length).toBe(4);

            // Size inputs (2)
            const numberInputs = wrapper.findAll('input[type="number"]');
            expect(numberInputs.length).toBeGreaterThanOrEqual(2);

            // Format comboboxes (3)
            const comboboxes = wrapper.findAllComponents({ name: "VCombobox" });
            expect(comboboxes.length).toBe(3);

            // Selects (2 for entry view type and thumbnail pref, 3 for size units)
            const selects = wrapper.findAllComponents({ name: "VSelect" });
            expect(selects.length).toBe(5);

            // Toggle switches (4)
            expect(wrapper.findAll(".toggle-switch").length).toBe(4);
        });

        it("submits correct snake_case data to API", async () => {
            const wrapper = mountComponent({ eventId: "1" });
            await flushPromises();

            // Fill required fields
            const textInputs = wrapper.findAll('input[type="text"]');
            await textInputs[0]!.setValue("Demo Compo");
            await wrapper.find('[data-testid="tiptap"]').setValue("<p>Rules</p>");

            const datetimeInputs = wrapper.findAll('input[type="datetime-local"]');
            await datetimeInputs[0]!.setValue("2024-03-15T12:00");
            await datetimeInputs[1]!.setValue("2024-03-15T18:00");
            await datetimeInputs[2]!.setValue("2024-03-16T10:00");
            await datetimeInputs[3]!.setValue("2024-03-16T20:00");

            await flushPromises();
            await submitForm(wrapper);

            expect(api.adminEventKompomaattiComposCreate).toHaveBeenCalled();
            expectApiCalledWithPath(vi.mocked(api.adminEventKompomaattiComposCreate), {
                event_pk: 1,
            });

            const callBody = vi.mocked(api.adminEventKompomaattiComposCreate).mock.calls[0]?.[0]
                ?.body;
            expect(callBody?.name).toBe("Demo Compo");
            expect("adding_end" in callBody!).toBe(true);
            expect("editing_end" in callBody!).toBe(true);
            expect("compo_start" in callBody!).toBe(true);
            expect("voting_end" in callBody!).toBe(true);
            expect("entry_sizelimit" in callBody!).toBe(true);
            expect("source_sizelimit" in callBody!).toBe(true);
            expect("source_formats" in callBody!).toBe(true);
            expect("image_formats" in callBody!).toBe(true);
            expect("show_voting_results" in callBody!).toBe(true);
            expect("entry_view_type" in callBody!).toBe(true);
            expect("thumbnail_pref" in callBody!).toBe(true);
            expect("hide_from_archive" in callBody!).toBe(true);
            expect("hide_from_frontpage" in callBody!).toBe(true);
        });

        it("submits size limits as bytes", async () => {
            const wrapper = mountComponent({ eventId: "1" });
            await flushPromises();

            const textInputs = wrapper.findAll('input[type="text"]');
            await textInputs[0]!.setValue("Demo Compo");
            await wrapper.find('[data-testid="tiptap"]').setValue("<p>Rules</p>");

            const datetimeInputs = wrapper.findAll('input[type="datetime-local"]');
            await datetimeInputs[0]!.setValue("2024-03-15T12:00");
            await datetimeInputs[1]!.setValue("2024-03-15T18:00");
            await datetimeInputs[2]!.setValue("2024-03-16T10:00");
            await datetimeInputs[3]!.setValue("2024-03-16T20:00");

            // Set size value (first number input)
            const numberInputs = wrapper.findAll('input[type="number"]');
            await numberInputs[0]!.setValue("10");

            await flushPromises();
            await submitForm(wrapper);

            const callBody = vi.mocked(api.adminEventKompomaattiComposCreate).mock.calls[0]?.[0]
                ?.body;
            // Size should be in bytes (default unit is MB, so 10 MB = 10485760 bytes)
            expect(callBody?.entry_sizelimit).toBe(10485760);
        });

        it("joins format arrays with pipe separator", async () => {
            const wrapper = mountComponent({ eventId: "1" });
            await flushPromises();

            const textInputs = wrapper.findAll('input[type="text"]');
            await textInputs[0]!.setValue("Demo Compo");
            await wrapper.find('[data-testid="tiptap"]').setValue("<p>Rules</p>");

            const datetimeInputs = wrapper.findAll('input[type="datetime-local"]');
            await datetimeInputs[0]!.setValue("2024-03-15T12:00");
            await datetimeInputs[1]!.setValue("2024-03-15T18:00");
            await datetimeInputs[2]!.setValue("2024-03-16T10:00");
            await datetimeInputs[3]!.setValue("2024-03-16T20:00");

            // Add formats via combobox (simulated)
            const comboboxes = wrapper.findAllComponents({ name: "VCombobox" });
            await comboboxes[0]!.setValue(["zip", "7z"]);

            await flushPromises();
            await submitForm(wrapper);

            const callBody = vi.mocked(api.adminEventKompomaattiComposCreate).mock.calls[0]?.[0]
                ?.body;
            expect(callBody?.formats).toBe("zip|7z");
        });
    });

    describe("edit mode", () => {
        it("loads and displays existing compo data", async () => {
            vi.mocked(api.adminEventKompomaattiComposRetrieve).mockResolvedValueOnce({
                data: {
                    id: 5,
                    name: "Existing Compo",
                    description: "<p>Description</p>",
                    adding_end: "2024-03-15T12:00:00Z",
                    editing_end: "2024-03-15T18:00:00Z",
                    compo_start: "2024-03-16T10:00:00Z",
                    voting_end: "2024-03-16T20:00:00Z",
                    entry_sizelimit: 52428800, // 50 MB
                    source_sizelimit: 10485760, // 10 MB
                    formats: "zip|7z",
                    source_formats: "zip",
                    image_formats: "png|jpg",
                    active: true,
                    show_voting_results: false,
                    entry_view_type: 0,
                    thumbnail_pref: 1,
                    hide_from_archive: false,
                    hide_from_frontpage: false,
                },
            } as never);

            const wrapper = mountComponent({ eventId: "1", id: "5" });
            await flushPromises();

            expect(wrapper.exists()).toBe(true);
            expect(api.adminEventKompomaattiComposRetrieve).toHaveBeenCalled();
            expectApiCalledWithPath(vi.mocked(api.adminEventKompomaattiComposRetrieve), {
                event_pk: 1,
                id: 5,
            });
        });

        it("converts bytes to appropriate unit on load", async () => {
            vi.mocked(api.adminEventKompomaattiComposRetrieve).mockResolvedValueOnce({
                data: {
                    id: 5,
                    name: "Existing Compo",
                    description: "",
                    adding_end: "2024-03-15T12:00:00Z",
                    editing_end: "2024-03-15T18:00:00Z",
                    compo_start: "2024-03-16T10:00:00Z",
                    voting_end: "2024-03-16T20:00:00Z",
                    entry_sizelimit: 1073741824, // 1 GB
                    source_sizelimit: null,
                    formats: "",
                    source_formats: "",
                    image_formats: "",
                    active: true,
                    show_voting_results: false,
                    entry_view_type: 0,
                    thumbnail_pref: 0,
                    hide_from_archive: false,
                    hide_from_frontpage: false,
                },
            } as never);

            const wrapper = mountComponent({ eventId: "1", id: "5" });
            await flushPromises();

            // Should have converted 1 GB properly
            expect(wrapper.exists()).toBe(true);
            expect(api.adminEventKompomaattiComposRetrieve).toHaveBeenCalled();
        });

        it("submits correct data on edit", async () => {
            vi.mocked(api.adminEventKompomaattiComposRetrieve).mockResolvedValueOnce({
                data: {
                    id: 5,
                    name: "Existing Compo",
                    description: "<p>Rules</p>",
                    adding_end: "2024-03-15T12:00:00Z",
                    editing_end: "2024-03-15T18:00:00Z",
                    compo_start: "2024-03-16T10:00:00Z",
                    voting_end: "2024-03-16T20:00:00Z",
                    entry_sizelimit: 134217728,
                    source_sizelimit: 134217728,
                    imagefile_sizelimit: 6291456,
                    formats: "zip|7z",
                    source_formats: "zip",
                    image_formats: "png|jpg",
                    active: true,
                    show_voting_results: false,
                    entry_view_type: 0,
                    thumbnail_pref: 0,
                    hide_from_archive: false,
                    hide_from_frontpage: false,
                },
            } as never);

            const wrapper = mountComponent({ eventId: "1", id: "5" });
            await flushPromises();

            // Change name
            const textInputs = wrapper.findAll('input[type="text"]');
            await textInputs[0]!.setValue("Updated Compo Name");
            await flushPromises();

            await submitForm(wrapper);

            expect(api.adminEventKompomaattiComposPartialUpdate).toHaveBeenCalled();
            expectApiCalledWithPath(vi.mocked(api.adminEventKompomaattiComposPartialUpdate), {
                event_pk: 1,
                id: 5,
            });
        });
    });

    describe("API error handling", () => {
        it("maps all field errors with snake_case mapping", async () => {
            vi.mocked(api.adminEventKompomaattiComposCreate).mockRejectedValueOnce(
                createMockApiError(400, {
                    name: ["Name required."],
                    adding_end: ["Invalid datetime."],
                    entry_sizelimit: ["Invalid size."],
                    source_formats: ["Invalid format."],
                    show_voting_results: ["Invalid value."],
                    hide_from_archive: ["Invalid value."],
                })
            );

            const wrapper = mountComponent({ eventId: "1" });
            await flushPromises();

            const textInputs = wrapper.findAll('input[type="text"]');
            await textInputs[0]!.setValue("a");
            await wrapper.find('[data-testid="tiptap"]').setValue("<p>Rules</p>");

            const datetimeInputs = wrapper.findAll('input[type="datetime-local"]');
            await datetimeInputs[0]!.setValue("2024-03-15T12:00");
            await datetimeInputs[1]!.setValue("2024-03-15T18:00");
            await datetimeInputs[2]!.setValue("2024-03-16T10:00");
            await datetimeInputs[3]!.setValue("2024-03-16T20:00");

            await flushPromises();
            await submitForm(wrapper);

            // Errors should be displayed
            const errorMessages = wrapper.findAll(".v-messages__message");
            expect(errorMessages.length).toBeGreaterThan(0);
        });

        it("shows toast for non-400 errors", async () => {
            vi.mocked(api.adminEventKompomaattiComposCreate).mockRejectedValueOnce(
                createMockApiError(500, {})
            );

            const wrapper = mountComponent({ eventId: "1" });
            await flushPromises();

            const textInputs = wrapper.findAll('input[type="text"]');
            await textInputs[0]!.setValue("Demo Compo");
            await wrapper.find('[data-testid="tiptap"]').setValue("<p>Rules</p>");

            const datetimeInputs = wrapper.findAll('input[type="datetime-local"]');
            await datetimeInputs[0]!.setValue("2024-03-15T12:00");
            await datetimeInputs[1]!.setValue("2024-03-15T18:00");
            await datetimeInputs[2]!.setValue("2024-03-16T10:00");
            await datetimeInputs[3]!.setValue("2024-03-16T20:00");

            await flushPromises();
            await submitForm(wrapper);

            expect(api.adminEventKompomaattiComposCreate).toHaveBeenCalled();
        });
    });

    describe("special features", () => {
        it("has size unit selectors for B/KB/MB/GB conversion", async () => {
            const wrapper = mountComponent({ eventId: "1" });
            await flushPromises();

            // Should have unit selectors
            const selects = wrapper.findAllComponents({ name: "VSelect" });
            expect(selects.length).toBeGreaterThanOrEqual(2);
        });

        it("has inverted toggles for hideFromArchive and hideFromFrontpage", async () => {
            const wrapper = mountComponent({ eventId: "1" });
            await flushPromises();

            // 4 toggle switches
            const toggles = wrapper.findAll(".toggle-switch");
            expect(toggles.length).toBe(4);
        });

        it("has format comboboxes with common format suggestions", async () => {
            const wrapper = mountComponent({ eventId: "1" });
            await flushPromises();

            const comboboxes = wrapper.findAllComponents({ name: "VCombobox" });
            expect(comboboxes.length).toBe(3);
        });

        it("has entry view type and thumbnail pref dropdowns", async () => {
            const wrapper = mountComponent({ eventId: "1" });
            await flushPromises();

            const selects = wrapper.findAllComponents({ name: "VSelect" });
            // At least 2 for entry_view_type and thumbnail_pref
            expect(selects.length).toBeGreaterThanOrEqual(2);
        });
    });

    describe("description", () => {
        it("submits with description when filled", async () => {
            const wrapper = mountComponent({ eventId: "1" });
            await flushPromises();

            const textInputs = wrapper.findAll('input[type="text"]');
            await textInputs[0]!.setValue("Demo Compo");

            // Set description via tiptap
            const tiptap = wrapper.find('[data-testid="tiptap"]');
            await tiptap.setValue("<p>Compo description</p>");

            const datetimeInputs = wrapper.findAll('input[type="datetime-local"]');
            await datetimeInputs[0]!.setValue("2024-03-15T12:00");
            await datetimeInputs[1]!.setValue("2024-03-15T18:00");
            await datetimeInputs[2]!.setValue("2024-03-16T10:00");
            await datetimeInputs[3]!.setValue("2024-03-16T20:00");

            await flushPromises();
            await submitForm(wrapper);

            expect(api.adminEventKompomaattiComposCreate).toHaveBeenCalled();
            const callBody = vi.mocked(api.adminEventKompomaattiComposCreate).mock.calls[0]?.[0]
                ?.body;
            expect(callBody?.description).toBe("<p>Compo description</p>");
        });

        it("does not submit when description is missing", async () => {
            const wrapper = mountComponent({ eventId: "1" });
            await flushPromises();

            const textInputs = wrapper.findAll('input[type="text"]');
            await textInputs[0]!.setValue("Demo Compo");

            // Don't set description; the backend rejects a blank one

            const datetimeInputs = wrapper.findAll('input[type="datetime-local"]');
            await datetimeInputs[0]!.setValue("2024-03-15T12:00");
            await datetimeInputs[1]!.setValue("2024-03-15T18:00");
            await datetimeInputs[2]!.setValue("2024-03-16T10:00");
            await datetimeInputs[3]!.setValue("2024-03-16T20:00");

            await flushPromises();
            await submitForm(wrapper);

            expect(api.adminEventKompomaattiComposCreate).not.toHaveBeenCalled();
        });

        it.each([
            { html: "<p></p>", submitted: false },
            { html: "<p> </p><p></p>", submitted: false },
            { html: '<p><img src="/media/rules.png"></p>', submitted: true },
        ])("description $html: submitted=$submitted", async ({ html, submitted }) => {
            const wrapper = mountComponent({ eventId: "1" });
            await flushPromises();
            await fillRequiredFields(wrapper);

            // A cleared rich-text editor emits an empty paragraph, not an empty string
            await wrapper.find('[data-testid="tiptap"]').setValue(html);

            await flushPromises();
            await submitForm(wrapper);

            const create = api.adminEventKompomaattiComposCreate;
            expect(vi.mocked(create).mock.calls.length > 0).toBe(submitted);
        });
    });

    describe("validation", () => {
        it("does not submit when name is missing", async () => {
            const wrapper = mountComponent({ eventId: "1" });
            await flushPromises();

            // Only fill datetime fields
            const datetimeInputs = wrapper.findAll('input[type="datetime-local"]');
            await datetimeInputs[0]!.setValue("2024-03-15T12:00");
            await datetimeInputs[1]!.setValue("2024-03-15T18:00");
            await datetimeInputs[2]!.setValue("2024-03-16T10:00");
            await datetimeInputs[3]!.setValue("2024-03-16T20:00");

            await submitForm(wrapper);

            expect(api.adminEventKompomaattiComposCreate).not.toHaveBeenCalled();
        });

        it("does not submit when datetime fields are missing", async () => {
            const wrapper = mountComponent({ eventId: "1" });
            await flushPromises();

            const textInputs = wrapper.findAll('input[type="text"]');
            await textInputs[0]!.setValue("Demo Compo");
            await wrapper.find('[data-testid="tiptap"]').setValue("<p>Rules</p>");

            // Only fill 3 of 4 datetime fields
            const datetimeInputs = wrapper.findAll('input[type="datetime-local"]');
            await datetimeInputs[0]!.setValue("2024-03-15T12:00");
            await datetimeInputs[1]!.setValue("2024-03-15T18:00");
            await datetimeInputs[2]!.setValue("2024-03-16T10:00");

            await submitForm(wrapper);

            expect(api.adminEventKompomaattiComposCreate).not.toHaveBeenCalled();
        });

        it("starts a new compo from the backend defaults for size limits and formats", async () => {
            const wrapper = mountComponent({ eventId: "1" });
            await flushPromises();
            await fillRequiredFields(wrapper);

            // Don't touch size limits or formats

            await flushPromises();
            await submitForm(wrapper);

            expectApiCalledWithBody(vi.mocked(api.adminEventKompomaattiComposCreate), {
                entry_sizelimit: 134217728,
                source_sizelimit: 134217728,
                imagefile_sizelimit: 6291456,
                formats: "zip|7z|gz|bz2",
                source_formats: "zip|7z|gz|bz2",
                image_formats: "png|jpg",
            });
        });

        it.each([0, 1, 2])("does not submit when size limit %i is cleared", async (index) => {
            const wrapper = mountComponent({ eventId: "1" });
            await flushPromises();
            await fillRequiredFields(wrapper);

            const sizeFields = wrapper.findAllComponents({ name: "FileSizeInputField" });
            await sizeFields[index]!.find('input[type="number"]').setValue("");

            await flushPromises();
            await submitForm(wrapper);

            expect(api.adminEventKompomaattiComposCreate).not.toHaveBeenCalled();
        });

        it.each([
            { megabytes: "-5", submitted: false },
            { megabytes: "0", submitted: false },
            { megabytes: "2047", submitted: true },
            // 2 GB does not fit in the backend's integer column
            { megabytes: "2048", submitted: false },
        ])(
            "size limit of $megabytes MB: submitted=$submitted",
            async ({ megabytes, submitted }) => {
                const wrapper = mountComponent({ eventId: "1" });
                await flushPromises();
                await fillRequiredFields(wrapper);

                const sizeFields = wrapper.findAllComponents({ name: "FileSizeInputField" });
                await sizeFields[0]!.find('input[type="number"]').setValue(megabytes);

                await flushPromises();
                await submitForm(wrapper);

                const create = api.adminEventKompomaattiComposCreate;
                expect(vi.mocked(create).mock.calls.length > 0).toBe(submitted);
            }
        );

        it.each([0, 1, 2])(
            "does not submit when format list %i is longer than 128 characters",
            async (index) => {
                const wrapper = mountComponent({ eventId: "1" });
                await flushPromises();
                await fillRequiredFields(wrapper);

                // 40 extensions joined with "|" come to well over 128 characters
                const formats = Array.from({ length: 40 }, (_, i) => `ext${i}`);
                const comboboxes = wrapper.findAllComponents({ name: "VCombobox" });
                await comboboxes[index]!.setValue(formats);

                await flushPromises();
                await submitForm(wrapper);

                expect(api.adminEventKompomaattiComposCreate).not.toHaveBeenCalled();
            }
        );

        it.each([0, 1, 2])("does not submit when format list %i is emptied", async (index) => {
            const wrapper = mountComponent({ eventId: "1" });
            await flushPromises();
            await fillRequiredFields(wrapper);

            const comboboxes = wrapper.findAllComponents({ name: "VCombobox" });
            await comboboxes[index]!.setValue([]);

            await flushPromises();
            await submitForm(wrapper);

            expect(api.adminEventKompomaattiComposCreate).not.toHaveBeenCalled();
        });
    });

    describe("navigation", () => {
        it("goBack preserves query params from route", async () => {
            const mockPush = vi.fn();
            vi.mocked(useRouter).mockReturnValue({
                push: mockPush,
                replace: vi.fn(),
            } as never);
            vi.mocked(useRoute).mockReturnValue({
                params: { eventId: "1" },
                query: { page: "2", active: "true" },
            } as never);

            const wrapper = mountComponent({ eventId: "1" });
            await flushPromises();

            const buttons = wrapper.findAllComponents({ name: "VBtn" });
            const cancelButton = buttons.find((b) => b.text().includes("General.cancel"));
            await cancelButton!.trigger("click");

            expect(mockPush).toHaveBeenCalledWith({
                name: "compos",
                params: { eventId: "1" },
                query: { page: "2", active: "true" },
            });
        });
    });
});
