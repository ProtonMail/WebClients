import { describe, expect, it, vi } from 'vitest';

import { ApiError } from '@proton/shared/lib/fetch/ApiError';

import type { BreakoutMetadata, BreakoutSession } from './breakoutRooms';
import {
    decryptBreakoutMetadata,
    encryptBreakoutAnnouncement,
    getDesiredRoomName,
    parseBreakoutMetadata,
    parseBreakoutsResponse,
    pickReturnAtMs,
    reportBreakoutError,
} from './breakoutRooms';
import {
    deriveEncryptionKeyFromSessionKey,
    encryptBreakoutAnnouncementWithKey,
    encryptBreakoutLabelWithKey,
} from './cryptoUtils';

const ROOM_A = 'ABCDEFGHJK-0A1B2C';
const ROOM_B = 'ABCDEFGHJK-3D4E5F';

const metadataBreakout = {
    State: 'Open',
    Rooms: [
        { RoomName: ROOM_A, EncryptedLabel: 'label-a' },
        { RoomName: ROOM_B, EncryptedLabel: 'label-b' },
    ],
    AllowReturnToMain: true,
    ReturnBy: 1_700_000_000,
    Announcement: { ID: 'announcement-1', EncryptedMessage: 'message', SentAt: 1_699_999_000 },
    PublishedAt: 1_699_999_500_000,
};

const toMetadataJson = (breakout: unknown) => JSON.stringify({ CaptionsDisabled: true, Breakout: breakout });

describe('parseBreakoutMetadata', () => {
    it('parses a valid breakout key into the encrypted session', () => {
        expect(parseBreakoutMetadata(toMetadataJson(metadataBreakout))).toEqual({
            ok: true,
            value: {
                state: 'Open',
                rooms: [
                    { roomName: ROOM_A, encryptedLabel: 'label-a' },
                    { roomName: ROOM_B, encryptedLabel: 'label-b' },
                ],
                allowReturnToMain: true,
                returnBy: 1_700_000_000,
                announcement: { id: 'announcement-1', encryptedMessage: 'message' },
                publishedAt: 1_699_999_500_000,
            },
        });
    });

    it('accepts a session with no timer and no announcement', () => {
        const result = parseBreakoutMetadata(
            toMetadataJson({ ...metadataBreakout, ReturnBy: null, Announcement: null })
        );

        expect(result).toMatchObject({ ok: true, value: { returnBy: null, announcement: null } });
    });

    it.each([
        ['no metadata', undefined],
        ['empty metadata', ''],
        ['metadata without a Breakout key', JSON.stringify({ CaptionsDisabled: true })],
        ['a null Breakout key', toMetadataJson(null)],
    ])('reads %s as no session', (_, metadataJson) => {
        expect(parseBreakoutMetadata(metadataJson)).toEqual({ ok: true, value: null });
    });

    it.each([
        ['metadata that is not JSON', 'not json', 'metadata'],
        ['metadata that is not an object', '[]', 'metadata'],
        ['an unknown state', toMetadataJson({ ...metadataBreakout, State: 'Closed' }), 'Breakout.State'],
        ['no rooms', toMetadataJson({ ...metadataBreakout, Rooms: [] }), 'Breakout.Rooms'],
        [
            'more than 20 rooms',
            toMetadataJson({
                ...metadataBreakout,
                Rooms: Array.from({ length: 21 }, () => ({ RoomName: ROOM_A, EncryptedLabel: 'label' })),
            }),
            'Breakout.Rooms',
        ],
        [
            'a room name without the link prefix',
            toMetadataJson({ ...metadataBreakout, Rooms: [{ RoomName: '0A1B2C', EncryptedLabel: 'label' }] }),
            'Breakout.Rooms[0].RoomName',
        ],
        [
            'a room name with a character outside the alphabet',
            toMetadataJson({
                ...metadataBreakout,
                Rooms: [{ RoomName: 'ABCDEFGHJK-0A1B2I', EncryptedLabel: 'label' }],
            }),
            'Breakout.Rooms[0].RoomName',
        ],
        [
            'a room without a label',
            toMetadataJson({ ...metadataBreakout, Rooms: [metadataBreakout.Rooms[0], { RoomName: ROOM_B }] }),
            'Breakout.Rooms[1].EncryptedLabel',
        ],
        [
            'a non-boolean return toggle',
            toMetadataJson({ ...metadataBreakout, AllowReturnToMain: 'yes' }),
            'Breakout.AllowReturnToMain',
        ],
        [
            'a ReturnBy that is not a number',
            toMetadataJson({ ...metadataBreakout, ReturnBy: '1700000000' }),
            'Breakout.ReturnBy',
        ],
        [
            'a missing PublishedAt',
            toMetadataJson({ ...metadataBreakout, PublishedAt: undefined }),
            'Breakout.PublishedAt',
        ],
        [
            'an announcement without a message',
            toMetadataJson({ ...metadataBreakout, Announcement: { ID: 'announcement-1', SentAt: 1 } }),
            'Breakout.Announcement.EncryptedMessage',
        ],
    ])('rejects %s and names the field', (_, metadataJson, field) => {
        expect(parseBreakoutMetadata(metadataJson)).toEqual({ ok: false, field });
    });

    it('rejects a PublishedAt that JSON turns into a non-finite number', () => {
        expect(parseBreakoutMetadata(toMetadataJson(metadataBreakout).replace('1699999500000', '1e400'))).toEqual({
            ok: false,
            field: 'Breakout.PublishedAt',
        });
    });
});

describe('parseBreakoutsResponse', () => {
    const session = {
        State: 'Closing',
        Rooms: metadataBreakout.Rooms,
        AllowReturnToMain: false,
        ReturnBy: 1_700_000_060,
        MyRoomName: ROOM_B,
        // What Slim-API sends to everyone but hosts and admins
        Assignments: null,
    };

    it('reads a participant session with its own room', () => {
        expect(parseBreakoutsResponse({ Code: 1000, Session: session })).toEqual({
            ok: true,
            value: {
                state: 'Closing',
                rooms: [
                    { roomName: ROOM_A, encryptedLabel: 'label-a' },
                    { roomName: ROOM_B, encryptedLabel: 'label-b' },
                ],
                allowReturnToMain: false,
                returnBy: 1_700_000_060,
                myRoomName: ROOM_B,
                assignments: null,
            },
        });
    });

    it('maps host assignments by participant', () => {
        const result = parseBreakoutsResponse({
            Code: 1000,
            Session: {
                ...session,
                MyRoomName: null,
                Assignments: [
                    { ParticipantUUID: 'participant-1', RoomName: ROOM_A },
                    { ParticipantUUID: 'participant-2', RoomName: ROOM_B },
                ],
            },
        });

        expect(result).toMatchObject({
            ok: true,
            value: { myRoomName: null, assignments: { 'participant-1': ROOM_A, 'participant-2': ROOM_B } },
        });
    });

    it('reads a null session as no session', () => {
        expect(parseBreakoutsResponse({ Code: 1000, Session: null })).toEqual({ ok: true, value: null });
    });

    it.each([
        ['a response without a session', { Code: 1000 }, 'Session'],
        ['an invalid own room', { Code: 1000, Session: { ...session, MyRoomName: 'main' } }, 'Session.MyRoomName'],
        [
            'an assignment to an invalid room',
            { Code: 1000, Session: { ...session, Assignments: [{ ParticipantUUID: 'participant-1', RoomName: 'x' }] } },
            'Session.Assignments[0].RoomName',
        ],
    ])('rejects %s and names the field', (_, response, field) => {
        expect(parseBreakoutsResponse(response)).toEqual({ ok: false, field });
    });
});

describe('getDesiredRoomName', () => {
    const session: BreakoutSession = {
        state: 'Open',
        rooms: [
            { roomName: ROOM_A, label: 'A' },
            { roomName: ROOM_B, label: 'B' },
        ],
        allowReturnToMain: true,
        returnBy: 1_700_000_000,
        myRoomName: ROOM_A,
        assignments: null,
    };

    const participant = {
        session,
        nowMs: 1_699_999_000_000,
        returnAtMs: 1_699_999_995_000,
        leftRoomName: null,
        isHostOrAdmin: false,
        hostVisit: null,
    };

    it('sends an assigned participant to their room', () => {
        expect(getDesiredRoomName(participant)).toBe(ROOM_A);
    });

    it('keeps an unassigned participant in the main room', () => {
        expect(getDesiredRoomName({ ...participant, session: { ...session, myRoomName: null } })).toBeNull();
    });

    it('keeps everyone in the main room when there is no session', () => {
        expect(getDesiredRoomName({ ...participant, session: null })).toBeNull();
    });

    it('sends everyone back to the main room once their return moment has come', () => {
        expect(getDesiredRoomName({ ...participant, nowMs: participant.returnAtMs })).toBeNull();
        expect(
            getDesiredRoomName({
                ...participant,
                isHostOrAdmin: true,
                hostVisit: { roomName: ROOM_B },
                nowMs: 1_700_000_000_000,
            })
        ).toBeNull();
    });

    it('keeps an assigned participant in their room when the session has no timer', () => {
        expect(getDesiredRoomName({ ...participant, returnAtMs: null, nowMs: 1_800_000_000_000 })).toBe(ROOM_A);
    });

    it('keeps a participant out of the room they left while it is still their assignment', () => {
        expect(getDesiredRoomName({ ...participant, leftRoomName: ROOM_A })).toBeNull();
        expect(getDesiredRoomName({ ...participant, leftRoomName: ROOM_B })).toBe(ROOM_A);
    });

    it('sends a host to the room they visit, and back to main when they leave it', () => {
        const host = { ...participant, isHostOrAdmin: true };

        expect(getDesiredRoomName({ ...host, hostVisit: { roomName: ROOM_B } })).toBe(ROOM_B);
        expect(getDesiredRoomName({ ...host, hostVisit: { roomName: null } })).toBeNull();
        expect(getDesiredRoomName(host)).toBe(ROOM_A);
    });

    it('ignores a visit picked by someone who is not a host or admin', () => {
        expect(getDesiredRoomName({ ...participant, hostVisit: { roomName: ROOM_B } })).toBe(ROOM_A);
    });
});

describe('pickReturnAtMs', () => {
    it('picks a moment within the last 10 seconds before ReturnBy', () => {
        expect(pickReturnAtMs(1_700_000_000, () => 0)).toBe(1_700_000_000_000);
        expect(pickReturnAtMs(1_700_000_000, () => 0.5)).toBe(1_699_999_995_000);
        expect(pickReturnAtMs(1_700_000_000, () => 0.999)).toBeGreaterThan(1_699_999_990_000);
    });

    it('stays in the window for any random draw', () => {
        for (let draw = 0; draw < 100; draw++) {
            const returnAtMs = pickReturnAtMs(1_700_000_000);

            expect(returnAtMs).toBeGreaterThanOrEqual(1_699_999_990_000);
            expect(returnAtMs).toBeLessThanOrEqual(1_700_000_000_000);
        }
    });
});

describe('decryptBreakoutMetadata', () => {
    const NEXT_SESSION_ROOM = 'ABCDEFGHJK-6G7H8J';

    const getKey = () =>
        deriveEncryptionKeyFromSessionKey({ data: crypto.getRandomValues(new Uint8Array(32)), algorithm: 'aes256' });

    const encryptedMetadata = async (key: CryptoKey, encryptedMessage?: string): Promise<BreakoutMetadata> => ({
        state: 'Open',
        rooms: [
            { roomName: ROOM_A, encryptedLabel: await encryptBreakoutLabelWithKey(key, 'Design') },
            { roomName: ROOM_B, encryptedLabel: await encryptBreakoutLabelWithKey(key, 'Marketing') },
        ],
        allowReturnToMain: true,
        returnBy: null,
        announcement: {
            id: 'announcement-1',
            encryptedMessage:
                encryptedMessage ??
                (await encryptBreakoutAnnouncement(key, {
                    message: 'Five minutes left',
                    sentAtMs: 1_699_999_000_123,
                    sessionRoomName: ROOM_B,
                })),
        },
        publishedAt: 1_699_999_500_000,
    });

    it('decrypts the labels, and the announcement with the time its sender put inside it', async () => {
        const key = await getKey();
        const reportMeetError = vi.fn();

        expect(await decryptBreakoutMetadata(key, await encryptedMetadata(key), reportMeetError)).toEqual({
            state: 'Open',
            rooms: [
                { roomName: ROOM_A, label: 'Design' },
                { roomName: ROOM_B, label: 'Marketing' },
            ],
            allowReturnToMain: true,
            returnBy: null,
            announcement: { id: 'announcement-1', message: 'Five minutes left', sentAtMs: 1_699_999_000_123 },
            publishedAt: 1_699_999_500_000,
        });
        expect(reportMeetError).not.toHaveBeenCalled();
    });

    it('leaves labels empty and drops the announcement when they do not decrypt, and reports it without them', async () => {
        const [encryptionKey, otherKey] = await Promise.all([getKey(), getKey()]);
        const reportMeetError = vi.fn();

        const decrypted = await decryptBreakoutMetadata(
            otherKey,
            await encryptedMetadata(encryptionKey),
            reportMeetError
        );

        expect(decrypted.rooms).toEqual([
            { roomName: ROOM_A, label: '' },
            { roomName: ROOM_B, label: '' },
        ]);
        expect(decrypted.announcement).toBeNull();
        expect(reportMeetError.mock.calls.map(([label]) => label).sort()).toEqual([
            'Breakout announcement could not be decrypted',
            'Breakout room label could not be decrypted',
            'Breakout room label could not be decrypted',
        ]);
    });

    it('leaves a label empty when it is not base64', async () => {
        const key = await getKey();
        const metadata = await encryptedMetadata(key);

        const decrypted = await decryptBreakoutMetadata(
            key,
            { ...metadata, rooms: [{ roomName: ROOM_A, encryptedLabel: '%%%' }, metadata.rooms[1]] },
            vi.fn()
        );

        expect(decrypted.rooms).toEqual([
            { roomName: ROOM_A, label: '' },
            { roomName: ROOM_B, label: 'Marketing' },
        ]);
    });

    it('drops an announcement sent in another session, which the server could show again in this one', async () => {
        const key = await getKey();
        const reportMeetError = vi.fn();
        const fromEarlierSession = await encryptBreakoutAnnouncement(key, {
            message: 'Five minutes left',
            sentAtMs: 1_699_999_000_123,
            sessionRoomName: NEXT_SESSION_ROOM,
        });

        const decrypted = await decryptBreakoutMetadata(
            key,
            await encryptedMetadata(key, fromEarlierSession),
            reportMeetError
        );

        expect(decrypted.announcement).toBeNull();
        expect(reportMeetError).toHaveBeenCalledWith('Breakout announcement is from another session');
    });

    it.each([
        ['plain text', 'Five minutes left', 'announcement'],
        ['no time', JSON.stringify({ Message: 'Hi', SessionRoomName: ROOM_A }), 'announcement.SentAt'],
        ['no session', JSON.stringify({ Message: 'Hi', SentAt: 1 }), 'announcement.SessionRoomName'],
    ])('drops an announcement with %s inside and reports the field only', async (_, plaintext, field) => {
        const key = await getKey();
        const reportMeetError = vi.fn();

        const decrypted = await decryptBreakoutMetadata(
            key,
            await encryptedMetadata(key, await encryptBreakoutAnnouncementWithKey(key, plaintext)),
            reportMeetError
        );

        expect(decrypted.announcement).toBeNull();
        expect(reportMeetError).toHaveBeenCalledWith('Breakout announcement is invalid', { context: { field } });
    });
});

describe('reportBreakoutError', () => {
    it('reports an error a caller swallows, but not a connection issue or a rate limit', () => {
        const reportMeetError = vi.fn();
        const report = reportBreakoutError(reportMeetError, 'Breakout session could not be fetched');
        const error = new Error('Invalid breakout session response at Session.Rooms');

        report(error);
        report(Object.assign(new Error('offline'), { name: 'OfflineError' }));
        report(Object.assign(new Error('API error'), { status: 429, data: {} }));

        expect(reportMeetError).toHaveBeenCalledTimes(1);
        expect(reportMeetError).toHaveBeenCalledWith('Breakout session could not be fetched', { context: { error } });
    });

    it('reports an API error without its request, which holds the meeting link name and the body', () => {
        const reportMeetError = vi.fn();
        const error = new ApiError('Unprocessable', 422, 'StatusCodeError');
        Object.assign(error, {
            data: { Code: 2001, Error: 'Invalid' },
            config: { url: 'meet/v1/meetings/links/ABCDEFGHJK/breakouts', data: { Participants: ['uuid'] } },
        });

        reportBreakoutError(reportMeetError, 'Breakout rooms could not be opened')(error);

        const reported = reportMeetError.mock.calls[0][1].context.error;
        expect(reported).toMatchObject({ status: 422, data: { Code: 2001, Error: 'Invalid' } });
        expect(JSON.stringify(reported)).not.toContain('ABCDEFGHJK');
        expect(JSON.stringify(reported)).not.toContain('uuid');
    });
});
