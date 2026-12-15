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
import { Button } from '/@/shared/components/button/button';
import { Icon } from '/@/shared/components/icon/icon';
import { SegmentedControl } from '/@/shared/components/segmented-control/segmented-control';
import { TextInput } from '/@/shared/components/text-input/text-input';
import { type Song } from '/@/shared/types/domain-types';

const TYPES: TypeFilter[] = ['all', 'artists', 'albums', 'songs', 'playlists'];
const SCOPES: Scope[] = ['everything', 'library', 'outside'];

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
        return typeGroups(
            library ?? { albums: [], artists: [], playlists: [], songs: [] },
            data.outside,
            type,
            scope,
            PAGE_CAPS,
        );
    }, [data.library, data.outside, scope, type]);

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
                                        <Button
                                            key={k}
                                            onClick={() => setParam('type', k)}
                                            size="compact-sm"
                                            variant={type === k ? 'filled' : 'default'}
                                        >
                                            {label(k)}
                                        </Button>
                                    ))}
                                </div>
                                <div className={styles.grow} />
                                <SegmentedControl
                                    data={SCOPES.map((k) => ({ label: label(k), value: k }))}
                                    onChange={(v) => setParam('scope', v)}
                                    value={scope}
                                />
                                <SegmentedControl
                                    data={[
                                        { label: t('naviConnect.search.viewRows'), value: 'rows' },
                                        {
                                            label: t('naviConnect.search.viewCards'),
                                            value: 'cards',
                                        },
                                    ]}
                                    onChange={(v) => setSearchView(v as 'cards' | 'rows')}
                                    value={view}
                                />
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
                                        />
                                    )}
                                    <SearchGroups
                                        data={data}
                                        groups={groups}
                                        pathFor={pathFor}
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
