import { useTranslation } from 'react-i18next';
import { useLocation, useNavigate } from 'react-router';

import styles from './top-bar.module.css';

import { SearchBox } from '/@/renderer/features/search/components/search-box';
import { useScanStatus } from '/@/renderer/features/shared/hooks/use-scan-status';
import { AppMenu } from '/@/renderer/features/titlebar/components/app-menu';
import { AppRoute } from '/@/renderer/router/routes';
import { ActionIcon } from '/@/shared/components/action-icon/action-icon';
import { DropdownMenu } from '/@/shared/components/dropdown-menu/dropdown-menu';
import { Icon } from '/@/shared/components/icon/icon';

export const TopBar = () => {
    const { t } = useTranslation();
    const navigate = useNavigate();
    const { pathname } = useLocation();
    const { isScanning } = useScanStatus();

    return (
        <div className={styles.topBar} id="top-bar">
            <div className={styles.arrows}>
                <ActionIcon
                    aria-label={t('common.back')}
                    className={styles.iconButton}
                    icon="arrowLeftS"
                    iconProps={{ size: 'lg' }}
                    onClick={() => navigate(-1)}
                    size="compact-md"
                    variant="subtle"
                />
                <ActionIcon
                    aria-label={t('common.forward')}
                    className={styles.iconButton}
                    icon="arrowRightS"
                    iconProps={{ size: 'lg' }}
                    onClick={() => navigate(1)}
                    size="compact-md"
                    variant="subtle"
                />
            </div>
            <div className={styles.centre}>
                <ActionIcon
                    aria-label={t('naviConnect.search.home')}
                    className={styles.home}
                    data-selected={pathname === AppRoute.HOME}
                    icon="house"
                    iconProps={{ size: 'lg' }}
                    onClick={() => navigate(AppRoute.HOME)}
                    size="compact-md"
                    variant="subtle"
                />
                <SearchBox />
            </div>
            <div className={styles.end}>
                <DropdownMenu position="bottom-end">
                    <DropdownMenu.Target>
                        <ActionIcon
                            aria-label={t('common.menu')}
                            className={styles.iconButton}
                            size="compact-md"
                            variant="subtle"
                        >
                            <Icon
                                animate={isScanning ? 'spin' : undefined}
                                icon={isScanning ? 'spinner' : 'menu'}
                                size="lg"
                            />
                        </ActionIcon>
                    </DropdownMenu.Target>
                    <DropdownMenu.Dropdown>
                        <AppMenu />
                    </DropdownMenu.Dropdown>
                </DropdownMenu>
            </div>
        </div>
    );
};
