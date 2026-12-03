import { flushPromises, mount } from "@vue/test-utils";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ref } from "vue";

import * as api from "@instanssi/api";
import { type Compo, type Competition, type ProgramEvent, TransportError } from "@instanssi/api";
import ScheduleTimeline, { type ScheduleSection } from "@/components/schedule/ScheduleTimeline.vue";
import { vuetify } from "@/test/helpers/component-stubs";
import { createMockApiError } from "@/test/helpers/form-test-utils";
import { confirmDialogKey } from "@/symbols";
import { HOUR_MS, type ScheduleItem, parseTime } from "@/utils/schedule";

import ScheduleView from "./ScheduleView.vue";

const permissions = new Set<string>();
const routeGuards = vi.hoisted(() => ({
    leave: [] as (() => unknown)[],
    update: [] as (() => unknown)[],
}));

vi.mock("vue-router", () => ({
    useRouter: () => ({ push: vi.fn() }),
    onBeforeRouteLeave: (guard: () => unknown) => routeGuards.leave.push(guard),
    onBeforeRouteUpdate: (guard: () => unknown) => routeGuards.update.push(guard),
}));

const mockToast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }));

vi.mock("vue-toastification", () => ({ useToast: () => mockToast }));

const mockConfirm = vi.fn();
const mockSaveModal = vi.fn();

vi.mock("@/services/auth", () => ({
    useAuth: () => ({
        canView: (target: string) => permissions.has(`view_${target}`),
        canChange: (target: string) => permissions.has(`change_${target}`),
    }),
    PermissionTarget: {
        COMPO: "compo",
        COMPETITION: "competition",
        PROGRAMME_EVENT: "programmeevent",
    },
}));

const compo = {
    id: 3,
    name: "Demo",
    active: true,
    adding_end: "2026-02-26T21:59:00Z",
    editing_end: "2026-02-27T10:00:00Z",
    compo_start: "2026-02-27T18:00:00Z",
    voting_end: "2026-03-01T10:00:00Z",
} as Compo;

const competition = {
    id: 4,
    name: "Speedrun",
    active: false,
    participation_end: "2026-02-26T12:00:00Z",
    start: "2026-02-27T14:00:00Z",
    end: null,
} as Competition;

const programEvent = {
    id: 5,
    title: "Opening",
    active: true,
    start: "2026-02-27T13:00:00Z",
    end: "2026-02-27T13:30:00Z",
} as ProgramEvent;

function grantAll(): void {
    for (const target of ["compo", "competition", "programmeevent"]) {
        permissions.add(`view_${target}`);
        permissions.add(`change_${target}`);
    }
}

/** Mount the view; with `edit`, also switch it to edit mode. */
async function mountView(options: { edit?: boolean } = {}) {
    const wrapper = mount(ScheduleView, {
        props: { eventId: "1" },
        global: {
            plugins: [vuetify],
            stubs: {
                LayoutBase: { template: "<div><slot /></div>", props: ["breadcrumbs"] },
                FontAwesomeIcon: true,
                ScheduleSaveDialog: {
                    name: "ScheduleSaveDialog",
                    template: "<div />",
                    props: ["changes", "fieldLabel"],
                    methods: { modal: () => mockSaveModal() },
                },
                ScheduleItemDialog: {
                    name: "ScheduleItemDialog",
                    template: "<div />",
                    props: ["modelValue", "item", "savedTimes", "editTo", "fieldLabel"],
                },
            },
            provide: { [confirmDialogKey as symbol]: ref({ confirm: mockConfirm }) },
        },
    });
    await flushPromises();
    if (options.edit) {
        await wrapper.find("[data-test='edit']").trigger("click");
        await flushPromises();
    }
    return wrapper;
}

function sectionsOf(wrapper: Awaited<ReturnType<typeof mountView>>): ScheduleSection[] {
    return wrapper.findComponent(ScheduleTimeline).props("sections");
}

function itemOf(wrapper: Awaited<ReturnType<typeof mountView>>, kind: string): ScheduleItem {
    return sectionsOf(wrapper).find((s) => s.kind === kind)!.items[0]!;
}

type Wrapper = Awaited<ReturnType<typeof mountView>>;

function changesOf(wrapper: Wrapper) {
    return wrapper.findComponent({ name: "ScheduleSaveDialog" }).props("changes") as {
        item: ScheduleItem;
        fields: { field: string }[];
    }[];
}

async function clickSave(wrapper: Wrapper): Promise<void> {
    await wrapper.find("[data-test='save']").trigger("click");
    await flushPromises();
}

async function emitChange(
    wrapper: Awaited<ReturnType<typeof mountView>>,
    item: ScheduleItem,
    times: (number | null)[]
): Promise<void> {
    wrapper.findComponent(ScheduleTimeline).vm.$emit("change", item, times);
    await flushPromises();
}

describe("ScheduleView", () => {
    beforeEach(() => {
        vi.clearAllMocks();
        permissions.clear();
        routeGuards.leave.length = 0;
        routeGuards.update.length = 0;
        mockSaveModal.mockResolvedValue(true);
        mockConfirm.mockResolvedValue(true);
        // Fresh copies: the view writes changed times into the loaded objects
        vi.mocked(api.adminEventKompomaattiComposList).mockImplementation(
            async () => ({ data: { count: 1, results: [structuredClone(compo)] } }) as never
        );
        vi.mocked(api.adminEventKompomaattiCompetitionsList).mockImplementation(
            async () => ({ data: { count: 1, results: [structuredClone(competition)] } }) as never
        );
        vi.mocked(api.adminEventProgramEventsList).mockImplementation(
            async () => ({ data: { count: 1, results: [structuredClone(programEvent)] } }) as never
        );
    });

    describe("loading", () => {
        it("loads compos, competitions and program events of the event", async () => {
            // Arrange
            grantAll();

            // Act
            const wrapper = await mountView();

            // Assert
            const request = { path: { event_pk: 1 }, query: { limit: 1000 } };
            expect(api.adminEventKompomaattiComposList).toHaveBeenCalledWith(request);
            expect(api.adminEventKompomaattiCompetitionsList).toHaveBeenCalledWith(request);
            expect(api.adminEventProgramEventsList).toHaveBeenCalledWith(request);
            expect(sectionsOf(wrapper).map((s) => [s.kind, s.items.length, s.editable])).toEqual([
                ["compo", 1, false],
                ["competition", 1, false],
                ["program", 1, false],
            ]);
        });

        it("shows only the types the user can view, read-only without change permission", async () => {
            permissions.add("view_compo");
            permissions.add("view_programmeevent");
            permissions.add("change_programmeevent");

            const wrapper = await mountView({ edit: true });

            expect(api.adminEventKompomaattiCompetitionsList).not.toHaveBeenCalled();
            expect(sectionsOf(wrapper).map((s) => [s.kind, s.editable])).toEqual([
                ["compo", false],
                ["program", true],
            ]);
        });

        it("has no edit, save or undo buttons without change permissions", async () => {
            permissions.add("view_compo");

            const wrapper = await mountView();

            expect(wrapper.find("[data-test='edit']").exists()).toBe(false);
            expect(wrapper.find("[data-test='save']").exists()).toBe(false);
            expect(wrapper.find("[data-test='undo']").exists()).toBe(false);
        });

        it("shows only the latest event when loads finish out of order", async () => {
            // Arrange: the first load (event 1) finishes after the second one (event 2)
            grantAll();
            let finishFirst: () => void = () => {};
            vi.mocked(api.adminEventKompomaattiComposList)
                .mockImplementationOnce(
                    (() =>
                        new Promise((resolve) => {
                            finishFirst = () =>
                                resolve({
                                    data: { count: 1, results: [structuredClone(compo)] },
                                });
                        })) as never
                )
                .mockImplementationOnce(
                    async () =>
                        ({
                            data: { count: 1, results: [{ ...structuredClone(compo), id: 9 }] },
                        }) as never
                );
            const wrapper = mount(ScheduleView, {
                props: { eventId: "1" },
                global: {
                    plugins: [vuetify],
                    stubs: {
                        LayoutBase: { template: "<div><slot /></div>", props: ["breadcrumbs"] },
                        FontAwesomeIcon: true,
                        ScheduleSaveDialog: true,
                    },
                    provide: { [confirmDialogKey as symbol]: ref({ confirm: mockConfirm }) },
                },
            });

            // Act
            await wrapper.setProps({ eventId: "2" });
            await flushPromises();
            finishFirst();
            await flushPromises();

            // Assert
            expect(itemOf(wrapper, "compo").id).toBe(9);
        });

        it("drops the previous event's items and changes when loading fails", async () => {
            grantAll();
            vi.spyOn(console, "error").mockImplementation(() => {});
            const wrapper = await mountView();
            const item = itemOf(wrapper, "compo");
            await emitChange(
                wrapper,
                item,
                item.times.map((v) => v! + HOUR_MS)
            );
            vi.mocked(api.adminEventKompomaattiComposList).mockRejectedValueOnce(new Error("x"));

            await wrapper.setProps({ eventId: "2" });
            await flushPromises();

            expect(mockToast.error).toHaveBeenCalledWith("ScheduleView.loadFailure");
            expect(sectionsOf(wrapper).every((s) => s.items.length === 0)).toBe(true);
            expect(changesOf(wrapper)).toEqual([]);
        });

        it("hides inactive items when asked", async () => {
            grantAll();
            const wrapper = await mountView();

            await wrapper.findComponent({ name: "VSwitch" }).find("input").setValue(false);

            const competitionSection = sectionsOf(wrapper).find((s) => s.kind === "competition")!;
            expect(competitionSection.items).toEqual([]);
        });
    });

    describe("changing", () => {
        it("changes times on the page without saving", async () => {
            grantAll();
            const wrapper = await mountView({ edit: true });
            const item = itemOf(wrapper, "compo");
            const times = [...item.times];
            times[2] = parseTime("2026-02-27T19:00:00Z");

            await emitChange(wrapper, item, times);

            expect(itemOf(wrapper, "compo").times[2]).toBe(times[2]);
            expect(api.adminEventKompomaattiComposPartialUpdate).not.toHaveBeenCalled();
            expect(changesOf(wrapper).map((c) => c.fields.map((f) => f.field))).toEqual([
                ["compo_start"],
            ]);
            expect(wrapper.findComponent(ScheduleTimeline).props("changedKeys")).toEqual(
                new Set(["compo-3"])
            );
        });

        it("undoes changes one at a time", async () => {
            grantAll();
            const wrapper = await mountView({ edit: true });
            const original = [...itemOf(wrapper, "compo").times];
            const once = original.map((v) => v! + HOUR_MS);
            const twice = original.map((v) => v! + 2 * HOUR_MS);
            await emitChange(wrapper, itemOf(wrapper, "compo"), once);
            await emitChange(wrapper, itemOf(wrapper, "compo"), twice);

            await wrapper.find("[data-test='undo']").trigger("click");
            expect(itemOf(wrapper, "compo").times).toEqual(once);
            await wrapper.find("[data-test='undo']").trigger("click");

            expect(itemOf(wrapper, "compo").times).toEqual(original);
            expect(changesOf(wrapper)).toEqual([]);
            expect(wrapper.find("[data-test='undo']").attributes("disabled")).toBeDefined();
            expect(wrapper.find("[data-test='save']").attributes("disabled")).toBeDefined();
        });

        it("undoes with Ctrl+Z", async () => {
            grantAll();
            const wrapper = await mountView({ edit: true });
            const original = [...itemOf(wrapper, "program").times];
            await emitChange(wrapper, itemOf(wrapper, "program"), [
                original[0],
                original[1]! + HOUR_MS,
            ]);

            window.dispatchEvent(new KeyboardEvent("keydown", { key: "z", ctrlKey: true }));
            await flushPromises();

            expect(itemOf(wrapper, "program").times).toEqual(original);
            wrapper.unmount();
        });

        it("ignores Ctrl+Z while dragging", async () => {
            // Arrange
            grantAll();
            const wrapper = await mountView({ edit: true });
            const original = [...itemOf(wrapper, "program").times];
            const moved = [original[0], original[1]! + HOUR_MS];
            await emitChange(wrapper, itemOf(wrapper, "program"), moved);
            await wrapper
                .find(".schedule-segment.editable")
                .trigger("pointerdown", { button: 0, clientX: 100 });

            // Act
            window.dispatchEvent(new KeyboardEvent("keydown", { key: "z", ctrlKey: true }));
            await flushPromises();

            // Assert
            expect(itemOf(wrapper, "program").times).toEqual(moved);
            window.dispatchEvent(new PointerEvent("pointerup", { clientX: 100 }));
            wrapper.unmount();
        });
    });

    describe("saving", () => {
        it("saves all changes in one request after the list is confirmed", async () => {
            grantAll();
            const wrapper = await mountView({ edit: true });
            const compoItem = itemOf(wrapper, "compo");
            const compoTimes = [...compoItem.times];
            compoTimes[2] = parseTime("2026-02-27T19:00:00Z");
            await emitChange(wrapper, compoItem, compoTimes);
            const competitionItem = itemOf(wrapper, "competition");
            await emitChange(
                wrapper,
                competitionItem,
                competitionItem.times.map((v) => (v === null ? null : v + HOUR_MS))
            );
            const programItem = itemOf(wrapper, "program");
            await emitChange(wrapper, programItem, [
                programItem.times[0],
                programItem.times[1]! + HOUR_MS,
            ]);

            await clickSave(wrapper);

            expect(mockSaveModal).toHaveBeenCalled();
            expect(api.adminEventSchedulePartialUpdate).toHaveBeenCalledTimes(1);
            expect(api.adminEventSchedulePartialUpdate).toHaveBeenCalledWith({
                path: { event_pk: 1 },
                body: {
                    compos: [
                        {
                            id: 3,
                            compo_start: "2026-02-27T19:00:00Z",
                            expected: { compo_start: "2026-02-27T18:00:00Z" },
                        },
                    ],
                    competitions: [
                        {
                            id: 4,
                            participation_end: "2026-02-26T13:00:00Z",
                            start: "2026-02-27T15:00:00Z",
                            expected: {
                                participation_end: "2026-02-26T12:00:00Z",
                                start: "2026-02-27T14:00:00Z",
                            },
                        },
                    ],
                    program_events: [
                        {
                            id: 5,
                            end: "2026-02-27T14:30:00Z",
                            expected: { end: "2026-02-27T13:30:00Z" },
                        },
                    ],
                },
            });
            expect(api.adminEventKompomaattiComposPartialUpdate).not.toHaveBeenCalled();
            expect(changesOf(wrapper)).toEqual([]);
            expect(wrapper.find("[data-test='undo']").attributes("disabled")).toBeDefined();
        });

        it("sends the change from the saved times when an item was dragged twice", async () => {
            grantAll();
            const wrapper = await mountView({ edit: true });
            const original = [...itemOf(wrapper, "compo").times];
            await emitChange(
                wrapper,
                itemOf(wrapper, "compo"),
                original.map((v) => v! + HOUR_MS)
            );
            await emitChange(
                wrapper,
                itemOf(wrapper, "compo"),
                original.map((v, i) => (i === 3 ? v! + 2 * HOUR_MS : v! + HOUR_MS))
            );

            await clickSave(wrapper);

            expect(api.adminEventSchedulePartialUpdate).toHaveBeenCalledWith({
                path: { event_pk: 1 },
                body: {
                    compos: [
                        {
                            id: 3,
                            adding_end: "2026-02-26T22:59:00Z",
                            editing_end: "2026-02-27T11:00:00Z",
                            compo_start: "2026-02-27T19:00:00Z",
                            voting_end: "2026-03-01T12:00:00Z",
                            expected: {
                                adding_end: "2026-02-26T21:59:00Z",
                                editing_end: "2026-02-27T10:00:00Z",
                                compo_start: "2026-02-27T18:00:00Z",
                                voting_end: "2026-03-01T10:00:00Z",
                            },
                        },
                    ],
                },
            });
        });

        it("saves nothing when the list of changes is cancelled", async () => {
            grantAll();
            mockSaveModal.mockResolvedValue(false);
            const wrapper = await mountView({ edit: true });
            const item = itemOf(wrapper, "compo");
            await emitChange(
                wrapper,
                item,
                item.times.map((v) => v! + HOUR_MS)
            );

            await clickSave(wrapper);

            expect(api.adminEventSchedulePartialUpdate).not.toHaveBeenCalled();
            expect(changesOf(wrapper)).toHaveLength(1);
        });

        it("keeps every change unsaved when saving fails", async () => {
            grantAll();
            vi.mocked(api.adminEventSchedulePartialUpdate).mockRejectedValueOnce(new Error("fail"));
            vi.spyOn(console, "error").mockImplementation(() => {});
            const wrapper = await mountView({ edit: true });
            const compoItem = itemOf(wrapper, "compo");
            const moved = compoItem.times.map((v) => v! + HOUR_MS);
            await emitChange(wrapper, compoItem, moved);
            const programItem = itemOf(wrapper, "program");
            await emitChange(wrapper, programItem, [
                programItem.times[0],
                programItem.times[1]! + HOUR_MS,
            ]);

            await clickSave(wrapper);

            expect(changesOf(wrapper).map((c) => c.item.kind)).toEqual(["compo", "program"]);
            expect(itemOf(wrapper, "compo").times).toEqual(moved);
            // The changes can still be undone
            await wrapper.find("[data-test='undo']").trigger("click");
            await wrapper.find("[data-test='undo']").trigger("click");
            expect(changesOf(wrapper)).toEqual([]);
        });
    });

    describe("while saving", () => {
        it("locks the items and ignores undo until the save finishes", async () => {
            // Arrange
            grantAll();
            let finishSave: () => void = () => {};
            vi.mocked(api.adminEventSchedulePartialUpdate).mockImplementationOnce(
                (() => new Promise((resolve) => (finishSave = () => resolve({})))) as never
            );
            const wrapper = await mountView({ edit: true });
            const item = itemOf(wrapper, "compo");
            const moved = item.times.map((v) => v! + HOUR_MS);
            await emitChange(wrapper, item, moved);

            // Act
            await clickSave(wrapper);
            const editableWhileSaving = sectionsOf(wrapper).map((s) => s.editable);
            window.dispatchEvent(new KeyboardEvent("keydown", { key: "z", ctrlKey: true }));
            await flushPromises();
            const timesWhileSaving = itemOf(wrapper, "compo").times;
            finishSave();
            await flushPromises();

            // Assert
            expect(editableWhileSaving).toEqual([false, false, false]);
            expect(timesWhileSaving).toEqual(moved);
            expect(sectionsOf(wrapper).map((s) => s.editable)).toEqual([true, true, true]);
            expect(changesOf(wrapper)).toEqual([]);
            wrapper.unmount();
        });

        it("shows a generic error when the backend refuses the save", async () => {
            grantAll();
            vi.mocked(api.adminEventSchedulePartialUpdate).mockRejectedValueOnce(
                createMockApiError(400, { compos: ["Not found in this event: 3"] })
            );
            vi.spyOn(console, "error").mockImplementation(() => {});
            const wrapper = await mountView({ edit: true });
            const item = itemOf(wrapper, "compo");
            await emitChange(
                wrapper,
                item,
                item.times.map((v) => v! + HOUR_MS)
            );

            await clickSave(wrapper);

            expect(mockToast.error).toHaveBeenCalledWith("ScheduleView.saveFailure");
            expect(changesOf(wrapper)).toHaveLength(1);
        });

        it("rebases the changes on the server's times when someone else changed an item", async () => {
            // Arrange
            grantAll();
            vi.mocked(api.adminEventSchedulePartialUpdate).mockRejectedValueOnce(
                createMockApiError(409, {
                    conflicts: {
                        compos: [
                            {
                                ...compo,
                                compo_start: "2026-02-27T20:00:00Z",
                                voting_end: "2026-03-01T12:00:00Z",
                            },
                        ],
                        competitions: [],
                        program_events: [],
                    },
                })
            );
            vi.spyOn(console, "error").mockImplementation(() => {});
            const wrapper = await mountView({ edit: true });
            const item = itemOf(wrapper, "compo");
            const moved = [...item.times];
            moved[2] = parseTime("2026-02-27T19:00:00Z");
            await emitChange(wrapper, item, moved);

            // Act
            await clickSave(wrapper);

            // Assert: the user's time stays, the other time changed by someone else is taken
            expect(mockToast.error).toHaveBeenCalledWith("ScheduleView.saveConflict");
            expect(itemOf(wrapper, "compo").times).toEqual([
                parseTime(compo.adding_end),
                parseTime(compo.editing_end),
                parseTime("2026-02-27T19:00:00Z"),
                parseTime("2026-03-01T12:00:00Z"),
            ]);
            expect(changesOf(wrapper).map((c) => c.fields.map((f) => f.field))).toEqual([
                ["compo_start"],
            ]);
            expect(wrapper.find("[data-test='undo']").attributes("disabled")).toBeDefined();
            // Saving again sends the server's time as the expected one
            await clickSave(wrapper);
            expect(api.adminEventSchedulePartialUpdate).toHaveBeenLastCalledWith({
                path: { event_pk: 1 },
                body: {
                    compos: [
                        {
                            id: 3,
                            compo_start: "2026-02-27T19:00:00Z",
                            expected: { compo_start: "2026-02-27T20:00:00Z" },
                        },
                    ],
                },
            });
        });

        it("keeps the changes when a timed-out save did not go through", async () => {
            grantAll();
            vi.mocked(api.adminEventSchedulePartialUpdate).mockRejectedValueOnce(
                new TransportError("timeout", new Request("http://test.local/"), new Error("t"))
            );
            vi.spyOn(console, "error").mockImplementation(() => {});
            const wrapper = await mountView({ edit: true });
            const item = itemOf(wrapper, "compo");
            const moved = item.times.map((v) => v! + HOUR_MS);
            await emitChange(wrapper, item, moved);

            await clickSave(wrapper);

            expect(mockToast.error).toHaveBeenCalledWith("ScheduleView.saveTimeout");
            expect(changesOf(wrapper)).toHaveLength(1);
            expect(itemOf(wrapper, "compo").times).toEqual(moved);
        });

        it("takes a timed-out save that went through as saved, so undo cannot go behind it", async () => {
            // Arrange
            grantAll();
            vi.mocked(api.adminEventSchedulePartialUpdate).mockRejectedValueOnce(
                new TransportError("timeout", new Request("http://test.local/"), new Error("t"))
            );
            vi.spyOn(console, "error").mockImplementation(() => {});
            const wrapper = await mountView({ edit: true });
            const item = itemOf(wrapper, "compo");
            const moved = [...item.times];
            moved[2] = parseTime("2026-02-27T19:00:00Z");
            await emitChange(wrapper, item, moved);
            // The server did save the change
            vi.mocked(api.adminEventKompomaattiComposList).mockImplementation(
                async () =>
                    ({
                        data: {
                            count: 1,
                            results: [{ ...compo, compo_start: "2026-02-27T19:00:00Z" }],
                        },
                    }) as never
            );

            // Act
            await clickSave(wrapper);

            // Assert
            expect(mockToast.success).toHaveBeenCalledWith("ScheduleView.saveSuccess");
            expect(changesOf(wrapper)).toEqual([]);
            expect(itemOf(wrapper, "compo").times).toEqual(moved);
            expect(wrapper.find("[data-test='undo']").attributes("disabled")).toBeDefined();
        });

        it("asks to reload when a timed-out save cannot be checked", async () => {
            grantAll();
            vi.mocked(api.adminEventSchedulePartialUpdate).mockRejectedValueOnce(
                new TransportError("timeout", new Request("http://test.local/"), new Error("t"))
            );
            vi.spyOn(console, "error").mockImplementation(() => {});
            const wrapper = await mountView({ edit: true });
            const item = itemOf(wrapper, "compo");
            await emitChange(
                wrapper,
                item,
                item.times.map((v) => v! + HOUR_MS)
            );
            vi.mocked(api.adminEventKompomaattiComposList).mockRejectedValueOnce(new Error("down"));

            await clickSave(wrapper);

            expect(mockToast.error).toHaveBeenCalledWith("ScheduleView.saveTimeoutUnknown");
            expect(changesOf(wrapper)).toHaveLength(1);
        });
    });

    describe("view and edit modes", () => {
        function composReturn(overrides: Partial<Compo>): void {
            vi.mocked(api.adminEventKompomaattiComposList).mockImplementation(
                async () => ({ data: { count: 1, results: [{ ...compo, ...overrides }] } }) as never
            );
        }

        it("ignores changes while only viewing", async () => {
            grantAll();
            const wrapper = await mountView();
            const item = itemOf(wrapper, "compo");
            const original = [...item.times];

            await emitChange(
                wrapper,
                item,
                item.times.map((v) => v! + HOUR_MS)
            );

            expect(changesOf(wrapper)).toEqual([]);
            expect(itemOf(wrapper, "compo").times).toEqual(original);
        });

        it("starts editing from freshly loaded times", async () => {
            grantAll();
            const wrapper = await mountView();
            composReturn({ compo_start: "2026-02-27T19:00:00Z" });

            await wrapper.find("[data-test='edit']").trigger("click");
            await flushPromises();

            expect(api.adminEventKompomaattiComposList).toHaveBeenCalledTimes(2);
            expect(itemOf(wrapper, "compo").times[2]).toBe(parseTime("2026-02-27T19:00:00Z"));
            expect(sectionsOf(wrapper).map((s) => s.editable)).toEqual([true, true, true]);
            expect(wrapper.find("[data-test='edit']").exists()).toBe(false);
            expect(wrapper.find("[data-test='save']").exists()).toBe(true);
        });

        it("stops editing without asking when nothing has changed", async () => {
            grantAll();
            const wrapper = await mountView({ edit: true });

            await wrapper.find("[data-test='done']").trigger("click");
            await flushPromises();

            expect(mockConfirm).not.toHaveBeenCalled();
            expect(sectionsOf(wrapper).map((s) => s.editable)).toEqual([false, false, false]);
            expect(wrapper.find("[data-test='save']").exists()).toBe(false);
        });

        it("keeps editing when the user does not want to drop the changes", async () => {
            grantAll();
            mockConfirm.mockResolvedValue(false);
            const wrapper = await mountView({ edit: true });
            const item = itemOf(wrapper, "compo");
            await emitChange(
                wrapper,
                item,
                item.times.map((v) => v! + HOUR_MS)
            );

            await wrapper.find("[data-test='done']").trigger("click");
            await flushPromises();

            expect(mockConfirm).toHaveBeenCalledWith("ScheduleView.confirmDiscard");
            expect(changesOf(wrapper)).toHaveLength(1);
            expect(sectionsOf(wrapper).map((s) => s.editable)).toEqual([true, true, true]);
        });

        it("drops the changes when stopping editing, even if the refresh fails", async () => {
            // Arrange
            grantAll();
            const wrapper = await mountView({ edit: true });
            const item = itemOf(wrapper, "compo");
            const original = [...item.times];
            await emitChange(
                wrapper,
                item,
                item.times.map((v) => v! + HOUR_MS)
            );
            vi.mocked(api.adminEventKompomaattiComposList).mockRejectedValueOnce(new Error("down"));
            vi.spyOn(console, "error").mockImplementation(() => {});

            // Act
            await wrapper.find("[data-test='done']").trigger("click");
            await flushPromises();

            // Assert
            expect(changesOf(wrapper)).toEqual([]);
            expect(itemOf(wrapper, "compo").times).toEqual(original);
            expect(sectionsOf(wrapper).map((s) => s.editable)).toEqual([false, false, false]);
        });

        it("always starts in view mode, also when loading another event", async () => {
            grantAll();
            const wrapper = await mountView({ edit: true });

            await wrapper.setProps({ eventId: "2" });
            await flushPromises();

            expect(sectionsOf(wrapper).map((s) => s.editable)).toEqual([false, false, false]);
        });
    });

    describe("refreshing", () => {
        afterEach(() => {
            vi.useRealTimers();
        });

        function useFakeIntervals(): void {
            vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
        }

        it("refreshes every 10 s while viewing", async () => {
            // Arrange
            useFakeIntervals();
            grantAll();
            const wrapper = await mountView();
            vi.mocked(api.adminEventKompomaattiComposList).mockImplementation(
                async () =>
                    ({
                        data: {
                            count: 1,
                            results: [{ ...compo, compo_start: "2026-02-27T19:00:00Z" }],
                        },
                    }) as never
            );

            // Act
            vi.advanceTimersByTime(9_999);
            await flushPromises();
            const timesBefore = [...itemOf(wrapper, "compo").times];
            vi.advanceTimersByTime(1);
            await flushPromises();

            // Assert
            expect(timesBefore[2]).toBe(parseTime(compo.compo_start));
            expect(itemOf(wrapper, "compo").times[2]).toBe(parseTime("2026-02-27T19:00:00Z"));
            expect(wrapper.find("[data-test='view-help']").text()).toContain(
                "ScheduleView.updatedAt"
            );
            wrapper.unmount();
        });

        it("does not refresh while editing", async () => {
            useFakeIntervals();
            grantAll();
            const wrapper = await mountView({ edit: true });
            const calls = vi.mocked(api.adminEventKompomaattiComposList).mock.calls.length;

            vi.advanceTimersByTime(60_000);
            await flushPromises();

            expect(api.adminEventKompomaattiComposList).toHaveBeenCalledTimes(calls);
            wrapper.unmount();
        });

        it("refreshes at the chosen interval, or not at all", async () => {
            // Arrange
            useFakeIntervals();
            grantAll();
            const wrapper = await mountView();
            const select = wrapper
                .findAllComponents({ name: "VSelect" })
                .find((c) => c.attributes("data-test") === "refresh-interval")!;
            const calls = () => vi.mocked(api.adminEventKompomaattiComposList).mock.calls.length;
            const initial = calls();

            // Act
            select.vm.$emit("update:modelValue", 60);
            await flushPromises();
            vi.advanceTimersByTime(30_000);
            await flushPromises();
            const afterHalfMinute = calls();
            vi.advanceTimersByTime(30_000);
            await flushPromises();
            const afterMinute = calls();
            select.vm.$emit("update:modelValue", 0);
            await flushPromises();
            vi.advanceTimersByTime(600_000);
            await flushPromises();

            // Assert
            expect(afterHalfMinute).toBe(initial);
            expect(afterMinute).toBe(initial + 1);
            expect(calls()).toBe(afterMinute);
            wrapper.unmount();
        });

        it("tells about failing refreshes once", async () => {
            useFakeIntervals();
            grantAll();
            vi.spyOn(console, "error").mockImplementation(() => {});
            const wrapper = await mountView();
            vi.mocked(api.adminEventKompomaattiComposList).mockRejectedValue(new Error("down"));

            vi.advanceTimersByTime(10_000);
            await flushPromises();
            vi.advanceTimersByTime(10_000);
            await flushPromises();

            expect(mockToast.error).toHaveBeenCalledTimes(1);
            expect(mockToast.error).toHaveBeenCalledWith("ScheduleView.refreshFailure");
            // The items are kept
            expect(sectionsOf(wrapper)[0]!.items).toHaveLength(1);
            wrapper.unmount();
        });
    });

    describe("following the current time", () => {
        afterEach(() => {
            vi.useRealTimers();
        });

        function nowButton(wrapper: Wrapper) {
            return wrapper.find("[data-test='go-now']");
        }

        it("follows the current time during the party", async () => {
            vi.useFakeTimers({
                toFake: ["Date", "setInterval", "clearInterval"],
                now: new Date("2026-02-27T15:00:00Z"),
            });
            grantAll();

            const wrapper = await mountView();

            expect(nowButton(wrapper).attributes("aria-pressed")).toBe("true");
            wrapper.unmount();
        });

        it("does not follow the current time outside the party", async () => {
            vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-06-01T12:00:00Z") });
            grantAll();

            const wrapper = await mountView();

            expect(nowButton(wrapper).attributes("aria-pressed")).toBe("false");
        });

        it("stops following when the user scrolls, and follows again from Now", async () => {
            vi.useFakeTimers({
                toFake: ["Date", "setInterval", "clearInterval"],
                now: new Date("2026-02-27T15:00:00Z"),
            });
            grantAll();
            const wrapper = await mountView();

            wrapper.findComponent(ScheduleTimeline).vm.$emit("userScroll");
            await flushPromises();
            const afterScroll = nowButton(wrapper).attributes("aria-pressed");
            await nowButton(wrapper).trigger("click");

            expect(afterScroll).toBe("false");
            expect(nowButton(wrapper).attributes("aria-pressed")).toBe("true");
            wrapper.unmount();
        });

        it.each(["zoom-event", "zoom-fit"])("stops following on %s", async (button) => {
            vi.useFakeTimers({
                toFake: ["Date", "setInterval", "clearInterval"],
                now: new Date("2026-02-27T15:00:00Z"),
            });
            grantAll();
            const wrapper = await mountView();

            await wrapper.find(`[data-test='${button}']`).trigger("click");
            await flushPromises();

            expect(nowButton(wrapper).attributes("aria-pressed")).toBe("false");
            wrapper.unmount();
        });

        it("stops following when editing starts", async () => {
            vi.useFakeTimers({
                toFake: ["Date", "setInterval", "clearInterval"],
                now: new Date("2026-02-27T15:00:00Z"),
            });
            grantAll();

            const wrapper = await mountView({ edit: true });

            expect(nowButton(wrapper).attributes("aria-pressed")).toBe("false");
            wrapper.unmount();
        });
    });

    describe("opening an item", () => {
        async function openCompo(wrapper: Wrapper) {
            wrapper.findComponent(ScheduleTimeline).vm.$emit("open", itemOf(wrapper, "compo"));
            await flushPromises();
            return wrapper.findComponent({ name: "ScheduleItemDialog" });
        }

        it("shows the item's details with a link to its edit page", async () => {
            grantAll();
            const wrapper = await mountView();

            const dialog = await openCompo(wrapper);

            expect(dialog.props("modelValue")).toBe(true);
            expect(dialog.props("item")).toMatchObject({ kind: "compo", id: 3 });
            expect(dialog.props("editTo")).toEqual({
                name: "compos-edit",
                params: { eventId: "1", id: 3 },
            });
        });

        it("has no edit link for an item the user may only view", async () => {
            permissions.add("view_compo");
            const wrapper = await mountView();

            const dialog = await openCompo(wrapper);

            expect(dialog.props("modelValue")).toBe(true);
            expect(dialog.props("editTo")).toBeNull();
        });

        it("passes the saved times of an item with unsaved changes", async () => {
            grantAll();
            const wrapper = await mountView({ edit: true });
            const item = itemOf(wrapper, "compo");
            const saved = [...item.times];
            await emitChange(
                wrapper,
                item,
                item.times.map((v) => v! + HOUR_MS)
            );

            const dialog = await openCompo(wrapper);

            expect(dialog.props("savedTimes")).toEqual(saved);
        });
    });

    describe("leaving with unsaved changes", () => {
        it("leaves without asking when nothing has changed", async () => {
            grantAll();
            await mountView();

            const result = await routeGuards.leave[0]!();

            expect(mockConfirm).not.toHaveBeenCalled();
            expect(result).toBe(true);
        });

        it.each([
            ["leave", true],
            ["leave", false],
            ["update", true],
            ["update", false],
        ] as const)("asks before %s, and follows the answer %s", async (guard, answer) => {
            grantAll();
            mockConfirm.mockResolvedValue(answer);
            const wrapper = await mountView({ edit: true });
            const item = itemOf(wrapper, "compo");
            await emitChange(
                wrapper,
                item,
                item.times.map((v) => v! + HOUR_MS)
            );

            const result = await routeGuards[guard][0]!();

            expect(mockConfirm).toHaveBeenCalledWith("ScheduleView.confirmDiscard");
            expect(result).toBe(answer);
        });
    });
});
