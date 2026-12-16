<template>
    <v-list density="compact" open-strategy="multiple" nav>
        <template v-for="item in visibleItems">
            <v-list-group v-if="item.children" :key="`group-${item.title}`">
                <template #activator="{ props }">
                    <v-list-item v-bind="props" :title="item.title">
                        <template #prepend>
                            <FontAwesomeIcon :icon="item.icon" class="nav-icon" />
                        </template>
                    </v-list-item>
                </template>
                <v-list-item
                    v-for="child in item.children"
                    :key="`${item.title}-${child.title}`"
                    :title="child.title"
                    :to="navigateTo(child)"
                    @click="emit('navigate')"
                >
                    <template #prepend>
                        <FontAwesomeIcon :icon="child.icon" class="nav-icon" />
                    </template>
                </v-list-item>
            </v-list-group>
            <v-list-item
                v-else
                :key="`root-${item.title}`"
                :title="item.title"
                :to="navigateTo(item)"
                @click="emit('navigate')"
            >
                <template #prepend>
                    <FontAwesomeIcon :icon="item.icon" class="nav-icon" />
                </template>
            </v-list-item>
        </template>
    </v-list>
</template>

<script setup lang="ts">
import type { IconDefinition } from "@fortawesome/fontawesome-svg-core";
import { FontAwesomeIcon } from "@fortawesome/vue-fontawesome";
import { computed, toRefs } from "vue";
import { type RouteLocationRaw } from "vue-router";

import { PermissionTarget, useAuth } from "@/services/auth";

export type NavigationLink = {
    title: string;
    icon: IconDefinition;
    to?: string;
    children?: NavigationLink[];
    requirePerm?: PermissionTarget;
    /** Shown when the user can view any one of these. */
    requireAnyPerm?: PermissionTarget[];
    noEventId?: boolean;
};
export type NavigationLinks = NavigationLink[];

const props = defineProps<{ items: NavigationLinks; event: number | undefined }>();
const emit = defineEmits<{ navigate: [] }>();

const authService = useAuth();
const { event } = toRefs(props);

function isVisible(item: NavigationLink): boolean {
    return (
        (!item.requirePerm || authService.canView(item.requirePerm)) &&
        (!item.requireAnyPerm || item.requireAnyPerm.some((p) => authService.canView(p))) &&
        (!!item.noEventId || !!event.value)
    );
}

/** The links the user can see. A group is left out when none of its links can be seen. */
function filterLinks(items: NavigationLinks): NavigationLinks {
    return items.filter(isVisible).flatMap((item) => {
        if (!item.children) return [item];
        const children = filterLinks(item.children);
        return children.length > 0 ? [{ ...item, children }] : [];
    });
}

const visibleItems = computed(() => filterLinks(props.items));

function navigateTo(item: NavigationLink): RouteLocationRaw | undefined {
    if (!item.to) return;
    return {
        name: item.to,
        params: item.noEventId ? {} : { eventId: event.value!.toString() },
    };
}
</script>

<style scoped>
.v-list-group :deep(.v-list-group__items .v-list-item) {
    padding-inline-start: 32px !important;
}

.nav-icon {
    width: 24px;
    margin-right: 12px;
    opacity: 0.7;
}
</style>
