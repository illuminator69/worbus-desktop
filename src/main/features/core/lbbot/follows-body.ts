import type {
    LbBotFollow,
    LbBotFollowAutoMeans,
    LbBotFollowLast,
    LbBotFollowRelease,
    LbBotFollows,
    LbBotFollowState,
    LbBotFollowType,
    LbBotFollowWrite,
} from '../../../../shared/types/lbbot-types.ts';

/**
 * Follow an artist (I-007): `GET /lb/follows`'s answer as main hands it to the renderer
 * (`follows-body.harness.ts`). Pure. Each write answers the same body plus `ok`, read the same
 * way. Allowlisted: only the contract's fields cross, with defaults for an absent one.
 */

type Json = Record<string, unknown>;

const str = (value: unknown): string => (typeof value === 'string' ? value : '');
const num = (value: unknown): number => {
    const n = typeof value === 'string' ? Number(value) : (value as number);
    return Number.isFinite(n) ? n : 0;
};
const numOrNull = (value: unknown): null | number =>
    typeof value === 'number' && Number.isFinite(value) ? value : null;
const obj = (value: unknown): Json | null =>
    value && typeof value === 'object' && !Array.isArray(value) ? (value as Json) : null;

const MBID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

const STATES: readonly LbBotFollowState[] = [
    'added',
    'out',
    'owned',
    'removed',
    'upcoming',
    'waiting',
];
export const FOLLOW_TYPES: readonly LbBotFollowType[] = ['Album', 'EP', 'Single'];
const DEFAULT_TYPES: LbBotFollowType[] = ['Album', 'EP'];
const MEANS: readonly LbBotFollowAutoMeans[] = ['add', 'ask', 'list'];

/** A state this app does not know reads `out`: shown, claiming nothing was added. */
const stateOf = (value: unknown): LbBotFollowState =>
    STATES.includes(value as LbBotFollowState) ? (value as LbBotFollowState) : 'out';

const typesOf = (value: unknown): LbBotFollowType[] => {
    const types = Array.isArray(value) ? FOLLOW_TYPES.filter((type) => value.includes(type)) : [];
    return types.length > 0 ? types : [...DEFAULT_TYPES];
};

const lastOf = (value: unknown): LbBotFollowLast | null => {
    const r = obj(value);
    if (!r || !str(r.rgid)) return null;
    return {
        releaseDate: str(r.releaseDate),
        rgid: str(r.rgid),
        state: stateOf(r.state),
        title: str(r.title),
        type: str(r.type),
    };
};

const followOf = (value: unknown): LbBotFollow[] => {
    const f = obj(value);
    const mbid = str(f?.mbid).trim().toLowerCase();
    if (!f || !MBID_RE.test(mbid)) return [];
    return [
        {
            artistId: str(f.artistId),
            auto: f.auto === true,
            followedAt: num(f.followedAt),
            last: lastOf(f.last),
            mbid,
            name: str(f.name),
            types: typesOf(f.types),
        },
    ];
};

const releaseOf = (value: unknown): LbBotFollowRelease[] => {
    const r = obj(value);
    if (!r || !str(r.rgid)) return [];
    return [
        {
            artist: str(r.artist),
            artistMbid: str(r.artistMbid).toLowerCase(),
            coverUrl: str(r.coverUrl),
            note: str(r.note),
            releaseDate: str(r.releaseDate),
            rgid: str(r.rgid),
            state: stateOf(r.state),
            title: str(r.title),
            type: str(r.type),
        },
    ];
};

/** The follows answer, or null when the body is not an object (no answer to read). */
export const followsBody = (data: unknown): LbBotFollows | null => {
    const d = obj(data);
    if (!d) return null;
    return {
        autoAddOn: d.autoAddOn !== false,
        autoMeans: MEANS.includes(d.autoMeans as LbBotFollowAutoMeans)
            ? (d.autoMeans as LbBotFollowAutoMeans)
            : 'add',
        checkedAt: numOrNull(d.checkedAt),
        follows: Array.isArray(d.follows) ? d.follows.flatMap(followOf) : [],
        intervalSeconds: num(d.intervalSeconds) || 86400,
        lastError: str(d.lastError),
        lastErrorAt: numOrNull(d.lastErrorAt),
        max: num(d.max) || 500,
        releases: Array.isArray(d.releases) ? d.releases.flatMap(releaseOf) : [],
    };
};

/** `POST /lb/follows`'s body: `mbid` and only the keys given (lb-bot changes only those). */
export const followsSetBody = (args: LbBotFollowWrite): Json & LbBotFollowWrite => {
    const name = (args.name ?? '').trim().slice(0, 200);
    return {
        mbid: args.mbid,
        ...(name ? { name } : {}),
        ...(args.types ? { types: args.types } : {}),
        ...(typeof args.auto === 'boolean' ? { auto: args.auto } : {}),
    };
};
