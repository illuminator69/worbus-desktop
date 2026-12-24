import { useEffect, useState } from 'react';

import { useBrowseCaps } from '/@/renderer/features/browse/hooks/use-browse-caps';
import { browseRowShown, browseTiles } from '/@/renderer/features/browse/model/browse-tiles';
import { useLbBotAnswered } from '/@/renderer/features/lbbot/hooks/use-lbbot';
import { useHubSetUp } from '/@/renderer/store/hub-set-up';
import { useHubConnected } from '/@/renderer/store/hub.store';

const KEY = 'worbus_browse_row';

/** Whether the sidebar has its Browse row; between answers of the server, what the last one gave. */
export const useBrowseRow = (): boolean => {
    const offered = browseTiles(useBrowseCaps()).length > 1;
    const connected = useHubConnected();
    const answered = useLbBotAnswered() && connected;
    const setUp = useHubSetUp();
    const [remembered, setRemembered] = useState(() => localStorage.getItem(KEY) === 'true');

    useEffect(() => {
        if (!answered) return;
        localStorage.setItem(KEY, String(offered));
        setRemembered(offered);
    }, [answered, offered]);

    return browseRowShown({ answered, offered, remembered, setUp });
};
