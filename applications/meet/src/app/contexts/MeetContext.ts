import { createContext, useContext } from 'react';

export interface MeetContextValues {
    handleLeave: () => void;
    handleEndMeeting: () => Promise<void>;
    handleMeetingExpired: () => Promise<void>;
    startScreenShare: () => void;
    stopScreenShare: () => void;
    handleMeetingLockToggle: () => Promise<void>;
    assignHost: (participantUuid: string) => Promise<void>;
    getKeychainIndexInformation: () => (number | undefined)[];
    isConnectionLost: boolean;
}

export const MeetContext = createContext<MeetContextValues>({
    handleLeave: () => {},
    handleEndMeeting: async () => {},
    handleMeetingExpired: async () => {},
    startScreenShare: () => {},
    stopScreenShare: () => {},
    handleMeetingLockToggle: () => Promise.resolve(),
    assignHost: () => Promise.resolve(),
    getKeychainIndexInformation: () => [],
    isConnectionLost: false,
});

export const useMeetContext = () => {
    return useContext(MeetContext);
};
