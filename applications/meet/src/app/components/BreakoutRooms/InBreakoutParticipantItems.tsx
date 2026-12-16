import { c } from 'ttag';

import { useMeetSelector } from '@proton/meet/store/hooks';
import {
    selectBreakoutSession,
    selectCanManageBreakoutRooms,
    selectCurrentBreakoutRoomName,
} from '@proton/meet/store/slices/breakoutRoomsSlice';
import {
    selectParticipantDecryptedNameMap,
    selectParticipantsMap,
} from '@proton/meet/store/slices/participants/participantsSlice';
import type { ParticipantEntity } from '@proton/meet/types/types';
import { useFlag } from '@proton/unleash/useFlag';

import { ParticipantNameWithInitials } from '../ParticipantList/shared/ParticipantNameWithInitials';
import { getBreakoutRoomLabel } from './getBreakoutRoomLabel';

/** An empty search expression means no search is running, so everyone in a breakout room matches. */
export const useMatchingInBreakoutParticipants = (searchExpression: string, connectedIdentities: string[]) => {
    const isEnabled = useFlag('MeetBreakoutRooms');
    const participantsMap = useMeetSelector(selectParticipantsMap);
    const nameMap = useMeetSelector(selectParticipantDecryptedNameMap);
    const isInMainRoom = useMeetSelector(selectCurrentBreakoutRoomName) === null;

    if (!isEnabled || !isInMainRoom) {
        return [];
    }

    const lowerCaseSearchExpression = searchExpression.toLowerCase();
    return Object.values(participantsMap).filter(
        ({ ParticipantUUID, InBreakout }) =>
            InBreakout &&
            !connectedIdentities.includes(ParticipantUUID) &&
            (nameMap[ParticipantUUID] ?? '').toLowerCase().includes(lowerCaseSearchExpression)
    );
};

export const InBreakoutParticipantItems = ({ participants }: { participants: ParticipantEntity[] }) => {
    const nameMap = useMeetSelector(selectParticipantDecryptedNameMap);
    const canManage = useMeetSelector(selectCanManageBreakoutRooms);
    const rooms = useMeetSelector(selectBreakoutSession)?.rooms ?? [];

    const getStatus = (breakoutRoomName: string | null | undefined) => {
        const room = rooms.find(({ roomName }) => roomName === breakoutRoomName);
        if (!canManage || !room) {
            return c('Info').t`In a breakout room`;
        }
        const roomLabel = getBreakoutRoomLabel(rooms, room.roomName);
        // translator: status under a participant's name in the participant list, ${roomLabel} is the name the host gave the breakout room, e.g. "In a breakout room · Design"
        return c('Info').t`In a breakout room · ${roomLabel}`;
    };

    return participants.map(({ ParticipantUUID, BreakoutRoomName }) => (
        <li key={ParticipantUUID}>
            <ParticipantNameWithInitials
                identity={ParticipantUUID}
                participantName={nameMap[ParticipantUUID]}
                statusNode={<div className="text-sm color-hint w-full">{getStatus(BreakoutRoomName)}</div>}
            />
        </li>
    ));
};
