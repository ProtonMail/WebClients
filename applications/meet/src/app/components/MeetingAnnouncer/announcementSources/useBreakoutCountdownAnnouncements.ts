import { useEffect, useRef } from 'react';

import { AnnouncementPriority } from '@proton/components/components/liveAnnouncer/types';
import { useAnnounce } from '@proton/components/components/liveAnnouncer/useAnnounce';
import { useMeetSelector } from '@proton/meet/store/hooks';
import { BREAKOUT_COUNTDOWN_SECONDS, selectBreakoutSecondsLeft } from '@proton/meet/store/slices/breakoutRoomsSlice';

import { announcementMessages } from '../messages';

const THRESHOLDS: { seconds: number; message: () => string }[] = [
    { seconds: BREAKOUT_COUNTDOWN_SECONDS, message: announcementMessages.breakoutRoomsCloseInLessThanAMinute },
    { seconds: 10, message: announcementMessages.breakoutRoomsCloseInLessThan10Seconds },
];

export const useBreakoutCountdownAnnouncements = () => {
    const announce = useAnnounce();

    const secondsLeft = useMeetSelector(selectBreakoutSecondsLeft);

    // Each message stays true once its threshold is passed, so arriving late announces the latest one reached
    const announcedRef = useRef(new Set<number>());

    useEffect(() => {
        if (secondsLeft === null) {
            announcedRef.current = new Set();
            return;
        }

        const reached = THRESHOLDS.filter(({ seconds }) => secondsLeft <= seconds);
        const latest = reached.at(-1);
        if (!latest || announcedRef.current.has(latest.seconds)) {
            return;
        }
        reached.forEach(({ seconds }) => announcedRef.current.add(seconds));
        announce(latest.message(), {
            dedupeKey: `breakout-countdown-${latest.seconds}`,
            priority: AnnouncementPriority.High,
        });
    }, [secondsLeft, announce]);
};
