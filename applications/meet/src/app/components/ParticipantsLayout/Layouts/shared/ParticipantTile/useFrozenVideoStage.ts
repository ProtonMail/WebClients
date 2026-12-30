import { useEffect, useState } from 'react';

// A layer switch stalls the video for about a second, which should not flash a badge
export const FROZEN_AFTER_MS = 1_000;
export const LOST_AFTER_MS = 5_000;

export type FrozenVideoStage = 'playing' | 'frozen' | 'lost';

export const useFrozenVideoStage = (isReceiving: boolean, isActive: boolean): FrozenVideoStage => {
    const isStalled = isActive && !isReceiving;
    const [stage, setStage] = useState<FrozenVideoStage>('playing');
    const [wasStalled, setWasStalled] = useState(isStalled);

    if (isStalled !== wasStalled) {
        setWasStalled(isStalled);
        setStage('playing');
    }

    useEffect(() => {
        if (!isStalled) {
            return;
        }

        const frozenTimeout = setTimeout(() => setStage('frozen'), FROZEN_AFTER_MS);
        const lostTimeout = setTimeout(() => setStage('lost'), LOST_AFTER_MS);
        return () => {
            clearTimeout(frozenTimeout);
            clearTimeout(lostTimeout);
        };
    }, [isStalled]);

    return isStalled ? stage : 'playing';
};
