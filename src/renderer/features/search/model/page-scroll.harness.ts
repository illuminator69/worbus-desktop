import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

/**
 * Task 1 of the 2026-12-15 fix round:  node --test src/renderer/features/search/model/page-scroll.harness.ts
 *
 * AnimatedPage clips overflow, so a page that does not bring its own scroll area cannot be wheeled
 * (the search page, the Browse hub and the sound results page did not). Each page below renders a
 * scroll area (the JSX tag, not the import) and keeps its place on Back through
 * useNativeScrollPersist. genres-route.tsx joins the list in Task 6 if it does not go through
 * ForkListPage.
 */

const ROOT = new URL('../../../', import.meta.url);
const FILES = [
    'features/search/components/search-page.tsx',
    'features/search/routes/sound-search-route.tsx',
    'features/browse/routes/browse-route.tsx',
    'features/shared/components/fork-list-page.tsx',
];

test('search and Browse pages scroll and keep their place', () => {
    for (const rel of FILES) {
        const src = readFileSync(new URL(rel, ROOT), 'utf8');
        assert.match(src, /<(NativeScrollArea|ScrollArea)[\s>]/, `${rel} renders a scroll area`);
        assert.match(src, /useNativeScrollPersist\(/, `${rel} calls useNativeScrollPersist(`);
    }
});
