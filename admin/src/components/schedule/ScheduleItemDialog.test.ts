import { mount } from "@vue/test-utils";
import { describe, expect, it } from "vitest";
import { type RouteLocationRaw } from "vue-router";

import { VDialogStub, vuetify } from "@/test/helpers/component-stubs";
import { COMPO_FIELDS, type ScheduleItem, parseTime } from "@/utils/schedule";

import ScheduleItemDialog from "./ScheduleItemDialog.vue";

const item: ScheduleItem = {
    kind: "compo",
    id: 3,
    title: "Demo",
    active: true,
    fields: COMPO_FIELDS,
    times: [
        parseTime("2026-02-26T21:59:00Z"),
        parseTime("2026-02-27T10:00:00Z"),
        parseTime("2026-02-27T18:00:00Z"),
        null,
    ],
};

function mountComponent(
    options: {
        item?: ScheduleItem;
        savedTimes?: (number | null)[];
        editTo?: RouteLocationRaw | null;
    } = {}
) {
    return mount(ScheduleItemDialog, {
        props: {
            modelValue: true,
            item: options.item ?? item,
            savedTimes: options.savedTimes,
            editTo: options.editTo ?? null,
            fieldLabel: (i: ScheduleItem, index: number) => i.fields[index]!,
        },
        global: {
            plugins: [vuetify],
            stubs: { FontAwesomeIcon: true, VDialog: VDialogStub, RouterLink: true },
        },
    });
}

describe("ScheduleItemDialog", () => {
    it("shows the title, kind and every time of the item", () => {
        const wrapper = mountComponent();

        expect(wrapper.text()).toContain("Demo");
        expect(wrapper.text()).toContain("ScheduleView.kinds.compo");
        expect(wrapper.find("[data-test='time-compo_start']").text()).toContain("20:00");
        expect(wrapper.find("[data-test='time-voting_end']").text()).toContain("–");
    });

    it("shows the saved time of a time with unsaved changes", () => {
        const savedTimes = [...item.times];
        savedTimes[2] = parseTime("2026-02-27T16:00:00Z");

        const wrapper = mountComponent({ savedTimes });

        const saved = wrapper.findAll("[data-test='saved-time']");
        expect(saved).toHaveLength(1);
        expect(wrapper.find("[data-test='time-compo_start']").text()).toContain("20:00");
        expect(saved[0]!.text()).toContain("18:00");
    });

    it("marks an inactive item", () => {
        const wrapper = mountComponent({ item: { ...item, active: false } });

        expect(wrapper.find("[data-test='inactive']").exists()).toBe(true);
    });

    it("has no edit button without an edit page", () => {
        const wrapper = mountComponent();

        expect(wrapper.find("[data-test='edit']").exists()).toBe(false);
    });

    it("links to the edit page when there is one", () => {
        const editTo = { name: "compos-edit", params: { eventId: "1", id: 3 } };

        const wrapper = mountComponent({ editTo });

        const button = wrapper
            .findAllComponents({ name: "VBtn" })
            .find((b) => b.attributes("data-test") === "edit");
        expect(button?.props("to")).toEqual(editTo);
    });
});
