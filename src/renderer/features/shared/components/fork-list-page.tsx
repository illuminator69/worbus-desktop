import { type ReactNode, useRef } from 'react';

import styles from './fork-list-page.module.css';

import { NativeScrollArea } from '/@/renderer/components/native-scroll-area/native-scroll-area';
import { useNativeScrollPersist } from '/@/renderer/components/native-scroll-area/use-native-scroll-persist';
import { PageHeader } from '/@/renderer/components/page-header/page-header';
import { useBrowseFrame } from '/@/renderer/features/browse/hooks/use-browse-frame';
import { AnimatedPage } from '/@/renderer/features/shared/components/animated-page';
import { FilterBar } from '/@/renderer/features/shared/components/filter-bar';
import { LibraryHeaderBar } from '/@/renderer/features/shared/components/library-header-bar';
import { Group } from '/@/shared/components/group/group';
import { Stack } from '/@/shared/components/stack/stack';

/**
 * A fork page that lists things, built the way upstream builds its list pages (the radio
 * stations, the playlists): the title and its count in the page header with the page's own
 * actions beside them, the filters in a FilterBar under it, and the list in a ScrollArea below.
 * The fork's pages used to put the title in a sticky bar that only shows on scroll AND again as
 * large text at the top of the content, so it read twice; and their filters sat inside the
 * scrolling content.
 */
export const ForkListPage = ({
    actions,
    children,
    count,
    countLoading = false,
    filters,
    title,
}: {
    actions?: ReactNode;
    children: ReactNode;
    count?: null | number;
    countLoading?: boolean;
    filters?: ReactNode;
    /** Absent on a Browse page: the frame's ringed tile names the page. */
    title?: string;
}) => {
    // ScrollArea is its own viewport; the persist hook reads the first child of the ref'd node
    // (OverlayScrollbars' viewport), so the page uses NativeScrollArea (Task 1, option 2).
    const { inFrame } = useBrowseFrame();
    const hasCount = count !== undefined || countLoading;
    const scrollAreaRef = useRef<HTMLDivElement>(null);
    useNativeScrollPersist({ enabled: true, scrollRef: scrollAreaRef });

    // A Browse page with no title of its own: the frame's tile row is the header, so the filters, the
    // count and the page's buttons ride at the top of the scrolling content, on the grid's left edge,
    // and leave with it; nothing but the tile row stays over the list.
    if (inFrame && title === undefined) {
        const aside = (hasCount || actions) && (
            <Group gap="sm" ml="auto" wrap="nowrap">
                {hasCount && (
                    <LibraryHeaderBar.Badge isLoading={countLoading || count === null}>
                        {count}
                    </LibraryHeaderBar.Badge>
                )}
                {actions}
            </Group>
        );
        return (
            <AnimatedPage>
                <NativeScrollArea
                    noHeader
                    ref={scrollAreaRef}
                    style={{ flex: 1, height: 'auto', minHeight: 0 }}
                >
                    <Stack gap="md" px="1.5rem" py="md">
                        {(filters || aside) && (
                            <div className={styles.bar}>
                                {filters && <div className={styles.filters}>{filters}</div>}
                                {aside}
                            </div>
                        )}
                        {children}
                    </Stack>
                </NativeScrollArea>
            </AnimatedPage>
        );
    }

    return (
        <AnimatedPage>
            <Stack gap={0}>
                {(title !== undefined || actions || hasCount) && (
                    <PageHeader>
                        {title !== undefined && (
                            <LibraryHeaderBar ignoreMaxWidth>
                                <LibraryHeaderBar.Title>{title}</LibraryHeaderBar.Title>
                                {hasCount && (
                                    <LibraryHeaderBar.Badge
                                        isLoading={countLoading || count === null}
                                    >
                                        {count}
                                    </LibraryHeaderBar.Badge>
                                )}
                            </LibraryHeaderBar>
                        )}
                        {actions && (
                            <Group gap="sm" ml="auto" wrap="nowrap">
                                {actions}
                            </Group>
                        )}
                    </PageHeader>
                )}
                {filters && <FilterBar>{filters}</FilterBar>}
            </Stack>
            <NativeScrollArea
                noHeader
                ref={scrollAreaRef}
                style={{ flex: 1, height: 'auto', minHeight: 0 }}
            >
                <Stack gap="md" px={inFrame ? '1.5rem' : 'md'} py="md">
                    {children}
                </Stack>
            </NativeScrollArea>
        </AnimatedPage>
    );
};
