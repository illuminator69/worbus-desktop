import { create } from 'zustand';

import { UpdateCheckAnswer, UpdateOffer, UpdateProgress } from '/@/shared/types/updates';

// Update popups (I-086): the last offer, the download's progress and the last check's answer, as
// the main process reported them. Written only by use-update-offers.ts and the Settings section.

type UpdateState = {
    answer: null | UpdateCheckAnswer;
    offer: null | UpdateOffer;
    progress: UpdateProgress;
    setAnswer: (answer: null | UpdateCheckAnswer) => void;
    setOffer: (offer: null | UpdateOffer) => void;
    setProgress: (progress: UpdateProgress) => void;
};

export const useUpdateStore = create<UpdateState>((set) => ({
    answer: null,
    offer: null,
    progress: { kind: 'idle' },
    setAnswer: (answer) => set({ answer }),
    setOffer: (offer) => set({ offer }),
    setProgress: (progress) => set({ progress }),
}));
