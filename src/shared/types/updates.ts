// Update popups (I-086): what the main process tells the renderer about a newer release.

export type UpdateCheckAnswer =
    | { current: string; kind: 'none' }
    | { kind: 'available'; offer: UpdateOffer }
    | { kind: 'failed'; reason: string }
    | { kind: 'off' };

// 'self': this copy can replace itself (the AppImage, an NSIS-installed copy); 'page': it cannot,
// so the popup offers the release page instead of Download.
export type UpdateInstallKind = 'page' | 'self';

export type UpdateOffer = {
    current: string;
    installKind: UpdateInstallKind;
    notes: string;
    pageUrl: string;
    sizeBytes: null | number;
    version: string;
};

export type UpdateProgress =
    | { kind: 'downloading'; percent: number; version: string }
    | { kind: 'failed'; reason: string; version: string }
    | { kind: 'idle' }
    | { kind: 'ready'; version: string };
