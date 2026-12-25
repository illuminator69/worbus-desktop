import type { UpdateOffer, UpdateProgress } from '../../../shared/types/updates.ts';

// Update popups (I-086): what the popup shows for an offer and its download. Pure, for the harness.

export type UpdateModalView = {
    line: string;
    message: null | string;
    primary: null | { action: 'close' | 'download' | 'open-page'; label: string };
    progressPercent: null | number;
    secondary: 'hide' | 'later' | null;
    showSkip: boolean;
    title: string;
};

const OPEN_PAGE = { action: 'open-page', label: 'Open release page' } as const;

const megabytes = (bytes: number) => `${(bytes / 1_000_000).toFixed(1)} MB`;

export function modalViewOf(offer: UpdateOffer, progress: UpdateProgress): UpdateModalView {
    const base = {
        line: `You have ${offer.current}.`,
        message: null,
        progressPercent: null,
        title: `Worbus ${offer.version} is available`,
    };
    const offerView: UpdateModalView = {
        ...base,
        primary: OPEN_PAGE,
        secondary: 'later',
        showSkip: true,
    };
    if (offer.installKind === 'page') return offerView;

    const mine = progress.kind !== 'idle' && progress.version === offer.version ? progress : null;
    if (mine?.kind === 'downloading') {
        return {
            ...base,
            primary: null,
            progressPercent: mine.percent,
            secondary: 'hide',
            showSkip: false,
        };
    }
    if (mine?.kind === 'ready') {
        return {
            ...base,
            message: 'Ready. Installs when you quit Worbus.',
            primary: { action: 'close', label: 'OK' },
            secondary: null,
            showSkip: false,
        };
    }
    if (mine?.kind === 'failed') {
        return {
            ...offerView,
            message: mine.reason,
            primary: { action: 'download', label: 'Try again' },
        };
    }
    return {
        ...offerView,
        primary: {
            action: 'download',
            label: offer.sizeBytes ? `Download (${megabytes(offer.sizeBytes)})` : 'Download',
        },
    };
}

/** After Hide, bring the popup back once when that download finishes or fails. */
export function shouldReopen(
    hiddenVersion: null | string,
    progress: UpdateProgress,
    shown: ReadonlySet<string>,
): boolean {
    if (hiddenVersion === null) return false;
    if (progress.kind !== 'ready' && progress.kind !== 'failed') return false;
    if (progress.version !== hiddenVersion) return false;
    return !shown.has(`${progress.version}:${progress.kind}`);
}
