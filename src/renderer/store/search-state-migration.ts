/**
 * App store v7: the command palette is gone, so its persisted state goes and the search page's
 * arrives (recent searches empty, the rows view). Pure, so a harness can run it.
 */
export const dropCommandPalette = <T extends object>(
    state: T,
): Omit<T, 'commandPalette' | 'commandPaletteSearchSectionsExpanded'> & {
    recentSearches: string[];
    searchView: 'rows';
} => {
    const out = { ...state } as Record<string, unknown>;
    delete out.commandPalette;
    delete out.commandPaletteSearchSectionsExpanded;
    out.recentSearches = [];
    out.searchView = 'rows';
    return out as never;
};
