import type { ConnectionStatus } from '../../../hooks/useConnectionStatus/useConnectionStatus';
import { useBackgroundEffectAnnouncements } from './useBackgroundEffectAnnouncements';
import { useBreakoutCountdownAnnouncements } from './useBreakoutCountdownAnnouncements';
import { useBreakoutRoomAnnouncements } from './useBreakoutRoomAnnouncements';
import { useCaptionsAvailabilityAnnouncements } from './useCaptionsAvailabilityAnnouncements';
import { useChatAnnouncements } from './useChatAnnouncements';
import { useConnectionAnnouncements } from './useConnectionAnnouncements';
import { useHandRaiseAnnouncements } from './useHandRaiseAnnouncements';
import { useHostMuteAnnouncements } from './useHostMuteAnnouncements';
import { useMeetingTimeoutAnnouncements } from './useMeetingTimeoutAnnouncements';
import { useParticipantAnnouncements } from './useParticipantAnnouncements';
import { useReactionAnnouncements } from './useReactionAnnouncements';
import { useRecordingAnnouncements } from './useRecordingAnnouncements';
import { useScreenShareAnnouncements } from './useScreenShareAnnouncements';

interface AnnouncementSourcesOptions {
    connectionPhase: ConnectionStatus['phase'];
}

// Registration point: to announce a new event, add its source hook here.
export const useAnnouncementSources = ({ connectionPhase }: AnnouncementSourcesOptions) => {
    useParticipantAnnouncements();
    useHandRaiseAnnouncements();
    useReactionAnnouncements();
    useRecordingAnnouncements();
    useChatAnnouncements();
    useHostMuteAnnouncements();
    useConnectionAnnouncements(connectionPhase);
    useScreenShareAnnouncements();
    useMeetingTimeoutAnnouncements();
    useBackgroundEffectAnnouncements();
    useCaptionsAvailabilityAnnouncements();
    useBreakoutRoomAnnouncements();
    useBreakoutCountdownAnnouncements();
};
