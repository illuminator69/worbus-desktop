import clsx from 'clsx';
import { useCallback, useEffect, useMemo, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { createSearchParams, useNavigate, useSearchParams } from 'react-router';

import styles from './search-page.module.css';

import { NativeScrollArea } from '/@/renderer/components/native-scroll-area/native-scroll-area';
import { useNativeScrollPersist } from '/@/renderer/components/native-scroll-area/use-native-scroll-persist';
import { RecentSearches } from '/@/renderer/features/search/components/recent-searches';
import { SearchGroups } from '/@/renderer/features/search/components/search-groups';
import { searchRowPath } from '/@/renderer/features/search/components/search-row-path';
import { SoundRow } from '/@/renderer/features/search/components/sound-row';
import { useSearchData } from '/@/renderer/features/search/hooks/use-search-data';
import { pushRecent } from '/@/renderer/features/search/model/recent';
import {
    allViewGroups,
    type GroupType,
    nothingWasAskedOutside,
    PAGE_CAPS,
    pageHasNothingToDraw,
    type Row,
    type Scope,
    searchPhase,
    type TypeFilter,
    typeGroups,
} from '/@/renderer/features/search/model/search-model';
import { AnimatedPage } from '/@/renderer/features/shared/components/animated-page';
import { useIsMobile } from '/@/renderer/hooks/use-is-mobile';
import { AppRoute } from '/@/renderer/router/routes';
import { useAppStore, useAppStoreActions } from '/@/renderer/store';
import chipStyles from '/@/shared/components/chip/chip.module.css';
import { Icon } from '/@/shared/components/icon/icon';
import { TextInput } from '/@/shared/components/text-input/text-input';
import { Tooltip } from '/@/shared/components/tooltip/tooltip';
import { type Song } from '/@/shared/types/domain-types';

const TYPES: TypeFilter[] = ['all', 'artists', 'albums', 'songs', 'playlists'];
const SCOPES: Scope[] = ['everything', 'library', 'outside'];
const VIEWS = [
    { icon: 'layoutList', label: 'viewRows', value: 'rows' },
    { icon: 'layoutGrid', label: 'viewCards', value: 'cards' },
] as const;

export const SearchPage = () => {
    const { t } = useTranslation();
    const navigate = useNavigate();
    const [params, setParams] = useSearchParams();
    const isMobile = useIsMobile();
    const view = useAppStore((s) => s.searchView);
    const recents = useAppStore((s) => s.recentSearches);
    const { setRecentSearches, setSearchView } = useAppStoreActions();

    const scrollAreaRef = useRef<HTMLDivElement>(null);
    useNativeScrollPersist({ enabled: true, scrollRef: scrollAreaRef });

    const query = params.get('query') ?? '';
    const type = (TYPES as string[]).includes(params.get('type') ?? '')
        ? (params.get('type') as TypeFilter)
        : 'all';
    const scope = (SCOPES as string[]).includes(params.get('scope') ?? '')
        ? (params.get('scope') as Scope)
        : 'everything';

    const data = useSearchData(query, { caps: PAGE_CAPS, enabled: query.trim() !== '' });

    // A query the page was opened with joins the recent searches (not every keystroke after).
    useEffect(() => {
        if (query.trim()) setRecentSearches(pushRecent(recents, query));
        // eslint-disable-next-line react-hooks/exhaustive-deps -- only when the page opens
    }, []);

    const setParam = useCallback(
        (key: string, value: null | string) =>
            setParams(
                (prev) => {
                    const p = new URLSearchParams(prev);
                    if (value && value !== 'all' && value !== 'everything') p.set(key, value);
                    else p.delete(key);
                    return p;
                },
                { replace: true },
            ),
        [setParams],
    );

    const groups = useMemo(() => {
        const library = data.library.state === 'done' ? data.library.items : null;
        const all = typeGroups(
            library ?? { albums: [], artists: [], playlists: [], songs: [] },
            data.outside,
            type,
            scope,
            PAGE_CAPS,
        );
        // All shows a few rows per group with a "See all"; a typed chip keeps the long lists.
        return type === 'all' ? allViewGroups(all) : all;
    }, [data.library, data.outside, scope, type]);

    // A result opened or played from the page joins the recent searches, as one from the panel does.
    const rememberQuery = useCallback(() => {
        if (query.trim()) setRecentSearches(pushRecent(recents, query));
    }, [query, recents, setRecentSearches]);

    const seeAll = useCallback(
        (groupType: GroupType) => {
            rememberQuery();
            setParam('type', groupType);
            // OverlayScrollbars moves the content into a viewport child; that child scrolls.
            const viewport = scrollAreaRef.current?.children[0];
            if (viewport instanceof HTMLElement) viewport.scrollTo({ top: 0 });
        },
        [rememberQuery, setParam],
    );

    const phase = searchPhase(data.library, data.outside);

    const pathFor = useCallback(
        (row: Row) =>
            searchRowPath(row, {
                albumIdOfSong: (id) => (data.entities[`song:${id}`] as Song | undefined)?.albumId,
                libraryAlbumIdByRgid: (rgid) =>
                    data.library.state === 'done'
                        ? data.library.items.albums.find((a) => a.rgid === rgid)?.id
                        : undefined,
            }),
        [data.entities, data.library],
    );

    const label = (k: string) =>
        t(
            `naviConnect.search.${
                {
                    albums: 'typeAlbums',
                    all: 'typeAll',
                    artists: 'typeArtists',
                    everything: 'scopeEverything',
                    library: 'scopeLibrary',
                    outside: 'scopeOutside',
                    playlists: 'typePlaylists',
                    songs: 'typeSongs',
                }[k]
            }`,
        );

    return (
        <AnimatedPage>
            <NativeScrollArea noHeader ref={scrollAreaRef}>
                <div className={styles.page}>
                    {isMobile && (
                        <TextInput
                            leftSection={<Icon icon="search" />}
                            onChange={(e) => setParam('query', e.currentTarget.value)}
                            placeholder={t('naviConnect.search.placeholder')}
                            value={query}
                        />
                    )}
                    {query.trim() === '' ? (
                        <RecentSearches
                            onPick={(q) =>
                                navigate(
                                    { search: createSearchParams({ query: q }).toString() },
                                    { replace: true },
                                )
                            }
                        />
                    ) : (
                        <>
                            <div className={styles.controls}>
                                <div className={styles.chips}>
                                    {TYPES.map((k) => (
                                        <button
                                            aria-pressed={type === k}
                                            className={clsx(chipStyles.chip, styles.chip)}
                                            key={k}
                                            onClick={() => setParam('type', k)}
                                            type="button"
                                        >
                                            {label(k)}
                                        </button>
                                    ))}
                                </div>
                                <div className={styles.grow} />
                                <div className={styles.chips}>
                                    {SCOPES.map((k) => (
                                        <button
                                            aria-pressed={scope === k}
                                            className={clsx(chipStyles.chip, styles.chip)}
                                            key={k}
                                            onClick={() => setParam('scope', k)}
                                            type="button"
                                        >
                                            {label(k)}
                                        </button>
                                    ))}
                                </div>
                                <div className={styles.viewSwitch}>
                                    {VIEWS.map((v) => (
                                        <Tooltip
                                            key={v.value}
                                            label={t(`naviConnect.search.${v.label}`)}
                                        >
                                            <button
                                                aria-label={t(`naviConnect.search.${v.label}`)}
                                                aria-pressed={view === v.value}
                                                className={clsx(
                                                    chipStyles.chip,
                                                    styles.chip,
                                                    styles.iconChip,
                                                )}
                                                onClick={() => setSearchView(v.value)}
                                                type="button"
                                            >
                                                <Icon icon={v.icon} size="md" />
                                            </button>
                                        </Tooltip>
                                    ))}
                                </div>
                            </div>
                            {data.library.state === 'failed' && (
                                <div className={styles.empty}>
                                    {t('naviConnect.search.couldntLoadLibrary')}
                                </div>
                            )}
                            {phase === 'nothingAnywhere' ||
                            (data.library.state !== 'failed' &&
                                pageHasNothingToDraw(phase, groups)) ? (
                                <div className={styles.empty}>
                                    {t(
                                        phase !== 'nothingAnywhere'
                                            ? 'naviConnect.search.pageNothingHere'
                                            : nothingWasAskedOutside(data.outside)
                                              ? 'naviConnect.search.pageNothing'
                                              : 'naviConnect.search.pageNothingInLibrary',
                                        { query: query.trim() },
                                    )}
                                </div>
                            ) : (
                                <>
                                    {type === 'all' && (
                                        <SoundRow
                                            onOpen={() =>
                                                navigate({
                                                    pathname: AppRoute.SOUND_SEARCH,
                                                    search: createSearchParams({
                                                        query: query.trim(),
                                                    }).toString(),
                                                })
                                            }
                                            query={query}
                                            standalone
                                        />
                                    )}
                                    <SearchGroups
                                        data={data}
                                        groups={groups}
                                        onOpened={rememberQuery}
                                        onSeeAll={seeAll}
                                        pathFor={pathFor}
                                        query={query}
                                        view={view}
                                    />
                                </>
                            )}
                        </>
                    )}
                </div>
            </NativeScrollArea>
        </AnimatedPage>
    );
};
