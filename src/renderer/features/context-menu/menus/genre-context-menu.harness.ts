import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

/**
 * B-684:  node --test src/renderer/features/context-menu/menus/genre-context-menu.harness.ts
 *
 * The genre menu said its ids were albums', so Play and Add to playlist found no songs.
 */
test('a_genre_menu_acts_on_a_genre', () => {
    const source = readFileSync(new URL('./genre-context-menu.tsx', import.meta.url), 'utf8');
    assert.doesNotMatch(source, /LibraryItem\.ALBUM/);
    assert.match(source, /<PlayAction ids=\{ids\} itemType=\{LibraryItem\.GENRE\}/);
    assert.match(source, /<AddToPlaylistAction items=\{ids\} itemType=\{LibraryItem\.GENRE\}/);
});
