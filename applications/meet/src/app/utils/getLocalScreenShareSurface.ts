import type { LocalParticipant } from 'livekit-client';
import { Track } from 'livekit-client';

export type ScreenShareSurface = 'tab' | 'windowOrScreen';

export const getLocalScreenShareSurface = (localParticipant: LocalParticipant): ScreenShareSurface | undefined => {
    const screenShareTrack = localParticipant.getTrackPublication(Track.Source.ScreenShare)?.track;

    if (!screenShareTrack) {
        return undefined;
    }

    return screenShareTrack.mediaStreamTrack.getSettings().displaySurface === 'browser' ? 'tab' : 'windowOrScreen';
};
