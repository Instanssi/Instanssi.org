<template>
    <!-- Top Bar -->
    <v-app-bar color="grey-darken-4" density="compact">
        <v-app-bar-nav-icon
            v-if="mobile"
            :aria-label="t('MainNavigation.toggleMenu')"
            @click="drawer = !drawer"
        />
        <v-app-bar-title v-if="mobile">{{ t("MainNavigation.title") }}</v-app-bar-title>
        <template v-if="!mobile">
            <v-btn
                v-for="link in SITE_LINKS"
                :key="link.href"
                :href="link.href"
                variant="text"
                class="ml-1"
            >
                {{ t(link.titleKey) }}
            </v-btn>
        </template>
        <v-spacer />
        <LanguageSelector />
        <SiteLinksMenu v-if="mobile" />
        <UserMenu />
    </v-app-bar>

    <!-- Navigation Drawer (permanent on desktop, temporary on mobile) -->
    <v-navigation-drawer
        v-model="drawer"
        color="grey-darken-4"
        :permanent="!mobile"
        :temporary="mobile"
    >
        <div class="fill-height d-flex flex-column ma-0 pa-0">
            <div class="d-flex flex-row ma-5 flex-0-0">
                <v-img :src="logoImage" max-width="32" />
                <h1 class="pl-2">
                    {{ t("MainNavigation.title") }}
                </h1>
            </div>
            <v-divider />
            <v-select
                :model-value="event"
                class="ma-2 flex-0-0 nav-event-select"
                :label="t('MainNavigation.event')"
                variant="outlined"
                density="compact"
                hide-details
                :items="events"
                @update:model-value="onEventChange"
            >
                <template v-if="authService.canView(PermissionTarget.EVENT)" #append>
                    <v-btn
                        variant="plain"
                        density="compact"
                        class="event-btn"
                        :title="t('MainNavigation.manageEvents')"
                        :aria-label="t('MainNavigation.manageEvents')"
                        @click="routeToEvents"
                    >
                        <FontAwesomeIcon :icon="faPenToSquare" class="ma-0 pa-0" />
                    </v-btn>
                </template>
            </v-select>
            <v-divider />
            <div class="primary-nav-container">
                <NavigationList :items="primary" :event="event" @navigate="onNavigate" />
            </div>
            <v-divider />
            <NavigationList
                :items="secondary"
                :event="event"
                class="flex-0-0"
                @navigate="onNavigate"
            />
        </div>
    </v-navigation-drawer>
</template>

<script setup lang="ts">
import { faPenToSquare } from "@fortawesome/free-solid-svg-icons";
import { FontAwesomeIcon } from "@fortawesome/vue-fontawesome";
import { type Ref, computed, inject, onMounted, ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import { useRoute, useRouter } from "vue-router";
import { useDisplay } from "vuetify";

import logoImage from "@/assets/icon.png";
import LanguageSelector from "@/components/layout/LanguageSelector.vue";
import NavigationList, { type NavigationLinks } from "@/components/layout/NavigationList.vue";
import { SITE_LINKS } from "@/components/layout/siteLinks";
import SiteLinksMenu from "@/components/layout/SiteLinksMenu.vue";
import UserMenu from "@/components/layout/UserMenu.vue";
import { PermissionTarget, useAuth } from "@/services/auth";
import { useEvents } from "@/services/events";
import { confirmDialogKey, type ConfirmDialogType } from "@/symbols";

defineProps<{ primary: NavigationLinks; secondary: NavigationLinks }>();

const router = useRouter();
const route = useRoute();
const eventService = useEvents();
const authService = useAuth();
const confirmDialog: ConfirmDialogType = inject(confirmDialogKey)!;
const { t } = useI18n();
const { mobile } = useDisplay();

const drawer = ref(true);
const event: Ref<undefined | number> = ref(undefined);

type SelectItem = { title: string; value: number } | { type: "subheader"; title: string };

const events = computed((): SelectItem[] => {
    const allEvents = eventService.getEvents();
    const publicEvents = allEvents.filter((e) => !e.hidden);
    const hiddenEvents = allEvents.filter((e) => e.hidden);
    const items: SelectItem[] = [];

    if (publicEvents.length > 0) {
        items.push({ type: "subheader", title: t("MainNavigation.publicEvents") });
        items.push(...publicEvents.map((item) => ({ title: item.name, value: item.id })));
    }
    if (hiddenEvents.length > 0) {
        items.push({ type: "subheader", title: t("MainNavigation.hiddenEvents") });
        items.push(...hiddenEvents.map((item) => ({ title: item.name, value: item.id })));
    }
    return items;
});

/**
 * Close drawer on mobile after navigation
 */
function onNavigate() {
    if (mobile.value) {
        drawer.value = false;
    }
}

/**
 * Check if the current route is an edit or create page.
 */
function isOnEditOrCreatePage(): boolean {
    const routeName = route.name?.toString() ?? "";
    return routeName.endsWith("-edit") || routeName.endsWith("-new");
}

/**
 * Handle event selection from dropdown. Ask for confirmation if on edit/create page
 * and redirect to dashboard. Otherwise, stay on the same page with the new event.
 */
async function onEventChange(newEvent: number | undefined): Promise<void> {
    if (newEvent === event.value) return;

    if (isOnEditOrCreatePage()) {
        const confirmed = await confirmDialog.value?.confirm(
            t("MainNavigation.confirmEventChange")
        );
        if (!confirmed) return;
        event.value = newEvent;
        router.push({ name: "dashboard", params: { eventId: newEvent } });
    } else {
        event.value = newEvent;
        router.push({
            name: route.name!,
            params: { ...route.params, eventId: newEvent },
            query: route.query,
        });
    }
    onNavigate();
}

function routeToEvents(): void {
    router.push({ name: "events" });
    onNavigate();
}

/**
 * Load events from the backend and sync the event selection.
 */
async function initEvents() {
    await eventService.refreshEvents();
    syncEventSelection();
}

/**
 * Sync event selection with route params and available events.
 * Prefers the eventId from the current route so that a page refresh
 * keeps the correct event selected. Falls back to the current selection
 * if still valid, then to the latest event.
 */
function syncEventSelection() {
    const allEvents = eventService.getEvents();
    if (allEvents.length === 0) {
        event.value = undefined;
        return;
    }
    const routeEventId = Number(route.params.eventId);
    if (routeEventId && eventService.getEventById(routeEventId)) {
        event.value = routeEventId;
        return;
    }
    if (event.value && eventService.getEventById(event.value)) {
        return;
    }
    const latest = eventService.getLatestEvent();
    if (latest) {
        event.value = latest.id;
    }
}

watch(() => authService.isLoggedIn(), initEvents);
watch(() => eventService.getEvents(), syncEventSelection);
watch(() => route.params.eventId, syncEventSelection);
onMounted(initEvents);
</script>

<style lang="scss">
.nav-event-select .v-input__append {
    margin-inline-start: 0 !important;
    padding-inline-end: 0 !important;
}
.event-btn {
    min-width: 0;
    margin: 0;
}
.primary-nav-container {
    flex: 1 1 auto;
    overflow-y: auto;
    min-height: 0;
}
</style>
