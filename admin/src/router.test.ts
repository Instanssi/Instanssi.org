import { beforeEach, describe, expect, it, vi } from "vitest";

import * as api from "@instanssi/api";

const authState = vi.hoisted(() => ({
    loggedIn: false,
    viewable: new Set<string>(),
    logout: vi.fn(),
}));

vi.mock("@/services/auth", async (importOriginal) => {
    const actual = await importOriginal<typeof import("@/services/auth")>();
    return {
        ...actual,
        useAuth: () => ({
            isLoggedIn: () => authState.loggedIn,
            canView: (target: string) => authState.viewable.has(target),
            logout: authState.logout,
        }),
    };
});

// The shared test setup replaces vue-router and the events service with stubs; this file
// needs the real ones (events are driven through the mocked API instead).
vi.unmock("vue-router");
vi.unmock("@/services/events");

// The guards are what is under test here; keep the lazily loaded target views trivial.
vi.mock("@/views/auth/LoginView.vue", () => ({ default: { template: "<div />" } }));
vi.mock("@/views/events/EventView.vue", () => ({ default: { template: "<div />" } }));
vi.mock("@/views/events/MainView.vue", () => ({ default: { template: "<div />" } }));
vi.mock("@/views/users/UsersView.vue", () => ({ default: { template: "<div />" } }));

import router from "@/router";
import { PermissionTarget } from "@/services/auth";

function mockEvents(results: object[]) {
    vi.mocked(api.adminEventsList).mockResolvedValue({ data: { results } } as never);
}

describe("router guards", () => {
    beforeEach(async () => {
        authState.loggedIn = false;
        authState.viewable = new Set();
        authState.logout.mockReset();
        mockEvents([]);
        await router.replace("/login");
    });

    it("redirects unauthenticated users to login", async () => {
        await router.push("/users");

        expect(router.currentRoute.value.name).toBe("login");
    });

    it("redirects to login from the index page when not logged in", async () => {
        await router.push("/");

        expect(router.currentRoute.value.name).toBe("login");
    });

    it("allows navigation when user has the view permission", async () => {
        authState.loggedIn = true;
        authState.viewable = new Set([PermissionTarget.USER]);

        await router.push("/users");

        expect(router.currentRoute.value.name).toBe("users");
    });

    it("redirects logged-in users without view permission through index to events", async () => {
        authState.loggedIn = true;
        authState.viewable = new Set([PermissionTarget.EVENT]);

        await router.push("/users");

        expect(router.currentRoute.value.name).toBe("events");
    });

    it("redirects index to the dashboard of the latest event", async () => {
        authState.loggedIn = true;
        mockEvents([
            { id: 3, date: "2025-03-01", hidden: false },
            { id: 7, date: "2026-03-01", hidden: false },
        ]);

        await router.push("/");

        expect(router.currentRoute.value.name).toBe("dashboard");
        expect(router.currentRoute.value.params.eventId).toBe("7");
    });

    it("redirects logged-in users away from the login page", async () => {
        authState.loggedIn = true;
        authState.viewable = new Set([PermissionTarget.EVENT]);
        await router.replace("/events");

        await router.push("/login");

        expect(router.currentRoute.value.name).toBe("events");
    });

    it("logs out and redirects to login on the logout route", async () => {
        authState.loggedIn = true;
        authState.logout.mockImplementation(async () => {
            authState.loggedIn = false;
        });

        await router.push("/logout");

        expect(authState.logout).toHaveBeenCalledOnce();
        expect(router.currentRoute.value.name).toBe("login");
    });

    it("logs out when refreshing events is forbidden", async () => {
        authState.loggedIn = true;
        authState.logout.mockImplementation(async () => {
            authState.loggedIn = false;
        });
        vi.mocked(api.adminEventsList).mockRejectedValue(
            new api.ApiError({}, { status: api.HttpStatus.FORBIDDEN } as Response, {} as Request)
        );

        await router.push("/");

        expect(authState.logout).toHaveBeenCalledOnce();
        expect(router.currentRoute.value.name).toBe("login");
    });
});
