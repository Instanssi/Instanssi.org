import { mount } from "@vue/test-utils";
import { describe, expect, it } from "vitest";

import { vuetify } from "@/test/helpers/component-stubs";
import { HOUR_MS, MINUTE_MS, type ScheduleItem } from "@/utils/schedule";

import ScheduleRow from "./ScheduleRow.vue";
import ScheduleTimeline, { type ScheduleSection } from "./ScheduleTimeline.vue";

const START = Date.parse("2026-02-26T22:00:00Z"); // Feb 27 00:00 in Helsinki
const RANGE = { start: START, end: START + 48 * HOUR_MS };
const PX_PER_HOUR = 60; // one pixel per minute

function compo(): ScheduleItem {
    return {
        kind: "compo",
        id: 7,
        title: "Demo",
        active: true,
        fields: ["adding_end", "editing_end", "compo_start", "voting_end"],
        times: [
            START + 10 * HOUR_MS,
            START + 12 * HOUR_MS,
            START + 18 * HOUR_MS,
            START + 30 * HOUR_MS,
        ],
    };
}

function mountTimeline(
    options: { editable?: boolean; items?: ScheduleItem[]; changedKeys?: Set<string> } = {}
) {
    const sections: ScheduleSection[] = [
        {
            kind: "compo",
            title: "Compos",
            items: options.items ?? [compo()],
            editable: options.editable ?? true,
        },
    ];
    return mount(ScheduleTimeline, {
        attachTo: document.body,
        props: {
            sections,
            range: RANGE,
            pxPerHour: PX_PER_HOUR,
            snapMinutes: 15,
            now: START + 20 * HOUR_MS,
            emptyText: "Nothing",
            changedKeys: options.changedKeys ?? new Set<string>(),
            changedText: "Unsaved",
            fieldLabel: (item: ScheduleItem, index: number) => item.fields[index]!,
        },
        global: { plugins: [vuetify], stubs: { FontAwesomeIcon: true } },
    });
}

function pointer(type: string, clientX: number): void {
    window.dispatchEvent(new PointerEvent(type, { clientX, clientY: 0, button: 0 }));
}

describe("ScheduleTimeline", () => {
    it("draws the compo phases, the compo start marker and the current time", () => {
        const wrapper = mountTimeline();

        expect(wrapper.find("[data-test='segment-adding']").exists()).toBe(true);
        expect(wrapper.find("[data-test='segment-editing']").exists()).toBe(true);
        expect(wrapper.find("[data-test='segment-voting']").exists()).toBe(true);
        const marker = wrapper.find("[data-test='marker-compo']");
        expect(marker.attributes("style")).toContain(`left: ${18 * PX_PER_HOUR}px`);
        expect(wrapper.find("[data-test='now-line']").exists()).toBe(true);
        wrapper.unmount();
    });

    it("moves only the dragged block, snapped to the grid", async () => {
        const wrapper = mountTimeline();

        await wrapper
            .find("[data-test='segment-voting']")
            .trigger("pointerdown", { clientX: 500, button: 0 });
        pointer("pointermove", 500 + 68); // 68 minutes, snaps to 75
        pointer("pointerup", 500 + 68);

        const [item, times] = wrapper.emitted("change")![0] as [ScheduleItem, number[]];
        const original = compo().times as number[];
        expect(item.id).toBe(7);
        // Voting is compo_start..voting_end; adding and editing stay put
        expect(times).toEqual([
            original[0],
            original[1],
            original[2]! + 75 * MINUTE_MS,
            original[3]! + 75 * MINUTE_MS,
        ]);
        wrapper.unmount();
    });

    it("stops a dragged block at the time before it", async () => {
        const wrapper = mountTimeline();

        // Voting starts 6 h after editing_end; drag it 10 h left
        await wrapper
            .find("[data-test='segment-voting']")
            .trigger("pointerdown", { clientX: 1000, button: 0 });
        pointer("pointermove", 1000 - 10 * 60);
        pointer("pointerup", 1000 - 10 * 60);

        const [, times] = wrapper.emitted("change")![0] as [ScheduleItem, number[]];
        const original = compo().times as number[];
        expect(times).toEqual([original[0], original[1], original[1], original[3]! - 6 * HOUR_MS]);
        wrapper.unmount();
    });

    it("moves only the end of a bar that is open at the start", async () => {
        const wrapper = mountTimeline();

        await wrapper
            .find("[data-test='segment-adding']")
            .trigger("pointerdown", { clientX: 500, button: 0 });
        pointer("pointermove", 500 + 60);
        pointer("pointerup", 500 + 60);

        const [, times] = wrapper.emitted("change")![0] as [ScheduleItem, number[]];
        const original = compo().times as number[];
        expect(times).toEqual([original[0]! + HOUR_MS, original[1], original[2], original[3]]);
        wrapper.unmount();
    });

    it("moves all times of the item when Shift is held", async () => {
        const wrapper = mountTimeline();

        await wrapper
            .find("[data-test='segment-voting']")
            .trigger("pointerdown", { clientX: 500, button: 0, shiftKey: true });
        pointer("pointermove", 500 + 68);
        pointer("pointerup", 500 + 68);

        const [, times] = wrapper.emitted("change")![0] as [ScheduleItem, number[]];
        expect(times).toEqual(compo().times.map((v) => v! + 75 * MINUTE_MS));
        wrapper.unmount();
    });

    it("moves only one time when a handle is dragged, and keeps the order", async () => {
        const wrapper = mountTimeline();

        // editing_end at 12:00, compo_start at 18:00: drag 8 h right
        await wrapper
            .find("[data-test='handle-editing_end']")
            .trigger("pointerdown", { clientX: 0, button: 0 });
        pointer("pointermove", 8 * 60);
        pointer("pointerup", 8 * 60);

        const [, times] = wrapper.emitted("change")![0] as [ScheduleItem, number[]];
        const original = compo().times;
        expect(times).toEqual([original[0], original[2], original[2], original[3]]);
        wrapper.unmount();
    });

    it("moves compo start with its marker", async () => {
        const wrapper = mountTimeline();

        await wrapper
            .find("[data-test='marker-compo']")
            .trigger("pointerdown", { clientX: 0, button: 0 });
        pointer("pointermove", -30);
        pointer("pointerup", -30);

        const [, times] = wrapper.emitted("change")![0] as [ScheduleItem, number[]];
        expect(times[2]).toBe(START + 17.5 * HOUR_MS);
        wrapper.unmount();
    });

    it("cancels a drag on Escape", async () => {
        const wrapper = mountTimeline();

        await wrapper
            .find("[data-test='segment-voting']")
            .trigger("pointerdown", { clientX: 0, button: 0 });
        pointer("pointermove", 120);
        window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
        pointer("pointerup", 120);

        expect(wrapper.emitted("change")).toBeUndefined();
        wrapper.unmount();
    });

    it("opens the item on a click without dragging", async () => {
        const wrapper = mountTimeline();
        const segment = wrapper.find("[data-test='segment-voting']");

        await segment.trigger("pointerdown", { clientX: 0, button: 0 });
        pointer("pointermove", 2);
        pointer("pointerup", 2);
        await segment.trigger("click");

        expect(wrapper.emitted("change")).toBeUndefined();
        expect(wrapper.emitted("open")).toHaveLength(1);
        wrapper.unmount();
    });

    it("does not open the item at the end of a drag", async () => {
        const wrapper = mountTimeline();
        const segment = wrapper.find("[data-test='segment-voting']");

        await segment.trigger("pointerdown", { clientX: 0, button: 0 });
        pointer("pointermove", 60);
        pointer("pointerup", 60);
        await segment.trigger("click");

        expect(wrapper.emitted("change")).toHaveLength(1);
        expect(wrapper.emitted("open")).toBeUndefined();
        wrapper.unmount();
    });

    it("is read-only without change permission", async () => {
        const wrapper = mountTimeline({ editable: false });
        const segment = wrapper.find("[data-test='segment-voting']");

        await segment.trigger("pointerdown", { clientX: 0, button: 0 });
        pointer("pointermove", 120);
        pointer("pointerup", 120);
        await segment.trigger("click");

        expect(wrapper.find("[data-test^='handle-']").exists()).toBe(false);
        expect(wrapper.emitted("change")).toBeUndefined();
        expect(wrapper.emitted("open")).toHaveLength(1);
        wrapper.unmount();
    });

    it("marks items with unsaved changes", () => {
        const wrapper = mountTimeline({ changedKeys: new Set(["compo-7"]) });

        const row = wrapper.find("[data-test='row-compo-7']");
        expect(row.classes()).toContain("changed");
        expect(row.find("[data-test='changed']").exists()).toBe(true);
        wrapper.unmount();
    });

    it("highlights the row being dragged until the drag ends", async () => {
        const wrapper = mountTimeline();
        const row = wrapper.find("[data-test='row-compo-7']");

        await row
            .find("[data-test='segment-voting']")
            .trigger("pointerdown", { clientX: 0, button: 0 });
        expect(row.classes()).toContain("drag-row");
        pointer("pointermove", 60);
        pointer("pointerup", 60);
        await wrapper.vm.$nextTick();

        expect(row.classes()).not.toContain("drag-row");
        wrapper.unmount();
    });

    it("highlights the time span of a hovered bar across the timeline", async () => {
        const wrapper = mountTimeline();
        const segment = wrapper.find("[data-test='segment-voting']");

        await segment.trigger("pointerenter");

        // Voting is 18:00..30:00 from the start; 1 px per minute; labels are 220 px wide
        const span = wrapper.find("[data-test='span']");
        expect(span.attributes("style")).toContain(`left: ${220 + 18 * 60}px`);
        expect(span.attributes("style")).toContain(`width: ${12 * 60}px`);
        expect(wrapper.find("[data-test='span-header']").attributes("style")).toContain(
            `left: ${18 * 60}px`
        );

        await segment.trigger("pointerleave");
        expect(wrapper.find("[data-test='span']").exists()).toBe(false);
        wrapper.unmount();
    });

    it("keeps the hover highlight on the new times when the item is replaced", async () => {
        const wrapper = mountTimeline();
        await wrapper.find("[data-test='segment-voting']").trigger("pointerenter");

        // A drop or an undo passes in a new item object, while the pointer stays on the bar
        const moved = compo();
        moved.times = moved.times.map((value) => value! + HOUR_MS);
        await wrapper.setProps({
            sections: [{ kind: "compo", title: "Compos", items: [moved], editable: true }],
        });

        const span = wrapper.find("[data-test='span']");
        expect(span.attributes("style")).toContain(`left: ${220 + 19 * 60}px`);
        expect(span.attributes("style")).toContain(`width: ${12 * 60}px`);
        wrapper.unmount();
    });

    it("highlights a single time when a marker is hovered", async () => {
        const wrapper = mountTimeline();

        await wrapper.find("[data-test='marker-compo']").trigger("pointerenter");

        const span = wrapper.find("[data-test='span']");
        expect(span.classes()).toContain("point");
        expect(span.attributes("style")).toContain("width: 0px");
        wrapper.unmount();
    });

    it("moves the highlighted span along with a dragged bar", async () => {
        const wrapper = mountTimeline();
        const segment = wrapper.find("[data-test='segment-voting']");
        await segment.trigger("pointerenter");

        await segment.trigger("pointerdown", { clientX: 0, button: 0 });
        await segment.trigger("pointerleave"); // the pointer may leave the bar while dragging
        pointer("pointermove", 60);
        await wrapper.vm.$nextTick();

        const span = wrapper.find("[data-test='span']");
        expect(span.attributes("style")).toContain(`left: ${220 + 19 * 60}px`);
        expect(span.attributes("style")).toContain(`width: ${12 * 60}px`);
        pointer("pointerup", 60);
        wrapper.unmount();
    });

    it("redraws only the dragged row while dragging", async () => {
        // Arrange
        const other = { ...compo(), id: 8 };
        const wrapper = mountTimeline({ items: [compo(), other] });
        const [dragged, still] = wrapper.findAllComponents(ScheduleRow);
        const draggedTree = dragged!.vm.$.subTree;
        const stillTree = still!.vm.$.subTree;

        // Act
        await dragged!
            .find("[data-test='segment-voting']")
            .trigger("pointerdown", { clientX: 0, button: 0 });
        pointer("pointermove", 60);
        await wrapper.vm.$nextTick();

        // Assert
        expect(dragged!.vm.$.subTree).not.toBe(draggedTree);
        expect(still!.vm.$.subTree).toBe(stillTree);
        pointer("pointerup", 60);
        wrapper.unmount();
    });

    it("collapses a section", async () => {
        const wrapper = mountTimeline();

        await wrapper.find("[data-test='section-compo'] button").trigger("click");

        expect(wrapper.find("[data-test='row-compo-7']").exists()).toBe(false);
        wrapper.unmount();
    });

    it("shows an empty row for a section without items", () => {
        const wrapper = mountTimeline({ items: [] });

        expect(wrapper.text()).toContain("Nothing");
        wrapper.unmount();
    });

    it("keeps the same times in view when the range starts a day earlier", async () => {
        // Arrange
        const wrapper = mountTimeline();
        const scroller = wrapper.find(".schedule-scroller").element as HTMLElement;
        let scrollLeft = 500;
        Object.defineProperty(scroller, "scrollLeft", {
            get: () => scrollLeft,
            set: (value: number) => (scrollLeft = value),
        });

        // Act
        await wrapper.setProps({ range: { start: START - 24 * HOUR_MS, end: RANGE.end } });

        // Assert
        expect(scrollLeft).toBe(500 + 24 * PX_PER_HOUR);
        wrapper.unmount();
    });

    it("tells when the user scrolls, but not when it scrolls itself", async () => {
        // Arrange
        const wrapper = mountTimeline();
        const scroller = wrapper.find(".schedule-scroller").element as HTMLElement;
        let scrollLeft = 0;
        Object.defineProperty(scroller, "scrollLeft", {
            get: () => scrollLeft,
            set: (value: number) => (scrollLeft = value),
        });

        // Act
        wrapper.vm.scrollToTime(START + 12 * HOUR_MS);
        await wrapper.find(".schedule-scroller").trigger("scroll");
        const afterOwnScroll = wrapper.emitted("userScroll");
        scrollLeft += 120;
        await wrapper.find(".schedule-scroller").trigger("scroll");

        // Assert
        expect(afterOwnScroll).toBeUndefined();
        expect(wrapper.emitted("userScroll")).toHaveLength(1);
        wrapper.unmount();
    });

    it("tells whether an item is being dragged", async () => {
        const wrapper = mountTimeline();

        await wrapper.find(".schedule-segment.editable").trigger("pointerdown", {
            button: 0,
            clientX: 100,
        });
        const during = wrapper.vm.isDragging();
        pointer("pointerup", 100);

        expect(during).toBe(true);
        expect(wrapper.vm.isDragging()).toBe(false);
        wrapper.unmount();
    });
});
