import { useEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';

import { c } from 'ttag';

import { AnnouncementPriority } from '@proton/components/components/liveAnnouncer/types';
import { useAnnounce } from '@proton/components/components/liveAnnouncer/useAnnounce';
import { MINUTE, SECOND } from '@proton/shared/lib/constants';

import { useStableCallback } from '../../hooks/useStableCallback';
import { ConfirmationModal } from '../ConfirmationModal/ConfirmationModal';
import { announcementMessages } from '../MeetingAnnouncer/messages';

interface AutoCloseMeetingModalProps {
    participantCount: number;
    onLeave: () => void;
}

const aloneDurationBeforeModal = 30 * MINUTE;
const modalDurationBeforeLeave = 2 * MINUTE;

// Seconds remaining, high → low. First message carries the context; the rest are terse.
const ANNOUNCEMENT_THRESHOLDS: { secondsLeft: number; message: () => string }[] = [
    {
        secondsLeft: modalDurationBeforeLeave / SECOND,
        message: announcementMessages.autoCloseDisplayed,
    },
    { secondsLeft: 60, message: announcementMessages.autoCloseIn1Minute },
    { secondsLeft: 30, message: announcementMessages.autoCloseIn30Seconds },
    { secondsLeft: 15, message: announcementMessages.autoCloseIn15Seconds },
];

const getSecondsLeft = (modalShownAt: number, currentTime: number) =>
    Math.max(0, Math.ceil((modalShownAt + modalDurationBeforeLeave - currentTime) / SECOND));

const formatCountDown = (seconds: number) => {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins}:${secs.toString().padStart(2, '0')}`;
};

const AloneCountdown = ({ onLeave }: Pick<AutoCloseMeetingModalProps, 'onLeave'>) => {
    const announce = useAnnounce();

    const aloneSinceRef = useRef(Date.now());
    const [modalShownAt, setModalShownAt] = useState<number | null>(null);
    const [now, setNow] = useState(Date.now);
    const hasLeftRef = useRef(false);
    const announcedThresholdsRef = useRef(new Set<number>());

    // Clearing modalShownAt renders in a later task, and a focus or click before it still sees the
    // modal, so the ref is the latch.
    const leave = () => {
        if (hasLeftRef.current) {
            return;
        }
        hasLeftRef.current = true;
        setModalShownAt(null);
        onLeave();
    };

    const announceCountdown = (secondsLeft: number) => {
        const next = ANNOUNCEMENT_THRESHOLDS.find(
            (threshold) =>
                secondsLeft <= threshold.secondsLeft && !announcedThresholdsRef.current.has(threshold.secondsLeft)
        );
        if (next) {
            announcedThresholdsRef.current.add(next.secondsLeft);
            announce(next.message(), {
                dedupeKey: `auto-close-${next.secondsLeft}`,
                priority: AnnouncementPriority.High,
            });
        }
    };

    const checkTimeAlone = useStableCallback(() => {
        if (hasLeftRef.current) {
            return;
        }
        const currentTime = Date.now();
        setNow(currentTime);
        if (modalShownAt === null) {
            if (currentTime - aloneSinceRef.current >= aloneDurationBeforeModal) {
                // Commit the dialog before announcing: the live region's write delay assumes the modal
                // opened in the commit before it.
                flushSync(() => setModalShownAt(currentTime));
                announcedThresholdsRef.current.clear();
                announceCountdown(modalDurationBeforeLeave / SECOND);
            }
            return;
        }
        const secondsLeft = getSecondsLeft(modalShownAt, currentTime);
        if (secondsLeft === 0) {
            leave();
        } else {
            announceCountdown(secondsLeft);
        }
    });

    useEffect(() => {
        const intervalId = setInterval(checkTimeAlone, SECOND);
        document.addEventListener('visibilitychange', checkTimeAlone);
        window.addEventListener('focus', checkTimeAlone);
        return () => {
            clearInterval(intervalId);
            document.removeEventListener('visibilitychange', checkTimeAlone);
            window.removeEventListener('focus', checkTimeAlone);
        };
    }, [checkTimeAlone]);

    if (modalShownAt === null) {
        return null;
    }

    const timeLeft = (
        <span key="time-left" className="text-tabular-nums" aria-hidden="true">
            {formatCountDown(getSecondsLeft(modalShownAt, now))}
        </span>
    );

    return (
        <ConfirmationModal
            // Announced via the live region (announceCountdown above). Opt out of the focus trap
            // so the dialog doesn't steal focus / auto-announce itself and swallow that
            // announcement (mirrors RecordingInProgressModal).
            enableFocusTrap={false}
            title={c('Info').jt`Meeting will end in ${timeLeft}`}
            message={c('meet_2025')
                .t`Since you are the only participant in this meeting, the meeting will automatically close. Do you want to stay in this meeting?`}
            primaryText={c('meet_2025 Action').t`Stay in the meeting`}
            primaryButtonClass="secondary"
            onPrimaryAction={() => {
                aloneSinceRef.current = Date.now();
                setModalShownAt(null);
            }}
            secondaryText={c('meet_2025 Action').t`Leave meeting`}
            secondaryButtonClass="danger"
            onSecondaryAction={leave}
        />
    );
};

// Mounted only while alone: a join unmounts it and restarts the 30 minutes, while a rejoin that
// briefly drops the count to 0 keeps it mounted and the count running.
export const AutoCloseMeetingModal = ({ participantCount, onLeave }: AutoCloseMeetingModalProps) =>
    participantCount <= 1 && <AloneCountdown onLeave={onLeave} />;
