import { Provider } from 'react-redux';

import { useRoomContext } from '@livekit/components-react';
import { configureStore } from '@reduxjs/toolkit';
import { act, renderHook } from '@testing-library/react';
import { EventEmitter } from 'events';
import { RoomEvent } from 'livekit-client';
import type { Mock } from 'vitest';

import { rootReducer } from '@proton/meet/store/rootReducer';
import { selectBreakoutAnnouncement, selectBreakoutSession } from '@proton/meet/store/slices/breakoutRoomsSlice';
import { setCurrentMeeting } from '@proton/meet/store/slices/currentMeeting';
import { MeetingSideBars, toggleSideBarState } from '@proton/meet/store/slices/uiStateSlice';
import { decryptBreakoutMetadata, encryptBreakoutAnnouncement } from '@proton/meet/utils/breakoutRooms';
import { deriveEncryptionKeyFromSessionKey, encryptBreakoutLabelWithKey } from '@proton/meet/utils/cryptoUtils';
import { ProtonStoreContext } from '@proton/react-redux-store/ProtonStoreContext';
import { SECOND } from '@proton/shared/lib/constants';

import { CHAT_MESSAGE_MAX_LENGTH } from '../../constants';
import { BREAKOUT_POLL_INTERVAL_MS, useBreakoutRoomsFeed } from './useBreakoutRoomsFeed';

vi.mock('@livekit/components-react', () => ({ useRoomContext: vi.fn() }));
const flags = vi.hoisted(() => ({ enabled: true }));
vi.mock('@proton/unleash/useFlag', () => ({ useFlag: () => flags.enabled }));
const reportMeetError = vi.hoisted(() => vi.fn());
vi.mock('@proton/meet/hooks/useMeetErrorReporting', () => ({ useMeetErrorReporting: () => ({ reportMeetError }) }));
vi.mock('@proton/meet/utils/breakoutRooms', async (importOriginal) => {
    const original = await importOriginal<{ decryptBreakoutMetadata: typeof decryptBreakoutMetadata }>();
    return { ...original, decryptBreakoutMetadata: vi.fn(original.decryptBreakoutMetadata) };
});

const MEETING_LINK_NAME = 'ABCDEFGHJK';
const ROOM_A = `${MEETING_LINK_NAME}-0A1B2C`;

let key: CryptoKey;

const breakoutMetadata = async (
    publishedAt: number,
    state: 'Open' | 'Closing' = 'Open',
    announcementMessage: string | null = null
) =>
    JSON.stringify({
        Breakout: {
            State: state,
            Rooms: [{ RoomName: ROOM_A, EncryptedLabel: await encryptBreakoutLabelWithKey(key, 'Design') }],
            AllowReturnToMain: true,
            ReturnBy: null,
            Announcement: announcementMessage && {
                ID: 'announcement',
                EncryptedMessage: await encryptBreakoutAnnouncement(key, {
                    message: announcementMessage,
                    sentAtMs: publishedAt,
                    sessionRoomName: ROOM_A,
                }),
                SentAt: publishedAt,
            },
            PublishedAt: publishedAt,
        },
    });

const setup = () => {
    const room = Object.assign(new EventEmitter(), { metadata: undefined as string | undefined });
    (useRoomContext as Mock).mockReturnValue(room);
    const api = vi.fn(() => new Promise(() => {}));
    const getParticipants = vi.fn().mockResolvedValue(undefined);
    const store = configureStore({
        reducer: rootReducer,
        middleware: (getDefaultMiddleware) =>
            getDefaultMiddleware({ serializableCheck: false, thunk: { extraArgument: { api } as never } }),
    });
    store.dispatch(setCurrentMeeting({ meetingLinkName: MEETING_LINK_NAME }));

    const { unmount } = renderHook(
        () => useBreakoutRoomsFeed({ decryptionKeyRef: { current: key }, getParticipants }),
        {
            wrapper: ({ children }) => (
                <Provider context={ProtonStoreContext} store={store}>
                    {children}
                </Provider>
            ),
        }
    );

    const emit = async (event: RoomEvent, ...args: unknown[]) => {
        await act(async () => {
            room.emit(event, ...args);
        });
    };

    return { room, api, getParticipants, store, emit, unmount };
};

const getBreakoutsCalls = (api: Mock) =>
    api.mock.calls.filter(([request]) => request.method === 'get' && request.url.endsWith('/breakouts'));

describe('useBreakoutRoomsFeed', () => {
    beforeAll(async () => {
        key = await deriveEncryptionKeyFromSessionKey({
            data: crypto.getRandomValues(new Uint8Array(32)),
            algorithm: 'aes256',
        });
    });

    beforeEach(() => {
        flags.enabled = true;
        reportMeetError.mockClear();
    });

    afterEach(() => {
        vi.useRealTimers();
        vi.restoreAllMocks();
    });

    it('reads the breakout session from the room metadata, with its labels decrypted', async () => {
        const { store, emit } = setup();

        await emit(RoomEvent.RoomMetadataChanged, await breakoutMetadata(1000));

        await vi.waitFor(() =>
            expect(selectBreakoutSession(store.getState())).toMatchObject({
                state: 'Open',
                rooms: [{ roomName: ROOM_A, label: 'Design' }],
            })
        );
    });

    it.each([
        ['is not JSON', 'not json', 'metadata'],
        ['has a breakout with a missing field', JSON.stringify({ Breakout: { State: 'Open' } }), 'Breakout.Rooms'],
    ])('ignores metadata that %s, and reports the field', async (_, metadata, field) => {
        const { store, emit } = setup();
        await emit(RoomEvent.RoomMetadataChanged, await breakoutMetadata(1000));
        await vi.waitFor(() => expect(selectBreakoutSession(store.getState())).not.toBeNull());

        await emit(RoomEvent.RoomMetadataChanged, metadata);

        expect(selectBreakoutSession(store.getState())?.state).toBe('Open');
        expect(reportMeetError).toHaveBeenCalledWith('Invalid breakout room metadata', { context: { field } });
    });

    it('reports a GET /breakouts answer it cannot read', async () => {
        const { room, api, emit } = setup();
        api.mockResolvedValue({ Code: 1000, Session: { State: 'Open' } } as never);
        room.metadata = await breakoutMetadata(1000);

        await emit(RoomEvent.Connected);

        await vi.waitFor(() =>
            expect(reportMeetError).toHaveBeenCalledWith('Breakout session could not be fetched', {
                context: { error: new Error('Invalid breakout session response at Session.Rooms') },
            })
        );
    });

    it('cuts a message from the host to the chat message length limit', async () => {
        const { store, emit } = setup();
        await emit(RoomEvent.RoomMetadataChanged, await breakoutMetadata(1000));
        await vi.waitFor(() => expect(selectBreakoutSession(store.getState())).not.toBeNull());

        await emit(RoomEvent.RoomMetadataChanged, await breakoutMetadata(2000, 'Open', 'a'.repeat(3000)));

        await vi.waitFor(() =>
            expect(selectBreakoutAnnouncement(store.getState())?.message).toBe('a'.repeat(CHAT_MESSAGE_MAX_LENGTH))
        );
    });

    it('ignores a publish older than the one it already read', async () => {
        const { store, emit } = setup();
        await emit(RoomEvent.RoomMetadataChanged, await breakoutMetadata(2000, 'Closing'));
        await vi.waitFor(() => expect(selectBreakoutSession(store.getState())?.state).toBe('Closing'));

        await emit(RoomEvent.RoomMetadataChanged, await breakoutMetadata(1000, 'Open'));
        await act(() => vi.mocked(decryptBreakoutMetadata).mock.results.at(-1)?.value);

        expect(selectBreakoutSession(store.getState())?.state).toBe('Closing');
    });

    it('reads GET /breakouts and the participants once, after a random delay of up to 1 s, when the metadata changes', async () => {
        vi.spyOn(Math, 'random').mockReturnValue(0.5);
        const { api, getParticipants, emit } = setup();
        vi.useFakeTimers();

        await emit(RoomEvent.RoomMetadataChanged, 'not json');
        await emit(RoomEvent.RoomMetadataChanged, 'not json');
        await act(async () => vi.advanceTimersByTime(0.5 * SECOND - 1));
        expect(getBreakoutsCalls(api)).toHaveLength(0);

        await act(async () => vi.advanceTimersByTime(1));
        expect(getBreakoutsCalls(api)).toHaveLength(1);
        expect(getParticipants).toHaveBeenCalledWith(MEETING_LINK_NAME);
    });

    it('reads the metadata and GET /breakouts as soon as the room is connected', async () => {
        const { room, api, store, emit } = setup();
        room.metadata = await breakoutMetadata(1000);

        await emit(RoomEvent.Connected);

        expect(getBreakoutsCalls(api)).toHaveLength(1);
        await vi.waitFor(() => expect(selectBreakoutSession(store.getState())).not.toBeNull());
    });

    it('polls GET /breakouts every 5 seconds while the breakout rooms panel is open', async () => {
        vi.useFakeTimers();
        const { api, store } = setup();

        await act(async () => store.dispatch(toggleSideBarState(MeetingSideBars.BreakoutRooms)));
        await act(async () => vi.advanceTimersByTime(2 * BREAKOUT_POLL_INTERVAL_MS));
        expect(getBreakoutsCalls(api)).toHaveLength(2);

        await act(async () => store.dispatch(toggleSideBarState(MeetingSideBars.BreakoutRooms)));
        await act(async () => vi.advanceTimersByTime(2 * BREAKOUT_POLL_INTERVAL_MS));
        expect(getBreakoutsCalls(api)).toHaveLength(2);
    });

    it('reads nothing while the flag is off', async () => {
        flags.enabled = false;
        const { api, store, emit } = setup();

        await emit(RoomEvent.Connected);
        await emit(RoomEvent.RoomMetadataChanged, await breakoutMetadata(1000));

        expect(api).not.toHaveBeenCalled();
        expect(selectBreakoutSession(store.getState())).toBeNull();
    });
});
