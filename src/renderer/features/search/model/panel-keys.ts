/**
 * The quick panel's keyboard, as a pure function. The highlight is a row KEY: a row that arrives above
 * it (a MusicBrainz answer landing) leaves it where it was, and moving on reads the rows as they are now.
 */

export type PanelAction = 'clear' | 'close' | 'none' | 'open' | 'openPage' | 'retry';

export type RetryWhich = 'albums' | 'artists' | 'both';

/** The id an option carries in the page, so the field's `aria-activedescendant` can name it. */
export const optionId = (key: string): string => `search-option-${key}`;

/** The id of the panel's listbox, named by the field's `aria-controls`. */
export const PANEL_LISTBOX_ID = 'search-panel-listbox';

export type PanelKey = 'ArrowDown' | 'ArrowUp' | 'Enter' | 'Escape';

export interface PanelKeyRow {
    key: string;
    selectable: boolean;
    /** A Retry line: Enter on it asks again for the half named. */
    which?: RetryWhich;
}

export interface PanelKeyState {
    highlighted: null | string;
    rows: PanelKeyRow[];
}

export const panelKeys = (
    state: PanelKeyState,
    key: PanelKey,
    escCount: number,
): { action: PanelAction; highlighted: null | string; which?: RetryWhich } => {
    const selectable = state.rows.filter((r) => r.selectable).map((r) => r.key);
    const at = state.highlighted === null ? -1 : selectable.indexOf(state.highlighted);
    const current = at === -1 ? null : state.highlighted;

    switch (key) {
        case 'ArrowDown': {
            if (selectable.length === 0) return { action: 'none', highlighted: current };
            const next = Math.min(at + 1, selectable.length - 1);
            return { action: 'none', highlighted: selectable[next] };
        }
        case 'ArrowUp': {
            if (at <= 0) return { action: 'none', highlighted: null };
            return { action: 'none', highlighted: selectable[at - 1] };
        }
        case 'Enter': {
            if (current === null) return { action: 'openPage', highlighted: null };
            const which = state.rows.find((r) => r.key === current)?.which;
            return which
                ? { action: 'retry', highlighted: current, which }
                : { action: 'open', highlighted: current };
        }
        case 'Escape':
            return { action: escCount >= 1 ? 'clear' : 'close', highlighted: current };
        default:
            return { action: 'none', highlighted: current };
    }
};
