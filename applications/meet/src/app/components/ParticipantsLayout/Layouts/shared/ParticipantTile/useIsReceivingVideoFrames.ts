import { useEffect, useState } from 'react';

import type { RemoteTrackPublication, Track } from 'livekit-client';

import { readInboundRtp } from '../../../../../utils/e2eeRecovery/inboundRtpStats';

const SAMPLE_INTERVAL_MS = 1_000;

interface FramesSample {
    track: Track | undefined;
    isReceiving: boolean;
}

/**
 * While `isActive`, samples the remote video's decoded frame count and tells whether it still grows.
 * It reads true until two samples of the same track can be compared, so a playing video is never hidden on a guess.
 * With `countsUnstartedAsReceiving`, a track that has not decoded its first frame (a fresh subscription waiting for
 * a keyframe) reads true too; the reconnecting placeholder still treats it as not receiving.
 */
export const useIsReceivingVideoFrames = (
    publication: RemoteTrackPublication | undefined,
    isActive: boolean,
    countsUnstartedAsReceiving: boolean
) => {
    const [sample, setSample] = useState<FramesSample>();
    const [wasActive, setWasActive] = useState(isActive);

    // Each activation starts over, so an earlier outage's stall does not hide the video on the next one.
    if (isActive !== wasActive) {
        setWasActive(isActive);
        setSample(undefined);
    }

    useEffect(() => {
        if (!isActive || !publication) {
            return;
        }

        let isSampling = true;
        let isSamplePending = false;
        let previous: { track: Track | undefined; framesDecoded: number } | undefined;

        const takeSample = async () => {
            if (isSamplePending) {
                return;
            }
            isSamplePending = true;
            const track = publication.track;
            try {
                const framesDecoded = (await readInboundRtp(publication))?.framesDecoded;
                if (!isSampling || typeof framesDecoded !== 'number') {
                    return;
                }
                if (previous && previous.track === track) {
                    const isReceiving =
                        (countsUnstartedAsReceiving && framesDecoded === 0) || framesDecoded > previous.framesDecoded;
                    // Keeping the same object skips the re-render, so a smoothly playing tile does not render every second
                    setSample((current) =>
                        current && current.track === track && current.isReceiving === isReceiving
                            ? current
                            : { track, isReceiving }
                    );
                }
                previous = { track, framesDecoded };
            } finally {
                isSamplePending = false;
            }
        };

        void takeSample();
        const interval = setInterval(() => {
            void takeSample();
        }, SAMPLE_INTERVAL_MS);

        return () => {
            isSampling = false;
            clearInterval(interval);
        };
    }, [publication, isActive, countsUnstartedAsReceiving]);

    if (!isActive || !sample || sample.track !== publication?.track) {
        return true;
    }
    return sample.isReceiving;
};
