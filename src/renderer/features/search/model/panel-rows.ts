import type { Half, LibraryHalf, OutsideHalves, Row } from './search-model.ts';

import { nothingWasAskedOutside, searchPhase } from './search-model.ts';

/**
 * The quick panel as a flat list: what to draw, in order, and which of it the keyboard can reach.
 * Library rows first (artists, albums, songs, playlists), then the "Not in your library" group with
 * its placeholders or its own Retry row, then the pinned "Search by sound" slot and the footer.
 */

export type PanelItem =
    | { key: 'footer'; kind: 'footer'; selectable: true }
    | { key: 'libraryFailed'; kind: 'libraryFailed'; selectable: false }
    | { key: 'nothing'; kind: 'nothing'; selectable: false }
    | { key: 'nothingInLibrary'; kind: 'nothingInLibrary'; selectable: false }
    | { key: 'sound'; kind: 'sound'; selectable: true }
    | { key: string; kind: 'header'; label: 'inLibrary' | 'outside'; selectable: false }
    | { key: string; kind: 'placeholder'; selectable: false }
    | { key: string; kind: 'retry'; selectable: true; which: 'albums' | 'artists' | 'both' }
    | { key: string; kind: 'row'; row: Row; selectable: true };

/** The panel reserves this many placeholder rows for the outside section, one per half. */
export const OUTSIDE_RESERVED = 2;

export interface PanelModel {
    items: PanelItem[];
    /** The outside section's title: "Also in your library" when every row drawn in it is already owned. */
    outsideHeader: 'alsoInLibrary' | 'outside';
    /** Either outside half is still looking: the progress line runs. */
    outsideLooking: boolean;
    /** Whether the panel should be on screen at all (it waits for the first library answer). */
    visible: boolean;
}

const outsideItems = (half: Half<Row>): Row[] => (half.state === 'done' ? half.items : []);

export const buildPanelModel = (
    library: LibraryHalf,
    outside: OutsideHalves,
    opts: { artistCap: number; sound: boolean },
): PanelModel => {
    if (library.state === 'idle' || library.state === 'looking') {
        return { items: [], outsideHeader: 'outside', outsideLooking: false, visible: false };
    }
    const phase = searchPhase(library, outside);
    const outsideLooking =
        outside.artists.state === 'looking' || outside.albums.state === 'looking';
    let outsideHeader: PanelModel['outsideHeader'] = 'outside';
    const perHalf = OUTSIDE_RESERVED / 2;
    const items: PanelItem[] = [];

    if (phase === 'nothingAnywhere') {
        // The line names what was asked: MusicBrainz only when it was.
        items.push(
            nothingWasAskedOutside(outside)
                ? { key: 'nothing', kind: 'nothing', selectable: false }
                : { key: 'nothingInLibrary', kind: 'nothingInLibrary', selectable: false },
        );
        items.push({ key: 'footer', kind: 'footer', selectable: true });
        return { items, outsideHeader, outsideLooking, visible: true };
    }

    if (library.state === 'failed') {
        items.push({ key: 'libraryFailed', kind: 'libraryFailed', selectable: false });
    }
    if (library.state === 'done') {
        const l = library.items;
        const rows = [
            ...l.artists.slice(0, opts.artistCap),
            ...l.albums,
            ...l.songs,
            ...l.playlists,
        ];
        if (rows.length > 0) {
            items.push({ key: 'h:library', kind: 'header', label: 'inLibrary', selectable: false });
            for (const row of rows)
                items.push({ key: row.key, kind: 'row', row, selectable: true });
        } else {
            items.push({ key: 'nothingInLibrary', kind: 'nothingInLibrary', selectable: false });
        }
    }

    const a = outside.artists;
    const b = outside.albums;
    const anyOutside = a.state !== 'idle' || b.state !== 'idle';
    const artistRows = outsideItems(a);
    const albumRows = outsideItems(b);
    const bothEmpty =
        a.state === 'done' && b.state === 'done' && artistRows.length + albumRows.length === 0;
    const drawn = [...artistRows, ...albumRows];
    if (!outsideLooking && drawn.length > 0 && drawn.every((r) => r.badge === 'inLibrary')) {
        outsideHeader = 'alsoInLibrary';
    }
    if (anyOutside && !bothEmpty) {
        items.push({ key: 'h:outside', kind: 'header', label: 'outside', selectable: false });
        if (a.state === 'looking') {
            for (let i = 0; i < perHalf; i++)
                items.push({ key: `ph:a:${i}`, kind: 'placeholder', selectable: false });
        }
        for (const row of artistRows)
            items.push({ key: row.key, kind: 'row', row, selectable: true });
        if (b.state === 'looking') {
            for (let i = 0; i < perHalf; i++)
                items.push({ key: `ph:b:${i}`, kind: 'placeholder', selectable: false });
        }
        for (const row of albumRows)
            items.push({ key: row.key, kind: 'row', row, selectable: true });
        if (a.state === 'failed' && b.state === 'failed') {
            items.push({ key: 'retry:both', kind: 'retry', selectable: true, which: 'both' });
        } else if (a.state === 'failed') {
            items.push({
                key: 'retry:artists',
                kind: 'retry',
                selectable: true,
                which: 'artists',
            });
        } else if (b.state === 'failed') {
            items.push({ key: 'retry:albums', kind: 'retry', selectable: true, which: 'albums' });
        }
    }

    if (opts.sound) items.push({ key: 'sound', kind: 'sound', selectable: true });
    items.push({ key: 'footer', kind: 'footer', selectable: true });
    return { items, outsideHeader, outsideLooking, visible: true };
};
