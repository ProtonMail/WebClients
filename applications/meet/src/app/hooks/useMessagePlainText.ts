import { useCallback } from 'react';

import { c } from 'ttag';

import { useMeetSelector } from '@proton/meet/store/hooks';
import { selectParticipantDecryptedNameMap } from '@proton/meet/store/slices/participants/participantsSlice';
import type { MeetChatAttachment } from '@proton/meet/types/types';

import { getMessagePlainText } from '../utils/messagePlainText';

export const useMessagePlainText = () => {
    const participantNameMap = useMeetSelector(selectParticipantDecryptedNameMap);

    const everyoneName = c('Label').t`everyone`;
    const unknownName = c('Label').t`unknown`;
    const sentFileText = c('Info').t`Sent a file`;

    return useCallback(
        (message: string, attachment?: MeetChatAttachment) => {
            const text = getMessagePlainText(message, { participantNameMap, everyoneName, unknownName });

            if (!attachment) {
                return text;
            }

            return text ? `${text} ${sentFileText}` : sentFileText;
        },
        [participantNameMap, everyoneName, unknownName, sentFileText]
    );
};
