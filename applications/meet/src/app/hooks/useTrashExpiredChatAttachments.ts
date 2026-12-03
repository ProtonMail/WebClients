import { useEffect } from 'react';

import { getDrive } from '@proton/drive/sdk';
import { useMeetErrorReporting } from '@proton/meet/hooks/useMeetErrorReporting';
import { useMeetSelector } from '@proton/meet/store/hooks';
import { selectIsGuest, selectUserId } from '@proton/meet/store/slices/userSlice';
import { useFlag } from '@proton/unleash/useFlag';

import { trashExpiredChatAttachments } from '../utils/chatAttachments/uploadChatAttachment';

/** Runs once Drive is set up, so it must follow `useInitDrive` in the same component. */
export const useTrashExpiredChatAttachments = () => {
    const isGuest = useMeetSelector(selectIsGuest);
    const userId = useMeetSelector(selectUserId);
    const isNewChatHandling = useFlag('MeetNewChatHandling');
    const isChatFileSharingEnabled = useFlag('MeetChatFileSharing');
    const { reportMeetError } = useMeetErrorReporting();
    const isEnabled = isNewChatHandling && isChatFileSharingEnabled && !isGuest && !!userId;

    useEffect(() => {
        if (!isEnabled || !getDrive()) {
            return;
        }

        const controller = new AbortController();
        void trashExpiredChatAttachments({ signal: controller.signal, report: reportMeetError });

        return () => controller.abort();
    }, [isEnabled, userId, reportMeetError]);
};
