/**
 * Which queue the box under the saved-queue cards shows, and what was asked of it, as the one string
 * `pageBoxes` keeps for a box. Pure (no imports), so `queue-box-view.harness.ts` runs it.
 */

const SAVE = 'save:';
const SONGS = 'songs:';

export const queueBoxView = (id: string, ask: { saving: boolean }): string =>
    (ask.saving ? SAVE : SONGS) + id;

export const readQueueBoxView = (view: string): null | { id: string; saving: boolean } => {
    const saving = view.startsWith(SAVE);
    if (!saving && !view.startsWith(SONGS)) return null;
    return { id: view.slice(saving ? SAVE.length : SONGS.length), saving };
};
