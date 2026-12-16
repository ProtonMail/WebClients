import { type RefObject, useEffect } from 'react';

import { useRoomContext } from '@livekit/components-react';
import { RoomEvent } from 'livekit-client';

import { useMeetErrorReporting } from '@proton/meet/hooks/useMeetErrorReporting';
import { useMeetDispatch, useMeetSelector, useMeetStore } from '@proton/meet/store/hooks';
import {
    breakoutMetadataReceived,
    fetchBreakoutSessionThunk,
    selectBreakoutSession,
} from '@proton/meet/store/slices/breakoutRoomsSlice';
import { selectMeetingLinkName } from '@proton/meet/store/slices/currentMeeting';
import { MeetingSideBars, selectSideBarState } from '@proton/meet/store/slices/uiStateSlice';
import {
    type DecryptedBreakoutMetadata,
    decryptBreakoutMetadata,
    parseBreakoutMetadata,
    reportBreakoutError,
} from '@proton/meet/utils/breakoutRooms';
import { SECOND } from '@proton/shared/lib/constants';
import { useFlag } from '@proton/unleash/useFlag';

import { clampChatMessageLength } from '../../utils/clampChatMessageLength';
import { useStableCallback } from '../useStableCallback';

export const BREAKOUT_POLL_INTERVAL_MS = 5 * SECOND;
const MAX_REFRESH_DELAY_MS = SECOND;

const clampAnnouncement = (metadata: DecryptedBreakoutMetadata): DecryptedBreakoutMetadata => ({
    ...metadata,
    announcement: metadata.announcement && {
        ...metadata.announcement,
        message: clampChatMessageLength(metadata.announcement.message),
    },
});

interface UseBreakoutRoomsFeedParams {
    decryptionKeyRef: RefObject<CryptoKey | null>;
    getParticipants: (meetingLinkName: string) => Promise<void>;
}

export const useBreakoutRoomsFeed = ({ decryptionKeyRef, getParticipants }: UseBreakoutRoomsFeedParams) => {
    const isEnabled = useFlag('MeetBreakoutRooms');
    const room = useRoomContext();
    const dispatch = useMeetDispatch();
    const store = useMeetStore();
    const { reportMeetError } = useMeetErrorReporting();

    const sideBarState = useMeetSelector(selectSideBarState);
    const hasSession = useMeetSelector(selectBreakoutSession) !== null;
    const isPolling =
        isEnabled &&
        (sideBarState[MeetingSideBars.BreakoutRooms] || (hasSession && sideBarState[MeetingSideBars.Participants]));

    const refresh = useStableCallback(async () => {
        const meetingLinkName = selectMeetingLinkName(store.getState());
        const decryptionKey = decryptionKeyRef.current;
        if (!meetingLinkName || !decryptionKey) {
            return;
        }

        await Promise.all([
            dispatch(fetchBreakoutSessionThunk({ meetingLinkName, decryptionKey, reportMeetError })).catch(
                reportBreakoutError(reportMeetError, 'Breakout session could not be fetched')
            ),
            getParticipants(meetingLinkName),
        ]);
    });

    const readMetadata = useStableCallback(async (metadataJson: string | undefined) => {
        const parsed = parseBreakoutMetadata(metadataJson);
        if (!parsed.ok) {
            reportMeetError('Invalid breakout room metadata', { context: { field: parsed.field } });
            return;
        }

        const decryptionKey = decryptionKeyRef.current;
        if (!decryptionKey) {
            return;
        }

        dispatch(
            breakoutMetadataReceived(
                parsed.value &&
                    clampAnnouncement(await decryptBreakoutMetadata(decryptionKey, parsed.value, reportMeetError))
            )
        );
    });

    useEffect(() => {
        if (!isEnabled) {
            return;
        }

        let delayedRefresh: ReturnType<typeof setTimeout> | undefined;

        const handleConnected = () => {
            void readMetadata(room.metadata);
            void refresh();
        };

        const handleReconnected = () => {
            void refresh();
        };

        const handleMetadataChanged = (metadata: string) => {
            void readMetadata(metadata);
            if (delayedRefresh === undefined) {
                // nosemgrep: rules_lgpl_javascript_crypto_rule-node-insecure-random-generator -- refresh jitter, not security-sensitive
                const refreshDelayMs = Math.random() * MAX_REFRESH_DELAY_MS;
                delayedRefresh = setTimeout(() => {
                    delayedRefresh = undefined;
                    void refresh();
                }, refreshDelayMs);
            }
        };

        room.on(RoomEvent.Connected, handleConnected);
        room.on(RoomEvent.Reconnected, handleReconnected);
        room.on(RoomEvent.RoomMetadataChanged, handleMetadataChanged);

        return () => {
            clearTimeout(delayedRefresh);
            room.off(RoomEvent.Connected, handleConnected);
            room.off(RoomEvent.Reconnected, handleReconnected);
            room.off(RoomEvent.RoomMetadataChanged, handleMetadataChanged);
        };
    }, [isEnabled, room, readMetadata, refresh]);

    useEffect(() => {
        if (!isPolling) {
            return;
        }

        const interval = setInterval(() => {
            void refresh();
        }, BREAKOUT_POLL_INTERVAL_MS);
        return () => clearInterval(interval);
    }, [isPolling, refresh]);
};
