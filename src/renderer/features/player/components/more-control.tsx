import clsx from 'clsx';
import isElectron from 'is-electron';
import { MouseEvent, ReactNode, useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import styles from './more-control.module.css';

import { AutoDjPanel } from '/@/renderer/features/player/components/auto-dj-panel';
import { DlnaCastPanel } from '/@/renderer/features/player/components/dlna-cast-panel';
import { EqualizerPanel } from '/@/renderer/features/player/components/equalizer-panel';
import { PlaybackOptionsPanel } from '/@/renderer/features/player/components/playback-options-panel';
import { openShuffleAllModal } from '/@/renderer/features/player/components/shuffle-all-modal';
import {
    SleepTimerPanel,
    useSleepTimerValue,
} from '/@/renderer/features/player/components/sleep-timer-panel';
import { usePlayer } from '/@/renderer/features/player/context/player-context';
import { useDlnaCast } from '/@/renderer/features/player/hooks/use-dlna-cast';
import { useOffsetAboveBar } from '/@/renderer/features/player/hooks/use-offset-above-bar';
import { MoreItemId, moreMenuItems } from '/@/renderer/features/player/utils/more-menu-items';
import { toggleLyrics } from '/@/renderer/features/player/utils/toggle-lyrics';
import {
    useIsRadioActive,
    useRadioControls,
} from '/@/renderer/features/radio/hooks/use-radio-player';
import { ActionIcon } from '/@/shared/components/action-icon/action-icon';
import { AppIconSelection, Icon } from '/@/shared/components/icon/icon';
import { Popover } from '/@/shared/components/popover/popover';
import { inMessage } from '/@/shared/components/toast/message-focus';

type PanelId = Extract<
    MoreItemId,
    'autoDj' | 'dlna' | 'equaliser' | 'playbackOptions' | 'sleepTimer'
>;
type View = 'list' | PanelId;

const ICONS: Record<MoreItemId, AppIconSelection> = {
    autoDj: 'listInfinite',
    dlna: 'cast',
    equaliser: 'audioLines',
    lyrics: 'microphone',
    playbackOptions: 'mediaSettings',
    playRandom: 'mediaRandom',
    sleepTimer: 'sleepTimer',
    stop: 'mediaStop',
};

// Remix icons are drawn by their fill, which an Icon without one leaves transparent: Play random's
// is one (the transport drew it with `fill="default"`), the rest are stroked.
const FILLED: ReadonlySet<MoreItemId> = new Set(['playRandom']);

/** A width, or the window's less a margin when that is smaller (480 px at the least). */
const within = (px: number) => `min(${px}px, calc(100vw - 16px))`;

// The panels keep the sizes they had in their own popovers.
const WIDTHS: Record<View, { maw?: string; miw: number | string }> = {
    autoDj: { maw: within(480), miw: 320 },
    dlna: { maw: within(480), miw: 340 },
    // All twelve bands side by side, or the window's width when that is less.
    equaliser: { maw: within(720), miw: within(720) },
    list: { miw: 240 },
    playbackOptions: { maw: within(720), miw: within(540) },
    sleepTimer: { maw: within(480), miw: 320 },
};

const stop = (e: MouseEvent) => e.stopPropagation();

/**
 * The player bar's More button: the controls used too rarely to sit on the bar (F1). A list of
 * rows; a panel row turns the same popover into that control's panel, with a way back. Escape
 * goes back to the list first, then closes.
 */
export const MoreControl = () => {
    const { t } = useTranslation();
    const { mediaStop } = usePlayer();
    const isRadioActive = useIsRadioActive();
    const { stop: stopRadio } = useRadioControls();
    const [opened, setOpened] = useState(false);
    const [view, setViewState] = useState<View>('list');
    // Which way the last move between the list and a panel went, so the new view slides in from
    // that side. Null when More has just opened: the popover's own transition covers that.
    const [direction, setDirection] = useState<'back' | 'forward' | null>(null);
    const button = useRef<HTMLButtonElement>(null);
    const offset = useOffsetAboveBar(opened, button);
    const body = useRef<HTMLDivElement>(null);
    // The panel last opened: the row the focus goes back to.
    const lastPanel = useRef<null | PanelId>(null);
    const setView = useCallback((next: View) => {
        setDirection(next === 'list' ? 'back' : 'forward');
        if (next !== 'list') lastPanel.current = next;
        setViewState(next);
    }, []);

    // The row or the way back that was pressed left with its view, and the focus with it.
    useEffect(() => {
        if (!direction) return;
        body.current
            ?.querySelector<HTMLElement>(
                view === 'list' ? `[data-row='${lastPanel.current}']` : '[data-back]',
            )
            ?.focus();
    }, [direction, view]);

    const close = useCallback(() => {
        setOpened(false);
        setViewState('list');
        setDirection(null);
    }, []);

    // Mounted whether or not More is open: DLNA discovery and group events keep arriving.
    const dlna = useDlnaCast(opened && view === 'dlna', close);
    const sleepTimerValue = useSleepTimerValue();

    const values: Partial<Record<MoreItemId, null | string>> = {
        dlna: dlna.isConnected ? dlna.connectedDeviceName : null,
        sleepTimer: sleepTimerValue,
    };

    const openPanel = (panel: PanelId) => {
        if (panel === 'dlna') dlna.onOpen();
        setView(panel);
    };

    useEffect(() => {
        if (!opened) return undefined;
        const onKey = (e: KeyboardEvent) => {
            if (e.key !== 'Escape' || inMessage(e.target)) return;
            // An open dropdown in a panel closes first. Asked while the key goes down (capture):
            // by the time it bubbles back here the dropdown has closed. (Mantine's aria-expanded is
            // still false the first time a dropdown is opened with the pointer.)
            if (e.target instanceof HTMLInputElement && e.target.dataset.expanded) return;
            if (view === 'list') {
                setOpened(false);
                button.current?.focus();
            } else {
                e.stopPropagation();
                setView('list');
            }
        };
        window.addEventListener('keydown', onKey, true);
        return () => window.removeEventListener('keydown', onKey, true);
    }, [opened, setView, view]);

    // A panel is wide enough to lie where messages come, and in a narrow window so is the list: they
    // come at the top while the menu is open (toast.module.css).
    useEffect(() => {
        if (!opened) return undefined;
        document.documentElement.dataset.playerPanel = '';
        return () => {
            delete document.documentElement.dataset.playerPanel;
        };
    }, [opened]);

    const labels: Record<MoreItemId, string> = {
        autoDj: t('setting.autoDJ'),
        dlna: t('player.castToTv'),
        equaliser: t('setting.equalizer'),
        lyrics: t('player.lyrics'),
        playbackOptions: t('player.playbackOptions'),
        playRandom: t('form.shuffleAll.title'),
        sleepTimer: t('player.sleepTimer'),
        stop: t('player.stopPlayback'),
    };

    const act = (id: MoreItemId) => {
        switch (id) {
            case 'lyrics':
                toggleLyrics();
                break;
            case 'playRandom':
                openShuffleAllModal();
                break;
            case 'stop':
                if (isRadioActive) stopRadio();
                else mediaStop();
                break;
        }
        close();
    };

    const items = moreMenuItems({ isElectron: isElectron(), isRadioActive });

    const renderPanel = (panel: PanelId): ReactNode => {
        switch (panel) {
            case 'autoDj':
                return <AutoDjPanel />;
            case 'dlna':
                return <DlnaCastPanel {...dlna} />;
            case 'equaliser':
                return <EqualizerPanel />;
            case 'playbackOptions':
                return <PlaybackOptionsPanel />;
            case 'sleepTimer':
                return <SleepTimerPanel onClose={close} />;
        }
    };

    return (
        <Popover
            closeOnEscape={false}
            offset={offset}
            onChange={(next) => {
                if (next) return setOpened(true);
                // A click outside: a value being typed is kept, as leaving its field keeps it.
                if (document.activeElement instanceof HTMLInputElement)
                    document.activeElement.blur();
                return close();
            }}
            opened={opened}
            position="top-end"
            trapFocus
        >
            <Popover.Target>
                <ActionIcon
                    aria-label={t('player.moreControls')}
                    icon="ellipsisHorizontal"
                    iconProps={{ size: 'lg' }}
                    onClick={(e) => {
                        e.stopPropagation();
                        if (opened) close();
                        else setOpened(true);
                    }}
                    ref={button}
                    size="sm"
                    tooltip={{ disabled: opened, label: t('player.moreControls'), openDelay: 0 }}
                    variant="subtle"
                />
            </Popover.Target>
            <Popover.Dropdown maw={WIDTHS[view].maw} miw={WIDTHS[view].miw} onClick={stop} p="xs">
                <div
                    className={clsx(
                        direction === 'forward' && styles.enterForward,
                        direction === 'back' && styles.enterBack,
                    )}
                    key={view}
                    ref={body}
                >
                    {view === 'list' ? (
                        <div className={styles.list} role="menu">
                            {items.map((item) => (
                                <div key={item.id}>
                                    {item.separatorBefore && <div className={styles.separator} />}
                                    <button
                                        className={styles.row}
                                        data-row={item.id}
                                        onClick={(e) => {
                                            e.stopPropagation();
                                            if (item.kind === 'panel')
                                                openPanel(item.id as PanelId);
                                            else act(item.id);
                                        }}
                                        role="menuitem"
                                        type="button"
                                    >
                                        <Icon
                                            fill={FILLED.has(item.id) ? 'default' : undefined}
                                            icon={ICONS[item.id]}
                                        />
                                        <span className={styles.label}>{labels[item.id]}</span>
                                        {values[item.id] && (
                                            <span className={styles.value}>{values[item.id]}</span>
                                        )}
                                        {item.kind === 'panel' && (
                                            <Icon className={styles.chevron} icon="arrowRightS" />
                                        )}
                                    </button>
                                </div>
                            ))}
                        </div>
                    ) : (
                        <>
                            <button
                                className={clsx(styles.row, styles.back)}
                                data-back
                                onClick={(e) => {
                                    e.stopPropagation();
                                    setView('list');
                                }}
                                type="button"
                            >
                                <Icon icon="arrowLeftS" />
                                <span>{t('common.back')}</span>
                            </button>
                            <div className={styles.panel}>{renderPanel(view)}</div>
                        </>
                    )}
                </div>
            </Popover.Dropdown>
        </Popover>
    );
};
