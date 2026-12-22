import type { LbBotGapSource, LbBotResolvedEdition } from '../../../../shared/types/lbbot-types.ts';
import type { ActiveFill } from '../stores/active-fills.store.ts';

import { sourceAction } from '../components/source-cards-model.ts';

/**
 * B-650 (contract C-1, C-8): what the two "Download it anyway" requests carry, decided here rather
 * than in the hooks so `download-anyway-request.harness.ts` reaches them. The hooks pass the result
 * to `startAlbumDownloadWith` unchanged.
 */

/** `startAlbumDownload`'s arguments after the rgid, by name. */
export interface AlbumDownloadArgs {
    allFiles?: boolean;
    allowMp3?: boolean;
    edition?: LbBotResolvedEdition;
    excludeUsers?: string[];
    names?: { album?: string; artist?: string };
    overruleNames?: boolean;
    quality?: string;
    source?: { folder: string; peer: string };
}

/**
 * The failure card's request (C-1's second shape): no source fields at all, so lb-bot forces the
 * folder it refused for this release. Never the fill's peer, excluded peers or all files. The
 * pressing, quality and MP3 opt-in the fill was asked with ride along.
 */
export const cardAnywayArgs = (fill: ActiveFill): AlbumDownloadArgs => ({
    allFiles: undefined,
    allowMp3: fill.allowMp3 === true,
    edition: fill.edition,
    excludeUsers: undefined,
    names: { album: fill.album, artist: fill.artist },
    overruleNames: true,
    quality: fill.quality,
    source: undefined,
});

/**
 * The failure card's question, kept while it is about the row as it stands: '' once the row has
 * changed or downloading is off, so the same failure later is asked about again only when pressed.
 */
export const keptAsk = (asked: string, stands: string, downloadsShown: boolean): string =>
    downloadsShown && asked === stands ? asked : '';

/** What the picker's Download asks for (`AlbumRequest.download`'s options). */
export interface PickerDownloadOptions {
    allFiles?: boolean;
    allowMp3?: boolean;
    /** "Download it anyway" this card (C-1's first shape): pressed under the card's own warning. */
    overruleNames?: boolean;
    source?: LbBotGapSource;
}

/**
 * The chosen card's action and what it asks: a row named as other versions offers only "Download
 * it anyway…" (the warning stands above the button) and asks with `overruleNames`; any other row is the
 * plain download.
 */
export const pickedDownload = (
    source: LbBotGapSource,
): { action: 'download' | 'downloadAnyway'; options: PickerDownloadOptions } => {
    const action = sourceAction(source);
    return {
        action,
        options: action === 'downloadAnyway' ? { overruleNames: true, source } : { source },
    };
};

/** The picker's request (C-1's first shape when asked anyway): always the card's peer and folder. */
export const pickedRequestArgs = (
    source: Pick<LbBotGapSource, 'folder' | 'peer'>,
    options: PickerDownloadOptions,
    context: {
        edition?: LbBotResolvedEdition;
        names: { album?: string; artist?: string };
        quality?: string;
    },
): AlbumDownloadArgs => ({
    allFiles: options.allFiles === true,
    allowMp3: options.allowMp3 === true,
    edition: context.edition,
    excludeUsers: undefined,
    names: context.names,
    overruleNames: options.overruleNames === true,
    quality: context.quality,
    source: { folder: source.folder, peer: source.peer },
});
