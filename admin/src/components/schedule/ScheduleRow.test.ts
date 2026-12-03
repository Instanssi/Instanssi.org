import { mount } from "@vue/test-utils";
import { describe, expect, it } from "vitest";

import { vuetify } from "@/test/helpers/component-stubs";
import { HOUR_MS, type ScheduleItem } from "@/utils/schedule";

import ScheduleRow from "./ScheduleRow.vue";

const START = Date.parse("2026-02-26T22:00:00Z"); // Feb 27 00:00 in Helsinki
const PX_PER_HOUR = 60;

function program(end: number | null = START + 3 * HOUR_MS): ScheduleItem {
    return {
        kind: "program",
        id: 5,
        title: "Opening",
        active: true,
        fields: ["start", "end"],
        times: [START + 2 * HOUR_MS, end],
    };
}

function mountRow(
    options: { item?: ScheduleItem; times?: (number | null)[]; editable?: boolean } = {}
) {
    const item = options.item ?? program();
    return mount(ScheduleRow, {
        props: {
            item,
            times: options.times ?? item.times,
            editable: options.editable ?? true,
            changed: false,
            dragging: false,
            rangeStart: START,
            pxPerHour: PX_PER_HOUR,
            trackStyle: {},
            changedText: "Unsaved",
            fieldLabel: (row: ScheduleItem, index: number) => row.fields[index]!,
        },
        global: { plugins: [vuetify] },
    });
}

describe("ScheduleRow", () => {
    it("draws the times it is given rather than the item's own", () => {
        const wrapper = mountRow({ times: [START + 4 * HOUR_MS, START + 6 * HOUR_MS] });

        const style = wrapper.find("[data-test='segment-program']").attributes("style");
        expect(style).toContain(`left: ${4 * PX_PER_HOUR}px`);
        expect(style).toContain(`width: ${2 * PX_PER_HOUR}px`);
    });

    it("draws a program event without an end as a diamond", () => {
        const wrapper = mountRow({ item: program(null) });

        expect(wrapper.find("[data-test='segment-program']").exists()).toBe(false);
        expect(wrapper.find("[data-test='marker-program']").attributes("style")).toContain(
            `left: ${2 * PX_PER_HOUR}px`
        );
    });

    it("labels a bar with the item and both of its times", () => {
        const wrapper = mountRow();

        expect(wrapper.find("[data-test='segment-program']").attributes("title")).toMatch(
            /^Opening: start .+ – end .+$/
        );
    });

    it("tells which block a drag of a bar would move", async () => {
        const wrapper = mountRow();

        await wrapper.find("[data-test='segment-program']").trigger("pointerdown", { button: 0 });

        const [, target, span] = wrapper.emitted("grab")![0]!;
        expect(target).toEqual({ type: "range", from: 0, to: 1 });
        expect(span).toEqual({ item: program(), fromIndex: 0, toIndex: 1 });
    });

    it("tells which time a drag of a handle would move", async () => {
        const wrapper = mountRow();

        await wrapper.find("[data-test='handle-end']").trigger("pointerdown", { button: 0 });

        const [, target, span] = wrapper.emitted("grab")![0]!;
        expect(target).toEqual({ type: "point", index: 1 });
        expect(span).toEqual({ item: program(), fromIndex: null, toIndex: 1 });
    });

    it("has no handles and starts no drags when not editable", async () => {
        const wrapper = mountRow({ editable: false });

        await wrapper.find("[data-test='segment-program']").trigger("pointerdown", { button: 0 });

        expect(wrapper.find("[data-test^='handle-']").exists()).toBe(false);
        expect(wrapper.emitted("grab")).toBeUndefined();
    });

    it("reports the hovered bar, and when the pointer leaves it", async () => {
        const wrapper = mountRow();
        const segment = wrapper.find("[data-test='segment-program']");

        await segment.trigger("pointerenter");
        await segment.trigger("pointerleave");

        expect(wrapper.emitted("hover")).toEqual([
            [{ item: program(), fromIndex: 0, toIndex: 1 }],
            [null],
        ]);
    });

    it("opens the item from its title", async () => {
        const wrapper = mountRow();

        await wrapper.find("button").trigger("click");

        expect(wrapper.emitted("open")).toEqual([[program()]]);
    });
});
