import { c } from 'ttag';

import type { BreakoutRoom } from '@proton/meet/utils/breakoutRooms';

export const getDefaultBreakoutRoomLabel = (index: number) => {
    const roomNumber = index + 1;
    return c('Label').t`Room ${roomNumber}`;
};

export const getBreakoutRoomLabel = (rooms: BreakoutRoom[], roomName: string) => {
    const index = rooms.findIndex((room) => room.roomName === roomName);
    if (index === -1) {
        return c('Label').t`Breakout room`;
    }
    return rooms[index].label || getDefaultBreakoutRoomLabel(index);
};
