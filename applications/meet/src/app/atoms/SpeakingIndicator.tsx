import { useMemo, useSyncExternalStore } from 'react';

import type { Participant } from 'livekit-client';

import clsx from '@proton/utils/clsx';

import './SpeakingIndicator.scss';

const AUDIO_LEVEL_POLL_INTERVAL_MS = 100;

// LiveKit sends the level as linear amplitude, 10^(dBov / 20), and counts -35 dBov as speaking.
const QUIETEST_SPEAKING_DBOV = -35;
const LOUDEST_DRAWN_DBOV = -15;

const toBarLevel = (audioLevel: number) => {
    if (audioLevel <= 0) {
        return 0;
    }
    const dbov = 20 * Math.log10(audioLevel);
    const level = (dbov - QUIETEST_SPEAKING_DBOV) / (LOUDEST_DRAWN_DBOV - QUIETEST_SPEAKING_DBOV);
    return Math.min(1, Math.max(0, level));
};

const subscribeToNothing = () => () => {};

const useHeldAudioLevel = (participant: Participant, stopped: boolean) => {
    const heldAudioLevelStore = useMemo(() => {
        let heldAudioLevel = 0;
        return {
            subscribe: (onChange: () => void) => {
                const interval = setInterval(onChange, AUDIO_LEVEL_POLL_INTERVAL_MS);
                return () => clearInterval(interval);
            },
            getSnapshot: () => {
                if (participant.isSpeaking) {
                    heldAudioLevel = participant.audioLevel;
                }
                return heldAudioLevel;
            },
        };
    }, [participant]);

    return useSyncExternalStore(
        stopped ? subscribeToNothing : heldAudioLevelStore.subscribe,
        heldAudioLevelStore.getSnapshot
    );
};

interface SpeakingIndicatorProps {
    size: number;
    participant: Participant;
    stopped?: boolean;
    /**
     * Set opacity of SpeakingIndicator to opacity-80
     * More info: https://design-system.protontech.ch/?path=/docs/css-utilities-opacity--opacity
     *
     * @default false
     */
    opacity?: boolean;
}

export const SpeakingIndicator = ({ size, participant, stopped = false, opacity = false }: SpeakingIndicatorProps) => {
    const heldAudioLevel = useHeldAudioLevel(participant, stopped);
    const level = stopped ? 0 : toBarLevel(heldAudioLevel);

    return (
        <div
            className={clsx(
                'speaking-indicator color-success border-weak border-radius-full flex items-center justify-center rounded-full',
                'w-custom h-custom',
                !stopped && 'speaking-indicator--speaking',
                opacity && 'opacity-80'
            )}
            style={{
                '--w-custom': `${size}px`,
                '--h-custom': `${size}px`,
                backgroundColor: 'var(--interaction-weak-minor-1)',
            }}
        >
            <div
                className="speaking-indicator-bars flex flex-nowrap items-center justify-center gap-0.5 w-custom h-custom"
                aria-hidden="true"
                style={{
                    '--w-custom': `${size / 2}px`,
                    '--h-custom': `${size / 2}px`,
                    '--speaking-indicator-size': `${size}px`,
                    '--speaking-bar-width': `${Math.round(size / 12)}px`,
                    '--speaking-level': level,
                }}
            >
                <span className="rounded-full" />
                <span className="rounded-full" />
                <span className="rounded-full" />
            </div>
        </div>
    );
};
