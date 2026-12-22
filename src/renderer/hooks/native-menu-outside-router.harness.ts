import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

/**
 * Found in the walk: `NativeMenuSyncEffect` is rendered by `App`, above `<HashRouter>`, so a router hook
 * in `useNativeMenuSync` (the menu's "Search..." went through `useOpenSearch`, which calls
 * `useNavigate`) threw at start and left the window blank. The menu hook must stay router-free.
 *
 *     node --test src/renderer/hooks/native-menu-outside-router.harness.ts
 */

test('theNativeMenuHookUsesNoRouterHook', () => {
    const src = readFileSync(new URL('./use-native-menu-sync.tsx', import.meta.url), 'utf8');
    assert.doesNotMatch(src, /useOpenSearch|useNavigate|useLocation|useSearchParams/);
    assert.match(src, /openSearchPage\(\)/);
    assert.match(src, /openSettingsPage\(\)/);
});

test('openSearchPageIsAPlainFunction', () => {
    const src = readFileSync(
        new URL('../features/search/hooks/use-open-search.ts', import.meta.url),
        'utf8',
    );
    assert.match(src, /export const openSearchPage = \(/);
});

test('openSettingsPageIsAPlainFunction', () => {
    const src = readFileSync(
        new URL('../features/settings/utils/open-settings-page.ts', import.meta.url),
        'utf8',
    );
    assert.match(src, /export const openSettingsPage = \(/);
    assert.doesNotMatch(src, /openModal|openContextModal|useNavigate/);
});
