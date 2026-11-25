/**
 * I-006: the Fresh feed's scopes, as pure functions over the rows.
 *
 * `artistPlays` is lb-bot's all-time count of plays by the row's artists in its
 * listens mirror: 0 when none, and ALSO 0 while the mirror is off or importing.
 * A row from an lb-bot older than the field has no `artistPlays` at all — that is
 * how the third scope knows to stay hidden instead of showing an empty list.
 */

import { isFollowed } from './follows.ts';

/** `following` (I-007): rows by an artist the caller follows (the app's own mark, Ruling 2). */
export type FreshScopeValue = 'all' | 'following' | 'mine' | 'plays';

interface ScopedRow {
    /** Absent on a row that names no MusicBrainz artist: never followed. */
    artistMbids?: readonly string[];
    artistOwned: boolean;
    artistPlays?: number;
    releaseDate: string;
}

/** Any row carries the field (even as 0): this lb-bot knows about listens. */
export const hasArtistPlays = (
    rows: readonly Pick<ScopedRow, 'artistPlays'>[] | undefined,
): boolean => !!rows?.some((row) => (row.artistPlays ?? 0) > 0);

/** A persisted `plays` scope with nothing able to support it reads as `mine`
 *  rather than as an empty page with no way to leave it; so does `following` while the follows
 *  read is absent, older or empty. */
export const scopeInEffect = (
    scope: FreshScopeValue,
    playsAvailable: boolean,
    followingAvailable = false,
): FreshScopeValue => {
    if (scope === 'plays' && !playsAvailable) return 'mine';
    if (scope === 'following' && !followingAvailable) return 'mine';
    return scope;
};

export const applyFreshScope = <T extends ScopedRow>(
    rows: readonly T[],
    scope: FreshScopeValue,
    followed: ReadonlySet<string> = new Set(),
): T[] => {
    if (scope === 'all') return [...rows];
    if (scope === 'mine') return rows.filter((row) => row.artistOwned);
    if (scope === 'following') {
        return rows.filter((row) => isFollowed({ artistMbids: row.artistMbids ?? [] }, followed));
    }
    return rows
        .filter((row) => (row.artistPlays ?? 0) > 0)
        .sort(
            (a, b) =>
                (b.artistPlays ?? 0) - (a.artistPlays ?? 0) ||
                (b.releaseDate || '').localeCompare(a.releaseDate || ''),
        );
};
