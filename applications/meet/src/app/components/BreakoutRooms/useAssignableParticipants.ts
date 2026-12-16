import { c } from 'ttag';

import { useMeetSelector } from '@proton/meet/store/hooks';
import {
    selectLocalParticipantIdentity,
    selectParticipantDecryptedNameMap,
    selectParticipantsMap,
} from '@proton/meet/store/slices/participants/participantsSlice';

interface AssignableParticipant {
    participantUuid: string;
    name: string;
}

export const useAssignableParticipants = (): AssignableParticipant[] => {
    const participantsMap = useMeetSelector(selectParticipantsMap);
    const nameMap = useMeetSelector(selectParticipantDecryptedNameMap);
    const localParticipantIdentity = useMeetSelector(selectLocalParticipantIdentity);

    return Object.values(participantsMap)
        .filter(
            ({ ParticipantUUID, IsHost, IsAdmin }) =>
                ParticipantUUID !== localParticipantIdentity && !IsHost && !IsAdmin
        )
        .map(({ ParticipantUUID }) => ({
            participantUuid: ParticipantUUID,
            name: nameMap[ParticipantUUID] || c('Info').t`Loading...`,
        }))
        .sort((first, second) => first.name.localeCompare(second.name));
};
