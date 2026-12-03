import { mount } from "@vue/test-utils";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { vuetify } from "@/test/helpers/component-stubs";

import RefreshControl from "./RefreshControl.vue";

function mountControl(props: { defaultInterval?: number } = {}) {
    return mount(RefreshControl, { props, global: { plugins: [vuetify] } });
}

function chooseInterval(wrapper: ReturnType<typeof mountControl>, value: number): void {
    wrapper
        .findAllComponents({ name: "VSelect" })
        .find((c) => c.attributes("data-test") === "refresh-interval")!
        .vm.$emit("update:modelValue", value);
}

describe("RefreshControl", () => {
    beforeEach(() => {
        vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
    });

    afterEach(() => {
        vi.useRealTimers();
    });

    it("refreshes when mounted and then at the default interval", () => {
        const wrapper = mountControl({ defaultInterval: 10_000 });

        vi.advanceTimersByTime(9_999);
        const beforeInterval = wrapper.emitted("refresh")?.length;
        vi.advanceTimersByTime(1);

        expect(beforeInterval).toBe(1);
        expect(wrapper.emitted("refresh")).toHaveLength(2);
        wrapper.unmount();
    });

    it("refreshes at the chosen interval, or not at all", async () => {
        // Arrange
        const wrapper = mountControl();

        // Act
        chooseInterval(wrapper, 60_000);
        await wrapper.vm.$nextTick();
        vi.advanceTimersByTime(60_000);
        const afterMinute = wrapper.emitted("refresh")?.length;
        chooseInterval(wrapper, 0);
        await wrapper.vm.$nextTick();
        vi.advanceTimersByTime(600_000);
        document.dispatchEvent(new Event("visibilitychange"));

        // Assert
        expect(afterMinute).toBe(2);
        expect(wrapper.emitted("refresh")).toHaveLength(2);
        wrapper.unmount();
    });

    it("waits while the page is hidden, and refreshes when it is shown", () => {
        // Arrange
        const wrapper = mountControl({ defaultInterval: 10_000 });
        const hidden = vi.spyOn(document, "hidden", "get").mockReturnValue(true);

        // Act
        vi.advanceTimersByTime(30_000);
        const whileHidden = wrapper.emitted("refresh")?.length;
        hidden.mockReturnValue(false);
        document.dispatchEvent(new Event("visibilitychange"));

        // Assert
        expect(whileHidden).toBe(1);
        expect(wrapper.emitted("refresh")).toHaveLength(2);
        hidden.mockRestore();
        wrapper.unmount();
    });
});
