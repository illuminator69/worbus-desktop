import assert from 'node:assert/strict';
import test from 'node:test';

import type { LbBotGapSource } from '../../../../shared/types/lbbot-types.ts';
import type { ActiveFill } from '../stores/active-fills.store.ts';

import { albumDownloadBody, overruleShape } from '../../../../shared/utils/lbbot-album-wire.ts';
import {
    type AlbumDownloadArgs,
    cardAnywayArgs,
    keptAsk,
    pickedDownload,
    pickedRequestArgs,
} from './download-anyway-request.ts';

/**
 * B-650 (contract C-1, C-8): the two "Download it anyway" requests, decided outside the hooks so a
 * harness reaches them. The card's sends no source at all; a flagged picker row never sends a
 * plain download.
 *
 *     node --test src/renderer/features/lbbot/utils/download-anyway-request.harness.ts
 */

/** The wire as preload hands it to main (`downloadAlbum` in `src/preload/lbbot.ts`), then main's body. */
const wire = (rgid: string, args: AlbumDownloadArgs) =>
    albumDownloadBody({
        allFiles: args.allFiles,
        allowMp3: args.allowMp3,
        artist: args.edition?.artist,
        excludeUsers: args.excludeUsers,
        overruleNames: args.overruleNames,
        quality: args.quality,
        releaseMbid: args.edition?.releaseMbid,
        rgid,
        sourceFolder: args.source?.folder,
        sourceUsername: args.source?.peer,
        title: args.edition?.title,
        totalTracks: args.edition?.totalTracks,
    });

const shape = (args: AlbumDownloadArgs) =>
    overruleShape({
        overruleNames: args.overruleNames,
        sourceFolder: args.source?.folder,
        sourceUsername: args.source?.peer,
    });

/** A refused fill that had a peer, a folder, excluded peers and all files: none may ride along. */
const refusedFill = {
    album: 'Album',
    allFiles: true,
    allowMp3: true,
    artist: 'Artist',
    edition: { artist: 'Artist', releaseMbid: 'rel', title: 'Album', totalTracks: 6 },
    excludedPeers: ['carol'],
    otherSourceExcludes: ['bob', 'carol'],
    quality: 'flac-any',
    refusal: 'other_versions',
    releaseMbid: 'rel',
    rgid: 'rg',
    settled: true,
    sourceFolder: 'Music\\Artist\\Album',
    sourcePeer: 'bob',
    startedAt: 1,
} as unknown as ActiveFill;

test('C-1 (second shape): the card asks with no source field at all', () => {
    const args = cardAnywayArgs(refusedFill);
    assert.equal(args.overruleNames, true);
    assert.equal(args.source, undefined);
    assert.equal(args.excludeUsers, undefined);
    assert.equal(args.allFiles, undefined);
    assert.equal(shape(args), 'card');
    const body = wire('rg', args);
    assert.equal(body.overruleNames, true);
    for (const key of ['sourceUsername', 'sourceFolder', 'excludeUsers', 'allFiles']) {
        assert.equal(key in body, false, key);
    }
});

test('C-1 (second shape): the card keeps the pressing, the quality and the MP3 opt-in', () => {
    const args = cardAnywayArgs(refusedFill);
    assert.deepEqual(args.names, { album: 'Album', artist: 'Artist' });
    const body = wire('rg', args);
    assert.equal(body.release_mbid, 'rel');
    assert.equal(body.quality, 'flac-any');
    assert.equal(body.allowMp3, true);
    assert.equal(cardAnywayArgs({ ...refusedFill, allowMp3: undefined }).allowMp3, false);
});

const row = (over: Partial<LbBotGapSource> = {}) =>
    ({
        albumMatchOk: true,
        coverageFull: false,
        fileCount: 8,
        folder: 'Music\\Artist\\Album (Live)',
        id: 2,
        otherVersions: true,
        peer: 'dave',
        recommended: false,
        ...over,
    }) as LbBotGapSource;

const context = {
    edition: { artist: 'Artist', releaseMbid: 'rel', title: 'Album', totalTracks: 6 },
    names: { album: 'Album', artist: 'Artist' },
    quality: '',
};

test('C-8: a flagged picker row offers only "Download it anyway…", with both source fields', () => {
    const flagged = row();
    const pick = pickedDownload(flagged);
    assert.equal(pick.action, 'downloadAnyway');
    assert.equal(pick.options.overruleNames, true);
    assert.equal(pick.options.source, flagged);
    const args = pickedRequestArgs(flagged, pick.options, context);
    assert.equal(shape(args), 'picked');
    const body = wire('rg', args);
    assert.equal(body.overruleNames, true);
    assert.equal(body.sourceUsername, 'dave');
    assert.equal(body.sourceFolder, 'Music\\Artist\\Album (Live)');
    assert.equal('allFiles' in body, false);
});

test('C-1: an unflagged picker row is the plain download, never the override', () => {
    for (const plain of [row({ otherVersions: false }), row({ otherVersions: undefined })]) {
        const pick = pickedDownload(plain);
        assert.equal(pick.action, 'download');
        assert.equal('overruleNames' in pick.options, false);
        const body = wire('rg', pickedRequestArgs(plain, pick.options, context));
        assert.equal('overruleNames' in body, false);
        assert.equal(body.sourceUsername, 'dave');
    }
});

test('the picker request is what the hook always sent: the card, its quality, edition and names', () => {
    const source = row({ otherVersions: false });
    const args = pickedRequestArgs(
        source,
        { allFiles: true, source },
        { ...context, quality: 'mp3-320' },
    );
    assert.deepEqual(args, {
        allFiles: true,
        allowMp3: false,
        edition: context.edition,
        excludeUsers: undefined,
        names: context.names,
        overruleNames: false,
        quality: 'mp3-320',
        source: { folder: source.folder, peer: 'dave' },
    });
});

test('a question about a failed download does not come back by itself (M9)', () => {
    const first = JSON.stringify(['k', 'failed', 'x']);
    const retried = JSON.stringify(['k', 'queued', '']);
    let asked = keptAsk(first, first, true);
    assert.equal(asked, first);
    // Retried elsewhere, then failed again with the very same words: nobody asked this time.
    asked = keptAsk(asked, retried, true);
    asked = keptAsk(asked, first, true);
    assert.equal(asked, '');
    // The same for downloading turned off and on again.
    assert.equal(keptAsk(keptAsk(first, first, false), first, true), '');
});
