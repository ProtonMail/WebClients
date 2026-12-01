import { c } from 'ttag';

import { useMeetSelector } from '@proton/meet/store/hooks';
import { selectRecordingParticipantNames } from '@proton/meet/store/slices/recordingStatusSlice';

import { getPendingDisplayName } from '../../utils/pendingDisplayName';

export const RecordingTopBanner = () => {
    const recordingParticipantNames = useMeetSelector(selectRecordingParticipantNames);
    const pendingDisplayName = getPendingDisplayName();
    const participantName = recordingParticipantNames.find((name) => name && name !== pendingDisplayName);

    if (!participantName) {
        return c('Info').t`Recording in progress`;
    }

    const otherParticipantsCount = recordingParticipantNames.length - 1;
    const participantNamesMessage =
        otherParticipantsCount === 0
            ? c('Info').t`${participantName} is recording`
            : c('Info').t`${participantName} and ${otherParticipantsCount} others are recording`;

    return `${c('Info').t`Recording in progress`} · ${participantNamesMessage}`;
};
