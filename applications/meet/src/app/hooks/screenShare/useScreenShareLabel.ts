import { c } from 'ttag';

import { useMeetSelector } from '@proton/meet/store/hooks';
import {
    selectIsLocalScreenShare,
    selectScreenSharingParticipantName,
} from '@proton/meet/store/slices/screenShareStatusSlice';

export const useScreenShareLabel = () => {
    const isLocalScreenShare = useMeetSelector(selectIsLocalScreenShare);
    const presenterName = useMeetSelector(selectScreenSharingParticipantName);

    if (isLocalScreenShare) {
        // translator: ${presenterName} is your own display name, e.g. "Alex (you) is presenting"
        return c('Info').t`${presenterName} (you) is presenting`;
    }

    return presenterName
        ? // translator: ${presenterName} is the name of the meeting participant sharing their screen
          c('Info').t`${presenterName} is presenting`
        : c('Info').t`A participant is presenting`;
};
