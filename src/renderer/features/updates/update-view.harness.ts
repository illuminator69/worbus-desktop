import assert from 'node:assert/strict';
import test from 'node:test';

import type { UpdateOffer, UpdateProgress } from '../../../shared/types/updates.ts';

import { modalViewOf, shouldReopen } from './update-view.ts';

/**
 * Update popups (I-086), desktop D3:  node --test src/renderer/features/updates/update-view.harness.ts
 *
 * What the popup shows for each state of the offer and its download, in the plan's exact words.
 */

const offer = (over: Partial<UpdateOffer> = {}): UpdateOffer => ({
    current: '0.9.0',
    installKind: 'self',
    notes: 'Notes',
    pageUrl: 'https://github.com/illuminator69/worbus-desktop/releases/tag/v0.9.1',
    sizeBytes: 38_000_000,
    version: '0.9.1',
    ...over,
});

const idle: UpdateProgress = { kind: 'idle' };

test('self_idle_offers_download_with_size', () => {
    const view = modalViewOf(offer(), idle);
    assert.equal(view.title, 'Worbus 0.9.1 is available');
    assert.equal(view.line, 'You have 0.9.0.');
    assert.deepEqual(view.primary, { action: 'download', label: 'Download (38.0 MB)' });
    assert.equal(view.secondary, 'later');
    assert.equal(view.showSkip, true);
    assert.equal(view.progressPercent, null);
    assert.equal(view.message, null);
    assert.deepEqual(modalViewOf(offer({ sizeBytes: null }), idle).primary, {
        action: 'download',
        label: 'Download',
    });
    assert.equal(
        modalViewOf(offer({ sizeBytes: 123_456_789 }), idle).primary?.label,
        'Download (123.5 MB)',
    );
});

test('self_downloading_shows_percent_and_hide_only', () => {
    const view = modalViewOf(offer(), { kind: 'downloading', percent: 64, version: '0.9.1' });
    assert.equal(view.primary, null);
    assert.equal(view.secondary, 'hide');
    assert.equal(view.progressPercent, 64);
    assert.equal(view.showSkip, false);
});

test('self_ready_says_when_it_installs', () => {
    const view = modalViewOf(offer(), { kind: 'ready', version: '0.9.1' });
    assert.equal(view.message, 'Ready. Installs when you quit Worbus.');
    assert.deepEqual(view.primary, { action: 'close', label: 'OK' });
    assert.equal(view.secondary, null);
    assert.equal(view.showSkip, false);
    assert.equal(view.progressPercent, null);
});

// Final review #4: a failed download (a blip, the 60 s stall) must be retryable without a restart.
test('self_failed_offers_try_again', () => {
    const view = modalViewOf(offer(), {
        kind: 'failed',
        reason: "Couldn't download this update",
        version: '0.9.1',
    });
    assert.equal(view.message, "Couldn't download this update");
    assert.deepEqual(view.primary, { action: 'download', label: 'Try again' });
    assert.equal(view.secondary, 'later');
    assert.equal(view.showSkip, true);
});

test('page_copies_always_offer_the_release_page', () => {
    for (const progress of [idle, { kind: 'ready', version: '0.9.1' } as UpdateProgress]) {
        const view = modalViewOf(offer({ installKind: 'page' }), progress);
        assert.deepEqual(view.primary, { action: 'open-page', label: 'Open release page' });
        assert.equal(view.secondary, 'later');
        assert.equal(view.showSkip, true);
        assert.equal(view.message, null);
    }
});

test('progress_of_another_version_reads_as_idle', () => {
    const view = modalViewOf(offer(), { kind: 'ready', version: '0.9.0' });
    assert.equal(view.primary?.action, 'download');
    assert.equal(view.message, null);
});

test('reopens_once_after_hide_on_ready_or_failed', () => {
    const shown = new Set<string>();
    const ready: UpdateProgress = { kind: 'ready', version: '0.9.1' };
    assert.equal(shouldReopen(null, ready, shown), false);
    assert.equal(
        shouldReopen('0.9.1', { kind: 'downloading', percent: 5, version: '0.9.1' }, shown),
        false,
    );
    assert.equal(shouldReopen('0.9.2', ready, shown), false);
    assert.equal(shouldReopen('0.9.1', ready, shown), true);
    assert.equal(
        shouldReopen('0.9.1', { kind: 'failed', reason: 'x', version: '0.9.1' }, shown),
        true,
    );
    shown.add('0.9.1:ready');
    assert.equal(shouldReopen('0.9.1', ready, shown), false);
});
