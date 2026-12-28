import { useEffect, useRef, useState } from 'react';

import { NOTIFICATION_DEFAULT_EXPIRATION_TIME } from '@proton/app-context/notifications/constants';
import { useMeetDispatch, useMeetSelector } from '@proton/meet/store/hooks';
import { selectRaisedHands } from '@proton/meet/store/slices/chatAndReactionsSlice';
import type { MeetingSnackbar } from '@proton/meet/store/slices/meetingSnackbarsSlice';
import { dismissMeetingSnackbar, selectMeetingSnackbars } from '@proton/meet/store/slices/meetingSnackbarsSlice';
import {
    selectLocalParticipantIdentity,
    selectParticipantDecryptedNameMap,
} from '@proton/meet/store/slices/participants/participantsSlice';

import { announcementMessages } from '../MeetingAnnouncer/messages';
import { MeetingSnackbarItem } from '../MeetingSnackbars/MeetingSnackbarItem';

type ChatSnackbar = Exclude<MeetingSnackbar, { type: 'event' }>;

const isChatSnackbar = (snackbar: MeetingSnackbar): snackbar is ChatSnackbar => snackbar.type !== 'event';

const useNewlyRaisedHand = () => {
    const raisedHands = useMeetSelector(selectRaisedHands);
    const localIdentity = useMeetSelector(selectLocalParticipantIdentity);
    const previousRaisedHandsRef = useRef(raisedHands);
    const [identity, setIdentity] = useState<string | null>(null);

    useEffect(() => {
        const raised = raisedHands
            .filter((handIdentity) => handIdentity !== localIdentity)
            .filter((handIdentity) => !previousRaisedHandsRef.current.includes(handIdentity))
            .at(-1);
        previousRaisedHandsRef.current = raisedHands;

        if (raised) {
            setIdentity(raised);
        }
    }, [raisedHands, localIdentity]);

    useEffect(() => {
        if (!identity) {
            return;
        }

        const timeout = setTimeout(() => setIdentity(null), NOTIFICATION_DEFAULT_EXPIRATION_TIME);

        return () => clearTimeout(timeout);
    }, [identity]);

    return identity;
};

interface Props {
    isChatOpen: boolean;
    onOpenChat: () => void;
}

export const PictureInPictureAlerts = ({ isChatOpen, onOpenChat }: Props) => {
    const dispatch = useMeetDispatch();
    const nameMap = useMeetSelector(selectParticipantDecryptedNameMap);
    const raisedHandIdentity = useNewlyRaisedHand();

    const snackbars = useMeetSelector(selectMeetingSnackbars);
    const chatSnackbar = snackbars.filter(isChatSnackbar).at(-1);

    return (
        <div className="picture-in-picture-alerts absolute z-up flex flex-column flex-nowrap gap-2">
            {raisedHandIdentity && !isChatOpen && (
                <div className="notification notification--info notification--in">
                    <span className="notification__content">
                        {announcementMessages.handRaised(nameMap[raisedHandIdentity])}
                    </span>
                </div>
            )}
            {chatSnackbar && (
                <MeetingSnackbarItem
                    snackbar={chatSnackbar}
                    onClose={() => dispatch(dismissMeetingSnackbar(chatSnackbar.key))}
                    onOpenChat={onOpenChat}
                />
            )}
        </div>
    );
};
