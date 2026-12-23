import { computed, ref } from "vue";

import { listChanges, rebaseTimes } from "@/utils/schedule/changes";
import { type ScheduleItem, itemKey } from "@/utils/schedule/items";

type Times = (number | null)[];

/**
 * Unsaved changes of schedule items, made to the items' own `times`: the saved times of the
 * changed items, and the changes in the order they were made, for undo.
 */
export function useScheduleChanges(items: () => readonly ScheduleItem[]) {
    /** Saved times of items changed since loading or saving, keyed by `itemKey`. */
    const savedTimes = ref(new Map<string, Times>());
    /** Unsaved changes in the order they were made, for undo. */
    const history = ref<{ item: ScheduleItem; before: Times }[]>([]);

    const changes = computed(() => listChanges(items(), savedTimes.value));
    const changedKeys = computed(() => new Set(changes.value.map((c) => itemKey(c.item))));

    function change(item: ScheduleItem, times: Times): void {
        const key = itemKey(item);
        if (!savedTimes.value.has(key)) {
            savedTimes.value.set(key, [...item.times]);
        }
        history.value.push({ item, before: [...item.times] });
        item.times = [...times];
    }

    function undo(): void {
        const last = history.value.pop();
        if (last) {
            last.item.times = last.before;
        }
    }

    /** Forget the changes, e.g. once they are saved. */
    function clear(): void {
        savedTimes.value = new Map();
        history.value = [];
    }

    /** Put back the saved times of every changed item, dropping the changes. */
    function revert(): void {
        for (const c of changes.value) {
            c.item.times = [...c.before];
        }
        clear();
    }

    /**
     * Take the times saved on the server (keyed by `itemKey`) as the saved times of those
     * items, keeping the user's unsaved changes on top: a time the user changed stays, every
     * other time takes the server's value. A change that the server already has is no longer
     * listed. The undo history of the items is dropped, as undoing would bring back times the
     * server no longer has.
     */
    function rebase(server: ReadonlyMap<string, Times>): void {
        for (const item of items()) {
            const key = itemKey(item);
            const serverTimes = server.get(key);
            const saved = savedTimes.value.get(key);
            if (!serverTimes || !saved) continue;
            item.times = rebaseTimes(item.times, saved, serverTimes);
            savedTimes.value.set(key, [...serverTimes]);
            history.value = history.value.filter((entry) => itemKey(entry.item) !== key);
        }
    }

    return { savedTimes, history, changes, changedKeys, change, undo, clear, revert, rebase };
}
