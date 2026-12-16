import type { ThunkDispatch, UnknownAction } from '@reduxjs/toolkit';
import { configureStore } from '@reduxjs/toolkit';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import type { ProtonThunkArguments } from '@proton/redux-shared-store-types/interface';
import { HTTP_STATUS_CODE, SECOND } from '@proton/shared/lib/constants';

import type { BreakoutSession, DecryptedBreakoutMetadata } from '../../utils/breakoutRooms';
import {
    decryptBreakoutAnnouncementWithKey,
    decryptBreakoutLabelWithKey,
    decryptMetadataWithKey,
    deriveEncryptionKeyFromSessionKey,
    encryptBreakoutLabelWithKey,
} from '../../utils/cryptoUtils';
import { resetMeetingState } from '../resetMeetingState';
import { type MeetState, rootReducer } from '../rootReducer';
import type { MeetExtraThunkArguments } from '../store';
import {
    type BreakoutDraft,
    breakoutAnnouncementDismissed,
    breakoutDraftChanged,
    breakoutMetadataReceived,
    breakoutRoomLeft,
    breakoutRoomVisited,
    breakoutRoomsReducer,
    breakoutSessionFetched,
    breakoutSwitchFinished,
    breakoutSwitchStarted,
    currentBreakoutRoomChanged,
    fetchBreakoutSessionThunk,
    openBreakoutSessionThunk,
    resetBreakoutRooms,
    selectBreakoutAnnouncement,
    selectBreakoutDraft,
    selectBreakoutReceivedAnnouncements,
    selectBreakoutLeftRoomName,
    selectBreakoutSecondsLeft,
    selectBreakoutSession,
    selectBreakoutSwitchTarget,
    selectBreakoutHostVisit,
    selectCanManageBreakoutRooms,
    selectCurrentBreakoutRoomName,
    selectIsBreakoutSwitching,
    closeBreakoutSessionThunk,
    sendBreakoutAnnouncementThunk,
    startBreakoutCountdown,
    stopBreakoutCountdown,
    updateBreakoutAssignmentsThunk,
} from './breakoutRoomsSlice';
import {
    mergeParticipantsMap,
    participantsReducer,
    setLocalParticipantIdentity,
} from './participants/participantsSlice';

const ROOM_A = 'ABCDEFGHJK-0A1B2C';
const ROOM_B = 'ABCDEFGHJK-3D4E5F';
const NEXT_SESSION_ROOM = 'ABCDEFGHJK-6G7H8J';

const NOW_MS = 1_765_470_000_000;

const serverClock = vi.hoisted(() => ({ fixedMs: null as number | null }));

vi.mock('../../utils/serverNow', async (importOriginal) => {
    const { getServerNow } = await importOriginal<{ getServerNow: () => number }>();
    return { getServerNow: () => serverClock.fixedMs ?? getServerNow() };
});

const api = vi.fn();
const reportMeetError = vi.fn();

const createStore = () => {
    const store = configureStore({
        reducer: { ...breakoutRoomsReducer, ...participantsReducer },
        middleware: (getDefaultMiddleware) =>
            getDefaultMiddleware({ thunk: { extraArgument: { api } as unknown as MeetExtraThunkArguments } }),
    });

    return store as unknown as Omit<typeof store, 'dispatch' | 'getState'> & {
        dispatch: ThunkDispatch<MeetState, MeetExtraThunkArguments, UnknownAction>;
        getState: () => MeetState;
    };
};

const fetchedSession: BreakoutSession = {
    state: 'Open',
    rooms: [
        { roomName: ROOM_A, label: 'Design' },
        { roomName: ROOM_B, label: 'Marketing' },
    ],
    allowReturnToMain: true,
    returnBy: null,
    myRoomName: ROOM_A,
    assignments: null,
};

const metadata = (
    publishedAt: number,
    overrides: Partial<DecryptedBreakoutMetadata> = {}
): DecryptedBreakoutMetadata => ({
    state: 'Open',
    rooms: fetchedSession.rooms,
    allowReturnToMain: true,
    returnBy: null,
    announcement: null,
    publishedAt,
    ...overrides,
});

const announcement = (id: string, sentAtMs: number) => ({ id, message: `message ${id}`, sentAtMs });

const draft: BreakoutDraft = {
    roomCountInput: '3',
    labels: ['Design', 'Marketing', 'Sales'],
    mode: 'manual',
    manualRoomIndexes: { 'participant-1': 2, 'participant-2': null },
    timerInput: '15',
    allowReturnToMain: false,
};

describe('breakoutRoomsSlice', () => {
    describe('draft', () => {
        it('has no draft until the host edits one, then stores the edited draft', () => {
            const store = createStore();
            expect(selectBreakoutDraft(store.getState())).toBeNull();

            store.dispatch(breakoutDraftChanged(draft));

            expect(selectBreakoutDraft(store.getState())).toEqual(draft);
        });

        it('keeps the draft while a session opens, changes rooms and ends', () => {
            const store = createStore();
            store.dispatch(breakoutDraftChanged(draft));

            store.dispatch(breakoutSessionFetched(fetchedSession));
            store.dispatch(breakoutMetadataReceived(metadata(1000, { state: 'Closing' })));
            store.dispatch(currentBreakoutRoomChanged(ROOM_A));
            store.dispatch(breakoutMetadataReceived(null));
            store.dispatch(breakoutSessionFetched(null));

            expect(selectBreakoutDraft(store.getState())).toEqual(draft);
        });

        it('forgets the draft when the meeting state is reset', () => {
            const store = createStore();
            store.dispatch(breakoutDraftChanged(draft));

            store.dispatch(resetBreakoutRooms());

            expect(selectBreakoutDraft(store.getState())).toBeNull();
        });
    });

    describe('session', () => {
        it('stores the session read from GET /breakouts', () => {
            const store = createStore();

            store.dispatch(breakoutSessionFetched(fetchedSession));

            expect(selectBreakoutSession(store.getState())).toEqual(fetchedSession);
        });

        it('updates the session from metadata and keeps the own room and assignments read from the API', () => {
            const store = createStore();
            store.dispatch(breakoutSessionFetched({ ...fetchedSession, assignments: { 'participant-1': ROOM_B } }));

            store.dispatch(breakoutMetadataReceived(metadata(1000, { state: 'Closing', returnBy: 1_700_000_060 })));

            expect(selectBreakoutSession(store.getState())).toEqual({
                ...fetchedSession,
                state: 'Closing',
                returnBy: 1_700_000_060,
                assignments: { 'participant-1': ROOM_B },
            });
        });

        it('forgets the own room of a previous session when metadata shows a new one', () => {
            const store = createStore();
            store.dispatch(breakoutSessionFetched(fetchedSession));

            store.dispatch(
                breakoutMetadataReceived(metadata(1000, { rooms: [{ roomName: NEXT_SESSION_ROOM, label: 'Sales' }] }))
            );

            expect(selectBreakoutSession(store.getState())).toMatchObject({
                rooms: [{ roomName: NEXT_SESSION_ROOM, label: 'Sales' }],
                myRoomName: null,
                assignments: null,
            });
        });

        it('ends the session when the metadata has no breakout', () => {
            const store = createStore();
            store.dispatch(breakoutSessionFetched(fetchedSession));

            store.dispatch(breakoutMetadataReceived(null));

            expect(selectBreakoutSession(store.getState())).toBeNull();
        });

        it('ignores a publish older than or as old as the last one read in the room', () => {
            const store = createStore();
            store.dispatch(breakoutMetadataReceived(metadata(2000, { state: 'Closing' })));

            store.dispatch(breakoutMetadataReceived(metadata(1000, { state: 'Open' })));
            store.dispatch(breakoutMetadataReceived(metadata(2000, { state: 'Open' })));

            expect(selectBreakoutSession(store.getState())?.state).toBe('Closing');
        });

        it('reads the publishes of a new room from the start after a switch', () => {
            const store = createStore();
            store.dispatch(breakoutMetadataReceived(metadata(2000, { state: 'Closing' })));

            store.dispatch(currentBreakoutRoomChanged(ROOM_A));
            store.dispatch(breakoutMetadataReceived(metadata(2000, { state: 'Open' })));

            expect(selectBreakoutSession(store.getState())?.state).toBe('Open');
            expect(selectCurrentBreakoutRoomName(store.getState())).toBe(ROOM_A);
        });
    });

    describe('announcement', () => {
        it('does not show the announcement a room already had when the client joined it', () => {
            const store = createStore();

            store.dispatch(breakoutMetadataReceived(metadata(1000, { announcement: announcement('first', 100) })));
            store.dispatch(breakoutMetadataReceived(metadata(2000, { announcement: announcement('first', 100) })));

            expect(selectBreakoutAnnouncement(store.getState())).toBeNull();
        });

        it('shows an announcement sent while the client is in the room', () => {
            const store = createStore();
            store.dispatch(breakoutMetadataReceived(metadata(1000)));

            store.dispatch(breakoutMetadataReceived(metadata(2000, { announcement: announcement('second', 200) })));

            expect(selectBreakoutAnnouncement(store.getState())).toEqual(announcement('second', 200));
        });

        it('keeps a dismissed announcement hidden when the room republishes it', () => {
            const store = createStore();
            store.dispatch(breakoutMetadataReceived(metadata(1000)));
            store.dispatch(breakoutMetadataReceived(metadata(2000, { announcement: announcement('second', 200) })));

            store.dispatch(breakoutAnnouncementDismissed());
            store.dispatch(breakoutMetadataReceived(metadata(3000, { announcement: announcement('second', 200) })));

            expect(selectBreakoutAnnouncement(store.getState())).toBeNull();
        });

        it('hides the announcement of the previous room after a switch', () => {
            const store = createStore();
            store.dispatch(breakoutMetadataReceived(metadata(1000)));
            store.dispatch(breakoutMetadataReceived(metadata(2000, { announcement: announcement('second', 200) })));

            store.dispatch(currentBreakoutRoomChanged(ROOM_B));
            store.dispatch(breakoutMetadataReceived(metadata(2000, { announcement: announcement('second', 200) })));

            expect(selectBreakoutAnnouncement(store.getState())).toBeNull();
            expect(selectBreakoutReceivedAnnouncements(store.getState())).toEqual([]);
        });

        it('keeps every announcement received in the room for the chat, dismissed ones included', () => {
            const store = createStore();
            store.dispatch(breakoutMetadataReceived(metadata(1000)));
            store.dispatch(breakoutMetadataReceived(metadata(2000, { announcement: announcement('second', 200) })));
            store.dispatch(breakoutAnnouncementDismissed());

            store.dispatch(breakoutMetadataReceived(metadata(3000, { announcement: announcement('third', 300) })));

            expect(selectBreakoutReceivedAnnouncements(store.getState())).toEqual([
                announcement('second', 200),
                announcement('third', 300),
            ]);
        });

        it.each([
            ['an older announcement under a new ID', announcement('replayed', 100)],
            ['the same announcement under a new ID', announcement('replayed', 200)],
        ])('drops %s, which the server can send again', (_, replayed) => {
            const store = createStore();
            store.dispatch(breakoutMetadataReceived(metadata(1000)));
            store.dispatch(breakoutMetadataReceived(metadata(2000, { announcement: announcement('second', 200) })));
            store.dispatch(breakoutAnnouncementDismissed());

            store.dispatch(breakoutMetadataReceived(metadata(3000, { announcement: replayed })));

            expect(selectBreakoutAnnouncement(store.getState())).toBeNull();
            expect(selectBreakoutReceivedAnnouncements(store.getState())).toEqual([announcement('second', 200)]);
        });
    });

    describe('host visit', () => {
        it('stores the room a host chose, and the main room as a choice of its own', () => {
            const store = createStore();
            store.dispatch(breakoutSessionFetched(fetchedSession));
            expect(selectBreakoutHostVisit(store.getState())).toBeNull();

            store.dispatch(breakoutRoomVisited(ROOM_B));
            expect(selectBreakoutHostVisit(store.getState())).toEqual({ roomName: ROOM_B });

            store.dispatch(breakoutRoomVisited(null));
            expect(selectBreakoutHostVisit(store.getState())).toEqual({ roomName: null });
        });

        it('keeps the visit while the same session is updated', () => {
            const store = createStore();
            store.dispatch(breakoutSessionFetched(fetchedSession));
            store.dispatch(breakoutRoomVisited(ROOM_B));

            store.dispatch(breakoutMetadataReceived(metadata(1000, { state: 'Closing' })));
            store.dispatch(breakoutSessionFetched({ ...fetchedSession, state: 'Closing' }));

            expect(selectBreakoutHostVisit(store.getState())).toEqual({ roomName: ROOM_B });
        });

        it.each([
            ['the metadata has no breakout', breakoutMetadataReceived(null)],
            ['GET /breakouts has no session', breakoutSessionFetched(null)],
            [
                'a new session starts',
                breakoutMetadataReceived(metadata(1000, { rooms: [{ roomName: NEXT_SESSION_ROOM, label: 'Sales' }] })),
            ],
        ])('forgets the visit when %s', (_, action) => {
            const store = createStore();
            store.dispatch(breakoutSessionFetched(fetchedSession));
            store.dispatch(breakoutRoomVisited(ROOM_B));

            store.dispatch(action);

            expect(selectBreakoutHostVisit(store.getState())).toBeNull();
        });
    });

    describe('who manages the breakout rooms', () => {
        it('is the host or admin of the main room', () => {
            const store = createStore();
            store.dispatch(setLocalParticipantIdentity('host'));
            expect(selectCanManageBreakoutRooms(store.getState())).toBe(false);

            store.dispatch(
                mergeParticipantsMap({ host: { ParticipantUUID: 'host', EncryptedDisplayName: '', IsHost: 1 } })
            );

            expect(selectCanManageBreakoutRooms(store.getState())).toBe(true);
        });

        it('is whoever GET /breakouts sends the assignments to, as a breakout identity is not in the participant list', () => {
            const store = createStore();
            store.dispatch(breakoutSessionFetched(fetchedSession));
            expect(selectCanManageBreakoutRooms(store.getState())).toBe(false);

            store.dispatch(breakoutSessionFetched({ ...fetchedSession, assignments: {} }));

            expect(selectCanManageBreakoutRooms(store.getState())).toBe(true);
        });
    });

    describe('room left', () => {
        it('keeps the room left while the fetched assignment is still that room', () => {
            const store = createStore();
            store.dispatch(breakoutSessionFetched(fetchedSession));
            store.dispatch(breakoutRoomLeft(ROOM_A));

            store.dispatch(breakoutSessionFetched(fetchedSession));
            store.dispatch(breakoutMetadataReceived(metadata(1)));

            expect(selectBreakoutLeftRoomName(store.getState())).toBe(ROOM_A);
        });

        it.each([
            ['another room', ROOM_B],
            ['no room', null],
        ])('forgets the room left once a fetch assigns %s', (_name, myRoomName) => {
            const store = createStore();
            store.dispatch(breakoutSessionFetched(fetchedSession));
            store.dispatch(breakoutRoomLeft(ROOM_A));

            store.dispatch(breakoutSessionFetched({ ...fetchedSession, myRoomName }));

            expect(selectBreakoutLeftRoomName(store.getState())).toBeNull();
        });

        it('ends a host visit to the room left, as a choice of the main room', () => {
            const store = createStore();
            store.dispatch(breakoutSessionFetched({ ...fetchedSession, myRoomName: null }));
            store.dispatch(breakoutRoomVisited(ROOM_B));

            store.dispatch(breakoutRoomLeft(ROOM_B));

            expect(selectBreakoutHostVisit(store.getState())).toEqual({ roomName: null });
        });

        it('keeps a host visit to another room', () => {
            const store = createStore();
            store.dispatch(breakoutSessionFetched({ ...fetchedSession, myRoomName: null }));
            store.dispatch(breakoutRoomVisited(ROOM_B));

            store.dispatch(breakoutRoomLeft(ROOM_A));

            expect(selectBreakoutHostVisit(store.getState())).toEqual({ roomName: ROOM_B });
        });
    });

    it('tracks a room switch in progress', () => {
        const store = createStore();

        store.dispatch(breakoutSwitchStarted(null));
        expect(selectIsBreakoutSwitching(store.getState())).toBe(true);
        expect(selectBreakoutSwitchTarget(store.getState())).toEqual({ roomName: null });

        store.dispatch(breakoutSwitchFinished());
        expect(selectIsBreakoutSwitching(store.getState())).toBe(false);
    });

    describe('countdown', () => {
        const NOW_SECONDS = 1_700_000_000;

        const startInRoom = (returnBy: number | null) => {
            const store = createStore();
            store.dispatch(breakoutSessionFetched({ ...fetchedSession, returnBy }));
            store.dispatch(currentBreakoutRoomChanged(ROOM_A));
            store.dispatch(startBreakoutCountdown());
            return store;
        };

        beforeEach(() => {
            vi.useFakeTimers({ now: NOW_SECONDS * SECOND });
        });

        afterEach(() => {
            vi.useRealTimers();
        });

        it('waits with one timer for the last minute, ticks through it, and stops when the rooms close', () => {
            const store = startInRoom(NOW_SECONDS + 90);

            expect(selectBreakoutSecondsLeft(store.getState())).toBeNull();
            expect(vi.getTimerCount()).toBe(1);

            vi.advanceTimersByTime(30 * SECOND);
            expect(selectBreakoutSecondsLeft(store.getState())).toBe(60);

            vi.advanceTimersByTime(59 * SECOND);
            expect(selectBreakoutSecondsLeft(store.getState())).toBe(1);

            vi.advanceTimersByTime(SECOND);
            expect(selectBreakoutSecondsLeft(store.getState())).toBeNull();
            expect(vi.getTimerCount()).toBe(0);
        });

        it('counts down in the main room too', () => {
            const store = createStore();
            store.dispatch(breakoutSessionFetched({ ...fetchedSession, returnBy: NOW_SECONDS + 30 }));
            store.dispatch(startBreakoutCountdown());

            expect(selectBreakoutSecondsLeft(store.getState())).toBe(30);
            expect(vi.getTimerCount()).toBe(1);
        });

        it('leaves no timer behind when the meeting state is reset', () => {
            const { dispatch } = configureStore({ reducer: rootReducer }) as unknown as {
                dispatch: ThunkDispatch<MeetState, ProtonThunkArguments, UnknownAction>;
            };
            dispatch(breakoutSessionFetched({ ...fetchedSession, returnBy: NOW_SECONDS + 90 }));
            dispatch(currentBreakoutRoomChanged(ROOM_A));
            dispatch(startBreakoutCountdown());
            expect(vi.getTimerCount()).toBe(1);

            dispatch(resetMeetingState());

            expect(vi.getTimerCount()).toBe(0);
        });

        it('clears the seconds left and the timer when stopped', () => {
            const store = startInRoom(NOW_SECONDS + 30);
            expect(selectBreakoutSecondsLeft(store.getState())).toBe(30);

            store.dispatch(stopBreakoutCountdown());

            expect(selectBreakoutSecondsLeft(store.getState())).toBeNull();
            expect(vi.getTimerCount()).toBe(0);
        });
    });

    describe('API', () => {
        let key: CryptoKey;

        const apiError = (status: number) => Object.assign(new Error('API error'), { status, data: {} });

        beforeAll(async () => {
            key = await deriveEncryptionKeyFromSessionKey({
                data: crypto.getRandomValues(new Uint8Array(32)),
                algorithm: 'aes256',
            });
        });

        beforeEach(() => {
            api.mockReset();
            reportMeetError.mockReset();
            serverClock.fixedMs = NOW_MS;
        });

        afterEach(() => {
            serverClock.fixedMs = null;
        });

        const sessionResponse = async () => ({
            Code: 1000,
            Session: {
                State: 'Open',
                Rooms: [
                    { RoomName: ROOM_A, EncryptedLabel: await encryptBreakoutLabelWithKey(key, 'Design') },
                    { RoomName: ROOM_B, EncryptedLabel: await encryptBreakoutLabelWithKey(key, 'Marketing') },
                ],
                AllowReturnToMain: true,
                ReturnBy: null,
                MyRoomName: ROOM_A,
                Assignments: [{ ParticipantUUID: 'participant-1', RoomName: ROOM_B }],
            },
        });

        it('stores the fetched session with decrypted labels', async () => {
            const store = createStore();
            api.mockResolvedValue(await sessionResponse());

            await store.dispatch(
                fetchBreakoutSessionThunk({ meetingLinkName: 'ABCDEFGHJK', decryptionKey: key, reportMeetError })
            );

            expect(selectBreakoutSession(store.getState())).toEqual({
                ...fetchedSession,
                assignments: { 'participant-1': ROOM_B },
            });
        });

        it('keeps the stored session when the API answers with an invalid session', async () => {
            const store = createStore();
            store.dispatch(breakoutSessionFetched(fetchedSession));
            api.mockResolvedValue({ Code: 1000, Session: { State: 'Open' } });

            await expect(
                store.dispatch(
                    fetchBreakoutSessionThunk({ meetingLinkName: 'ABCDEFGHJK', decryptionKey: key, reportMeetError })
                )
            ).rejects.toThrow('Invalid breakout session response at Session.Rooms');

            expect(selectBreakoutSession(store.getState())).toEqual(fetchedSession);
        });

        it('opens a session with labels only the meeting key can read', async () => {
            const store = createStore();
            api.mockResolvedValue(await sessionResponse());

            const result = await store.dispatch(
                openBreakoutSessionThunk({
                    meetingLinkName: 'ABCDEFGHJK',
                    decryptionKey: key,
                    reportMeetError,
                    roomLabels: ['Design', 'Marketing'],
                    assignments: [{ participantUuid: 'participant-1', roomIndex: 1 }],
                    durationSeconds: 600,
                    allowReturnToMain: true,
                })
            );

            const { method, url, data } = api.mock.calls[0][0];
            expect(result).toBe('opened');
            expect({ method, url }).toEqual({ method: 'post', url: 'meet/v1/meetings/links/ABCDEFGHJK/breakouts' });
            expect(data).toMatchObject({
                Assignments: [{ ParticipantUUID: 'participant-1', RoomIndex: 1 }],
                DurationSeconds: 600,
                AllowReturnToMain: true,
            });
            expect(data.Rooms.map(({ EncryptedLabel }: { EncryptedLabel: string }) => EncryptedLabel)).not.toContain(
                'Design'
            );
            expect(
                await Promise.all(
                    data.Rooms.map(({ EncryptedLabel }: { EncryptedLabel: string }) =>
                        decryptBreakoutLabelWithKey(key, EncryptedLabel)
                    )
                )
            ).toEqual(['Design', 'Marketing']);
            expect(selectBreakoutSession(store.getState())?.rooms).toEqual(fetchedSession.rooms);
        });

        it.each([
            [HTTP_STATUS_CODE.CONFLICT, 'alreadyOpen'],
            [HTTP_STATUS_CODE.TOO_MANY_REQUESTS, 'rateLimited'],
        ])('reports an HTTP %s on open as %s', async (status, expected) => {
            const store = createStore();
            api.mockRejectedValue(apiError(status));

            const result = await store.dispatch(
                openBreakoutSessionThunk({
                    meetingLinkName: 'ABCDEFGHJK',
                    decryptionKey: key,
                    reportMeetError,
                    roomLabels: ['Design'],
                    assignments: [],
                    durationSeconds: null,
                    allowReturnToMain: false,
                })
            );

            expect(result).toBe(expected);
            expect(selectBreakoutSession(store.getState())).toBeNull();
        });

        it('reports an HTTP 429 on an announcement as rateLimited', async () => {
            api.mockRejectedValue(apiError(HTTP_STATUS_CODE.TOO_MANY_REQUESTS));

            const result = await createStore().dispatch(
                sendBreakoutAnnouncementThunk({
                    meetingLinkName: 'ABCDEFGHJK',
                    decryptionKey: key,
                    sessionRoomName: ROOM_A,
                    message: 'Hi',
                })
            );

            expect(result).toBe('rateLimited');
        });

        it('lets a refused announcement reach the caller instead of calling it too long', async () => {
            api.mockRejectedValue(apiError(HTTP_STATUS_CODE.UNPROCESSABLE_ENTITY));

            await expect(
                createStore().dispatch(
                    sendBreakoutAnnouncementThunk({
                        meetingLinkName: 'ABCDEFGHJK',
                        decryptionKey: key,
                        sessionRoomName: ROOM_A,
                        message: 'Hi',
                    })
                )
            ).rejects.toThrow('API error');
        });

        it.each([
            // 1945 bytes of text, 75 bytes of JSON around it, the 12-byte IV and the 16-byte tag reach the 2048-byte limit
            ['é'.repeat(972) + 'a', 'sent'],
            ['é'.repeat(972) + 'aa', 'tooLong'],
        ])(
            'sends an announcement up to the encrypted size limit, and reports a longer one as too long',
            async (message, expected) => {
                api.mockResolvedValue({ Code: 1000 });

                const result = await createStore().dispatch(
                    sendBreakoutAnnouncementThunk({
                        meetingLinkName: 'ABCDEFGHJK',
                        decryptionKey: key,
                        sessionRoomName: ROOM_A,
                        message,
                    })
                );

                expect(result).toBe(expected);
                expect(api).toHaveBeenCalledTimes(expected === 'sent' ? 1 : 0);
            }
        );

        it('sends an announcement only the meeting key can read, and never as a label or meeting name', async () => {
            api.mockResolvedValue({ Code: 1000 });

            const result = await createStore().dispatch(
                sendBreakoutAnnouncementThunk({
                    meetingLinkName: 'ABCDEFGHJK',
                    decryptionKey: key,
                    sessionRoomName: ROOM_A,
                    message: 'Five minutes left',
                })
            );

            const { EncryptedMessage } = api.mock.calls[0][0].data;
            expect(result).toBe('sent');
            expect(JSON.parse(await decryptBreakoutAnnouncementWithKey(key, EncryptedMessage))).toEqual({
                Message: 'Five minutes left',
                SentAt: NOW_MS,
                SessionRoomName: ROOM_A,
            });
            await expect(decryptBreakoutLabelWithKey(key, EncryptedMessage)).rejects.toThrow();
            await expect(decryptMetadataWithKey(key, EncryptedMessage)).rejects.toThrow();
        });

        it('reports a reassignment as done when only the refresh after it fails, and reports the refresh', async () => {
            const store = createStore();
            api.mockResolvedValueOnce({ Code: 1000 }).mockResolvedValueOnce({ Code: 1000, Session: { State: 'Open' } });

            await expect(
                store.dispatch(
                    updateBreakoutAssignmentsThunk({
                        meetingLinkName: 'ABCDEFGHJK',
                        decryptionKey: key,
                        reportMeetError,
                        assignments: [{ participantUuid: 'participant-1', roomName: ROOM_B }],
                    })
                )
            ).resolves.toBeUndefined();
            expect(api).toHaveBeenCalledTimes(2);
            expect(reportMeetError).toHaveBeenCalledWith('Breakout session could not be fetched after a move', {
                context: { error: new Error('Invalid breakout session response at Session.Rooms') },
            });
        });

        it('lets a refused reassignment reach the caller', async () => {
            api.mockRejectedValue(apiError(HTTP_STATUS_CODE.UNPROCESSABLE_ENTITY));

            await expect(
                createStore().dispatch(
                    updateBreakoutAssignmentsThunk({
                        meetingLinkName: 'ABCDEFGHJK',
                        decryptionKey: key,
                        reportMeetError,
                        assignments: [{ participantUuid: 'participant-1', roomName: null }],
                    })
                )
            ).rejects.toThrow('API error');
        });

        it('closes the rooms with no request body', async () => {
            api.mockResolvedValue({ Code: 1000 });

            await createStore().dispatch(closeBreakoutSessionThunk({ meetingLinkName: 'ABCDEFGHJK' }));

            expect(api).toHaveBeenCalledWith({
                method: 'post',
                url: 'meet/v1/meetings/links/ABCDEFGHJK/breakouts/close',
            });
        });

        it('lets other API failures reach the caller', async () => {
            api.mockRejectedValue(apiError(HTTP_STATUS_CODE.INTERNAL_SERVER_ERROR));

            await expect(
                createStore().dispatch(
                    sendBreakoutAnnouncementThunk({
                        meetingLinkName: 'ABCDEFGHJK',
                        decryptionKey: key,
                        sessionRoomName: ROOM_A,
                        message: 'Hi',
                    })
                )
            ).rejects.toThrow('API error');
        });
    });
});
