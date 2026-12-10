/**
 * The search field and its panel as one focus region. Hotkeys (plain keys) stand down while focus is
 * inside it, which is what the command palette's "opened" flag used to do.
 */

export const SEARCH_FIELD_ID = 'top-bar-search';
export const SEARCH_PANEL_ATTR = 'data-search-panel';

export const isInsideSearch = (el: Element | null): boolean =>
    !!el && !!el.closest(`#${SEARCH_FIELD_ID}, [${SEARCH_PANEL_ATTR}]`);

export const focusSearchField = (): void => {
    const input = document.querySelector<HTMLInputElement>(`#${SEARCH_FIELD_ID} input`);
    input?.focus();
    input?.select();
};
