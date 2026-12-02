import { type VueWrapper, flushPromises, mount } from "@vue/test-utils";
import { beforeEach, describe, expect, it, vi } from "vitest";

import DateTimeCell from "@/components/table/DateTimeCell.vue";
import { VDialogStub, vuetify } from "@/test/helpers/component-stubs";
import { shiftWallClock } from "@/utils/datetime";

import ImportFromEventDialog, { type ImportSourceItem } from "./ImportFromEventDialog.vue";

const mockEvents = vi.hoisted(() => ({
    list: [] as { id: number; name: string; date: string }[],
}));

vi.mock("@/services/events", () => ({
    useEvents: () => ({
        getEvents: () => mockEvents.list,
        getEventById: (id: number) => mockEvents.list.find((e) => e.id === id) ?? null,
    }),
}));

const toastError = vi.hoisted(() => vi.fn());
vi.mock("vue-toastification", () => ({
    useToast: () => ({ success: vi.fn(), error: toastError }),
}));

const TARGET_EVENT = { id: 1, name: "Instanssi 2026", date: "2026-02-26" };
const LAST_YEAR = { id: 2, name: "Instanssi 2025", date: "2025-02-27" };
const TWO_YEARS_AGO = { id: 3, name: "Instanssi 2024", date: "2024-02-29" };
const NEXT_YEAR = { id: 4, name: "Instanssi 2027", date: "2027-02-25" };

const ITEMS_BY_EVENT: Record<number, ImportSourceItem[]> = {
    1: [{ id: 100, name: "Demo ", adding_end: "2026-02-26T16:00:00Z" }],
    // 2025-02-27 18:00 Helsinki time
    2: [
        { id: 20, name: "demo", adding_end: "2025-02-27T16:00:00Z" },
        { id: 21, name: "Music", adding_end: "2025-02-27T16:00:00Z" },
        { id: 22, name: "Graphics", adding_end: null },
    ],
    3: [{ id: 30, name: "Wild", adding_end: "2024-02-29T16:00:00Z" }],
};

const loadItems = vi.fn((eventId: number) => Promise.resolve(ITEMS_BY_EVENT[eventId] ?? []));
const importItems = vi.fn((_source: number, ids: number[], _hours: number) =>
    Promise.resolve(ids.length)
);

function mountDialog(
    props: {
        timeOffset?: boolean;
        duplicateKey?: (item: ImportSourceItem, timeOffsetHours: number) => string;
    } = {}
) {
    return mount(ImportFromEventDialog, {
        props: {
            eventId: TARGET_EVENT.id,
            title: "Import compos",
            note: "Entries are not copied.",
            columns: [{ key: "adding_end", title: "Entry deadline", datetime: true }],
            timeOffset: true,
            loadItems,
            importItems,
            ...props,
        },
        global: {
            plugins: [vuetify],
            stubs: { FontAwesomeIcon: true, VDialog: VDialogStub },
        },
    });
}

type Wrapper = VueWrapper<InstanceType<typeof ImportFromEventDialog>>;

async function openDialog(wrapper: Wrapper) {
    void wrapper.vm.open();
    await flushPromises();
}

function findButton(wrapper: Wrapper, text: string) {
    return wrapper.findAllComponents({ name: "VBtn" }).find((b) => b.text().includes(text))!;
}

async function clickImport(wrapper: Wrapper) {
    await findButton(wrapper, "ImportFromEventDialog.import").trigger("click");
    await flushPromises();
}

function offsetInputs(wrapper: Wrapper) {
    return wrapper.findAll("input[type='number']");
}

describe("ImportFromEventDialog", () => {
    beforeEach(() => {
        mockEvents.list = [TARGET_EVENT, NEXT_YEAR, LAST_YEAR, TWO_YEARS_AGO];
        loadItems.mockClear();
        importItems.mockClear();
        toastError.mockClear();
    });

    it("preselects the latest earlier event and suggests a whole-week offset", async () => {
        const wrapper = mountDialog();
        await openDialog(wrapper);

        expect(loadItems).toHaveBeenCalledWith(TARGET_EVENT.id);
        expect(loadItems).toHaveBeenCalledWith(LAST_YEAR.id);
        const select = wrapper.findComponent({ name: "VSelect" });
        expect(select.props("modelValue")).toBe(LAST_YEAR.id);
        const [days, hours] = offsetInputs(wrapper);
        expect((days!.element as HTMLInputElement).value).toBe("364");
        expect((hours!.element as HTMLInputElement).value).toBe("0");
        expect(wrapper.text()).toContain("Entries are not copied.");
    });

    it("marks items whose name already exists and leaves them unselected", async () => {
        const wrapper = mountDialog();
        await openDialog(wrapper);

        const rows = wrapper.findAll("tbody tr");
        expect(rows).toHaveLength(3);
        expect(rows[0]!.text()).toContain("ImportFromEventDialog.alreadyExists");
        expect(rows[1]!.text()).not.toContain("ImportFromEventDialog.alreadyExists");

        await clickImport(wrapper);
        expect(importItems).toHaveBeenCalledWith(LAST_YEAR.id, [21, 22], 364 * 24);
    });

    it("matches duplicates with the given key, using the moved times", async () => {
        const wrapper = mountDialog({
            duplicateKey: (item, hours) =>
                `${item.name.trim().toLowerCase()} ${item.adding_end ? shiftWallClock(item.adding_end as string, hours) : ""}`,
        });
        await openDialog(wrapper);

        // "demo" moved by 364 days lands on the same time as the existing "Demo "
        const rows = () => wrapper.findAll("tbody tr");
        expect(rows()[0]!.text()).toContain("ImportFromEventDialog.alreadyExists");

        // A week later it is a different item
        await offsetInputs(wrapper)[0]!.setValue(371);
        expect(rows()[0]!.text()).not.toContain("ImportFromEventDialog.alreadyExists");
    });

    it("shows the moved times with the original time below", async () => {
        const wrapper = mountDialog();
        await openDialog(wrapper);

        const values = wrapper.findAllComponents(DateTimeCell).map((c) => c.props("value"));
        // 2025-02-27 18:00 EET + 364 days = 2026-02-26 18:00 EET
        expect(values).toContain("2026-02-26T16:00:00Z");
        expect(values).toContain("2025-02-27T16:00:00Z");
    });

    it("adds the hours to the offset", async () => {
        const wrapper = mountDialog();
        await openDialog(wrapper);

        await offsetInputs(wrapper)[0]!.setValue("7");
        await offsetInputs(wrapper)[1]!.setValue("-2");
        await clickImport(wrapper);

        expect(importItems).toHaveBeenCalledWith(LAST_YEAR.id, [21, 22], 7 * 24 - 2);
    });

    it("treats a cleared offset field as zero", async () => {
        const wrapper = mountDialog();
        await openDialog(wrapper);

        await offsetInputs(wrapper)[0]!.setValue("");
        await clickImport(wrapper);

        expect(importItems).toHaveBeenCalledWith(LAST_YEAR.id, [21, 22], 0);
    });

    it("reloads items and the suggested offset when the source event changes", async () => {
        const wrapper = mountDialog();
        await openDialog(wrapper);

        wrapper.findComponent({ name: "VSelect" }).vm.$emit("update:modelValue", TWO_YEARS_AGO.id);
        await flushPromises();

        expect(loadItems).toHaveBeenLastCalledWith(TWO_YEARS_AGO.id);
        expect((offsetInputs(wrapper)[0]!.element as HTMLInputElement).value).toBe("728");
        await clickImport(wrapper);
        expect(importItems).toHaveBeenCalledWith(TWO_YEARS_AGO.id, [30], 728 * 24);
    });

    it("imports only the selected items", async () => {
        const wrapper = mountDialog();
        await openDialog(wrapper);

        wrapper.findComponent({ name: "VDataTable" }).vm.$emit("update:modelValue", [20]);
        await flushPromises();
        await clickImport(wrapper);

        expect(importItems).toHaveBeenCalledWith(LAST_YEAR.id, [20], 364 * 24);
    });

    it("emits the number of imported items and closes", async () => {
        const wrapper = mountDialog();
        await openDialog(wrapper);

        await clickImport(wrapper);

        expect(wrapper.emitted("imported")).toEqual([[2]]);
        expect(wrapper.find(".v-dialog-stub").attributes("data-model-value")).toBe("false");
    });

    it("shows an error and stays open when the import fails", async () => {
        importItems.mockRejectedValueOnce(new Error("boom"));
        const wrapper = mountDialog();
        await openDialog(wrapper);

        await clickImport(wrapper);

        expect(toastError).toHaveBeenCalledWith("ImportFromEventDialog.importFailure");
        expect(wrapper.emitted("imported")).toBeUndefined();
        expect(wrapper.find(".v-dialog-stub").attributes("data-model-value")).toBe("true");
    });

    it("disables importing when nothing is selected", async () => {
        const wrapper = mountDialog();
        await openDialog(wrapper);

        wrapper.findComponent({ name: "VDataTable" }).vm.$emit("update:modelValue", []);
        await flushPromises();

        expect(findButton(wrapper, "ImportFromEventDialog.import").props("disabled")).toBe(true);
    });

    it("hides the offset fields and sends no offset without timeOffset", async () => {
        const wrapper = mountDialog({ timeOffset: false });
        await openDialog(wrapper);

        expect(offsetInputs(wrapper)).toHaveLength(0);
        await clickImport(wrapper);
        expect(importItems).toHaveBeenCalledWith(LAST_YEAR.id, [21, 22], 0);
    });

    it("tells when there are no other events", async () => {
        mockEvents.list = [TARGET_EVENT];
        const wrapper = mountDialog();
        await openDialog(wrapper);

        expect(wrapper.text()).toContain("ImportFromEventDialog.noOtherEvents");
        expect(loadItems.mock.calls).toEqual([[TARGET_EVENT.id]]);
        expect(findButton(wrapper, "ImportFromEventDialog.import").props("disabled")).toBe(true);
    });
});
