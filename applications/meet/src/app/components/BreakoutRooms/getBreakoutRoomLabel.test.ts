import { getBreakoutRoomLabel } from './getBreakoutRoomLabel';

const ROOMS = [
    { roomName: 'ABCDEFGHJK-0A1B2C', label: 'Design' },
    { roomName: 'ABCDEFGHJK-3D4E5F', label: '' },
];

describe('getBreakoutRoomLabel', () => {
    it('names a room by its label', () => {
        expect(getBreakoutRoomLabel(ROOMS, 'ABCDEFGHJK-0A1B2C')).toBe('Design');
    });

    it('numbers a room without a label by its place in the session', () => {
        expect(getBreakoutRoomLabel(ROOMS, 'ABCDEFGHJK-3D4E5F')).toBe('Room 2');
    });

    it('names a room the session does not list as a breakout room, not "Room 0"', () => {
        expect(getBreakoutRoomLabel(ROOMS, 'ABCDEFGHJK-9Z9Z9Z')).toBe('Breakout room');
        expect(getBreakoutRoomLabel([], 'ABCDEFGHJK-0A1B2C')).toBe('Breakout room');
    });
});
