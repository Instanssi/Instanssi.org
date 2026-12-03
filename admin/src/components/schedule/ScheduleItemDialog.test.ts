import { mount } from "@vue/test-utils";
import { describe, expect, it } from "vitest";
import { type RouteLocationRaw } from "vue-router";

import { VDialogStub, vuetify } from "@/test/helpers/component-stubs";
import { compoItem, t } from "@/test/helpers/schedule";
import { type ScheduleItem } from "@/utils/schedule/items";

import ScheduleItemDialog from "./ScheduleItemDialog.vue";

/** A compo without a voting end. */
const item: ScheduleItem = { ...compoItem(), times: [...compoItem().times.slice(0, 3), null] };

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
        // Times are formatted by vue-i18n, which the tests leave out
        expect(wrapper.find("[data-test='time-compo_start']").text()).toContain(
            String(item.times[2])
        );
        expect(wrapper.find("[data-test='time-voting_end']").text()).toContain("–");
    });

    it("shows the saved time of a time with unsaved changes", () => {
        const savedTimes = [...item.times];
        savedTimes[2] = t("2026-02-27T16:00:00Z");

        const wrapper = mountComponent({ savedTimes });

        const saved = wrapper.findAll("[data-test='saved-time']");
        expect(saved).toHaveLength(1);
        expect(wrapper.find("[data-test='time-compo_start']").text()).toContain(
            String(item.times[2])
        );
        expect(saved[0]!.text()).toContain(String(savedTimes[2]));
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
