import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { createSearchParams, useLocation, useNavigate, useSearchParams } from 'react-router';

import styles from './search-box.module.css';

import { QuickPanel } from '/@/renderer/features/search/components/quick-panel';
import { searchRowPath } from '/@/renderer/features/search/components/search-row-path';
import { SoundRow } from '/@/renderer/features/search/components/sound-row';
import { useClapProbe } from '/@/renderer/features/search/hooks/use-clap-probe';
import { useSearchData } from '/@/renderer/features/search/hooks/use-search-data';
import { soundRowShown } from '/@/renderer/features/search/model/clap-reason';
import {
    optionId,
    PANEL_LISTBOX_ID,
    type PanelKey,
    panelKeys,
} from '/@/renderer/features/search/model/panel-keys';
import { buildPanelModel } from '/@/renderer/features/search/model/panel-rows';
import { pushRecent } from '/@/renderer/features/search/model/recent';
import {
    isInsideSearch,
    openAfterRoute,
    SEARCH_FIELD_ID,
} from '/@/renderer/features/search/model/search-focus';
import { PANEL_CAPS, type Row, rowHasMenu } from '/@/renderer/features/search/model/search-model';
import { useLibraryContextMenu } from '/@/renderer/features/shared/hooks/use-library-context-menu';
import { AppRoute } from '/@/renderer/router/routes';
import { useAppStore, useAppStoreActions, useHotkeySettings } from '/@/renderer/store';
import { ActionIcon } from '/@/shared/components/action-icon/action-icon';
import { Icon } from '/@/shared/components/icon/icon';
import { Kbd } from '/@/shared/components/kbd/kbd';
import { TextInput } from '/@/shared/components/text-input/text-input';
import { type Song } from '/@/shared/types/domain-types';

const MOD_LABEL = /Mac/i.test(navigator.platform) ? '⌘ K' : 'Ctrl K';

/** Browse is selected on its own pages (Genres is one of them) and on Fresh and Explore. */
export const isBrowsePath = (pathname: string): boolean =>
    pathname.startsWith('/browse') ||
    pathname === AppRoute.EXPLORE ||
    pathname.startsWith('/fresh');

/**
 * The top bar's field and the quick panel under it. The text is the page's query on the search page
 * (shared through the URL, the panel stays shut there) and local state everywhere else.
 */
export const SearchBox = () => {
    const { t } = useTranslation();
    const navigate = useNavigate();
    const { pathname } = useLocation();
    const [params, setParams] = useSearchParams();
    const { bindings } = useHotkeySettings();
    const openMenu = useLibraryContextMenu();
    const recents = useAppStore((st) => st.recentSearches);
    const { setRecentSearches } = useAppStoreActions();

    const onPage = pathname === AppRoute.SEARCH_ALL;
    const [text, setText] = useState('');
    const value = onPage ? (params.get('query') ?? '') : text;
    const trimmed = value.trim();

    // R6: text typed in the field is the panel's. Leaving for anything but the search page drops it.
    useEffect(() => {
        if (!onPage) setText('');
    }, [onPage, pathname]);

    const [open, setOpen] = useState(false);
    // B-588: a route change closes the panel, whatever holds focus.
    const [seenPath, setSeenPath] = useState(pathname);
    if (seenPath !== pathname) {
        setSeenPath(pathname);
        setOpen(openAfterRoute(open, seenPath, pathname));
    }
    const [focused, setFocused] = useState(false);
    const [highlighted, setHighlighted] = useState<null | string>(null);
    const escCount = useRef(0);
    const [anchor, setAnchor] = useState<HTMLDivElement | null>(null);
    const inputRef = useRef<HTMLInputElement | null>(null);

    const probe = useClapProbe();
    const soundShown = soundRowShown(probe.data?.reason);
    const data = useSearchData(value, { caps: PANEL_CAPS, enabled: !onPage && trimmed !== '' });

    const model = useMemo(
        () =>
            buildPanelModel(data.library, data.outside, {
                artistCap: PANEL_CAPS.artists,
                sound: soundShown,
            }),
        [data.library, data.outside, soundShown],
    );

    const visible = open && !onPage && trimmed !== '' && model.visible;

    const setValue = useCallback(
        (next: string) => {
            if (onPage) {
                setParams(
                    (prev) => {
                        const p = new URLSearchParams(prev);
                        if (next) p.set('query', next);
                        else p.delete('query');
                        return p;
                    },
                    { replace: true },
                );
            } else {
                setText(next);
            }
        },
        [onPage, setParams],
    );

    // A click anywhere outside the field and the panel closes the panel.
    useEffect(() => {
        const onDown = (e: MouseEvent) => {
            if (isInsideSearch(e.target as Element)) return;
            setOpen(false);
            // A close by click counts as the first Escape, so the next one clears the text.
            escCount.current = 1;
        };
        document.addEventListener('mousedown', onDown);
        return () => document.removeEventListener('mousedown', onDown);
    }, []);

    const openPage = useCallback(() => {
        setOpen(false);
        navigate({
            pathname: AppRoute.SEARCH_ALL,
            search: trimmed ? createSearchParams({ query: trimmed }).toString() : '',
        });
    }, [navigate, trimmed]);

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

    const openSound = useCallback(() => {
        if (probe.data?.reason !== 'ok') {
            void probe.refetch();
            return;
        }
        setOpen(false);
        navigate({
            pathname: AppRoute.SOUND_SEARCH,
            search: createSearchParams({ query: trimmed }).toString(),
        });
    }, [navigate, probe, trimmed]);

    const openRow = useCallback(
        (row: Row) => {
            const path = pathFor(row);
            // Opening a result closes the panel and clears the field (the recent search is kept in the list).
            setOpen(false);
            setRecentSearches(pushRecent(recents, trimmed));
            if (path) navigate(path);
            setText('');
        },
        [navigate, pathFor, recents, setRecentSearches, trimmed],
    );

    const onActed = useCallback(() => {
        setOpen(false);
        setRecentSearches(pushRecent(recents, trimmed));
    }, [recents, setRecentSearches, trimmed]);

    const onContextMenu = useCallback(
        (event: React.MouseEvent<HTMLElement>, row: Row) => {
            if (!rowHasMenu(row)) return;
            void openMenu(event, { id: row.id, kind: row.kind });
        },
        [openMenu],
    );

    const retryOutside = (which: 'albums' | 'artists' | 'both') => {
        if (which !== 'albums') data.retryArtists();
        if (which !== 'artists') data.retryAlbums();
    };

    const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
        if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
            e.preventDefault();
            openPage();
            return;
        }
        // Tab leaves the field: the panel goes with it (it would otherwise stay open unfocused).
        if (e.key === 'Tab') {
            setOpen(false);
            return;
        }
        // An IME's Enter or arrows belong to the composition.
        if (e.nativeEvent.isComposing) return;
        if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp' && e.key !== 'Enter' && e.key !== 'Escape')
            return;
        if (e.key === 'Enter' && trimmed === '') return;
        const rows = visible ? model.items : [];
        const result = panelKeys(
            { highlighted, rows },
            e.key as PanelKey,
            visible ? escCount.current : 1,
        );
        // Arrows only belong to the panel while it is drawn; otherwise the caret moves as usual.
        const arrow = e.key === 'ArrowDown' || e.key === 'ArrowUp';
        if (arrow ? visible : e.key !== 'Escape' || trimmed !== '') e.preventDefault();
        setHighlighted(result.highlighted);
        switch (result.action) {
            case 'clear':
                setValue('');
                escCount.current = 0;
                break;
            case 'close':
                setOpen(false);
                escCount.current = 1;
                break;
            case 'open': {
                const item = model.items.find((i) => i.key === result.highlighted);
                if (item?.kind === 'row') openRow(item.row);
                else if (item?.kind === 'sound') openSound();
                else openPage();
                break;
            }
            case 'openPage':
                openPage();
                break;
            case 'retry':
                if (result.which) retryOutside(result.which);
                break;
            default:
        }
    };

    const showHint = bindings.globalSearch?.hotkey === 'mod+k' && !focused && value === '';

    return (
        <div className={styles.wrap} id={SEARCH_FIELD_ID} ref={setAnchor}>
            <TextInput
                aria-activedescendant={
                    visible && highlighted !== null ? optionId(highlighted) : undefined
                }
                aria-autocomplete="list"
                aria-controls={visible ? PANEL_LISTBOX_ID : undefined}
                aria-expanded={visible}
                aria-label={t('common.search')}
                classNames={{ input: styles.input }}
                leftSection={<Icon icon="search" />}
                onBlur={() => setFocused(false)}
                onChange={(e) => {
                    setValue(e.currentTarget.value);
                    setOpen(true);
                    setHighlighted(null);
                    escCount.current = 0;
                }}
                onFocus={() => {
                    setFocused(true);
                    setOpen(true);
                }}
                onKeyDown={onKeyDown}
                placeholder={t('naviConnect.search.placeholder')}
                ref={inputRef}
                rightSection={
                    <div className={styles.right}>
                        {value !== '' ? (
                            <ActionIcon
                                aria-label={t('naviConnect.search.clear')}
                                className={styles.round}
                                icon="x"
                                onClick={() => {
                                    setValue('');
                                    inputRef.current?.focus();
                                }}
                                onMouseDown={(e) => e.preventDefault()}
                                size="compact-md"
                                variant="transparent"
                            />
                        ) : showHint ? (
                            <Kbd className={styles.hint}>{MOD_LABEL}</Kbd>
                        ) : null}
                        <span className={styles.divider} />
                        <ActionIcon
                            aria-label={t('naviConnect.search.browse')}
                            className={styles.round}
                            data-selected={isBrowsePath(pathname)}
                            icon="browse"
                            onClick={() => navigate(AppRoute.BROWSE)}
                            size="compact-md"
                            variant="subtle"
                        />
                    </div>
                }
                rightSectionPointerEvents="all"
                rightSectionWidth={value !== '' ? 96 : showHint ? 128 : 68}
                role="combobox"
                value={value}
            />
            {visible && (
                <QuickPanel
                    anchor={anchor}
                    entities={data.entities}
                    highlighted={highlighted}
                    model={model}
                    onActed={onActed}
                    onContextMenu={onContextMenu}
                    onHighlight={setHighlighted}
                    onOpenPage={openPage}
                    onOpenRow={openRow}
                    onRetry={retryOutside}
                    query={value}
                    soundSlot={
                        soundShown ? (
                            <SoundRow
                                highlighted={highlighted === 'sound'}
                                onOpen={openSound}
                                query={value}
                            />
                        ) : undefined
                    }
                />
            )}
        </div>
    );
};
