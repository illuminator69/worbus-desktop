import { ReactNode } from 'react';
import { Navigate } from 'react-router';

import { RoleGate, routeAccess } from '/@/renderer/features/hub/utils/hub-roles';
import { useServerAway } from '/@/renderer/features/lbbot/hooks/use-server-away';
import { ForkListPage } from '/@/renderer/features/shared/components/fork-list-page';
import { AppRoute } from '/@/renderer/router/routes';
import { hubCredentialPending, useHubConnected, useHubStore } from '/@/renderer/store/hub.store';
import { Text } from '/@/shared/components/text/text';

/**
 * Worbus P2 (walk B1, B7): a page behind a role gate, opened directly (Back after a switch, a stale
 * link). For a user without the flag it is absent, as its sidebar entry is: the history entry is
 * replaced with Home. While a secret is in play and no user has been heard, nothing is painted,
 * so no cached answer of another account shows for a moment. With the server away that moment lasts:
 * the page says why, under its own title.
 */
export const RoleGatedRoute = ({
    children,
    gate,
    title,
}: {
    children: ReactNode;
    gate: RoleGate;
    title: string;
}) => {
    const away = useServerAway();
    const connected = useHubConnected();
    const access = useHubStore((s) => routeAccess(s.user, hubCredentialPending(s), gate));
    if (access === 'leave') return <Navigate replace to={AppRoute.HOME} />;
    if (access === 'wait') {
        return (
            <ForkListPage title={title}>
                {!connected && away && <Text isMuted>{away}.</Text>}
            </ForkListPage>
        );
    }
    return children;
};
