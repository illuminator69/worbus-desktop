import isElectron from 'is-electron';
import { useEffect, useRef } from 'react';

import { hiddenUpdateVersion, openUpdateModal } from './update-modal';
import { useUpdateStore } from './update-store';
import { shouldReopen } from './update-view';

// Update popups (I-086): mounted once in app.tsx. Pulls what the main process already knows (it may
// have sent the offer before React mounted), then listens; opens the popup on an offer, and again
// once after Hide when that download finishes or fails.
export const useUpdateOffers = () => {
    const shown = useRef(new Set<string>());

    useEffect(() => {
        const api = isElectron() ? window.api?.updates : undefined;
        if (!api) return undefined;
        const { setOffer, setProgress } = useUpdateStore.getState();

        const onProgress = (progress: Parameters<typeof setProgress>[0]) => {
            setProgress(progress);
            if (shouldReopen(hiddenUpdateVersion(), progress, shown.current)) {
                if (progress.kind !== 'idle')
                    shown.current.add(`${progress.version}:${progress.kind}`);
                openUpdateModal();
            }
        };

        let live = true;
        void Promise.all([api.offer(), api.progress()]).then(([offer, progress]) => {
            if (!live) return;
            setProgress(progress);
            if (offer) {
                setOffer(offer);
                openUpdateModal();
            }
        });
        const offOffer = api.onOffer((offer) => {
            setOffer(offer);
            openUpdateModal();
        });
        const offProgress = api.onProgress(onProgress);
        return () => {
            live = false;
            offOffer();
            offProgress();
        };
    }, []);
};
