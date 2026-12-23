import { inject, onBeforeUnmount } from "vue";
import { onBeforeRouteLeave, onBeforeRouteUpdate } from "vue-router";

import { type ConfirmDialogType, confirmDialogKey } from "@/symbols";

/**
 * Ask before leaving the page, or the route changing (e.g. to another event), while there are
 * unsaved changes; the browser asks before the tab is closed or reloaded. Returns the question,
 * for other ways of dropping the changes.
 */
export function useUnsavedChangesGuard(hasChanges: () => boolean, message: () => string) {
    const confirmDialog: ConfirmDialogType = inject(confirmDialogKey)!;

    async function confirmDiscard(): Promise<boolean> {
        if (!hasChanges()) return true;
        return (await confirmDialog.value?.confirm(message())) ?? false;
    }

    function onBeforeUnload(event: BeforeUnloadEvent): void {
        if (hasChanges()) {
            event.preventDefault();
        }
    }

    onBeforeRouteLeave(confirmDiscard);
    onBeforeRouteUpdate(confirmDiscard);
    window.addEventListener("beforeunload", onBeforeUnload);
    onBeforeUnmount(() => window.removeEventListener("beforeunload", onBeforeUnload));

    return { confirmDiscard };
}
