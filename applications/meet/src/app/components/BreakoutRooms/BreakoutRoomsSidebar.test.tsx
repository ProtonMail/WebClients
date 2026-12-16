import { Provider } from 'react-redux';

import { configureStore } from '@reduxjs/toolkit';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent, { type UserEvent } from '@testing-library/user-event';
import type { Mock } from 'vitest';

import { rootReducer } from '@proton/meet/store/rootReducer';
import { breakoutSessionFetched } from '@proton/meet/store/slices/breakoutRoomsSlice';
import { setCurrentMeeting } from '@proton/meet/store/slices/currentMeeting';
import {
    mergeParticipantDecryptedNameMap,
    mergeParticipantsMap,
    setLocalParticipantIdentity,
} from '@proton/meet/store/slices/participants/participantsSlice';
import { MeetingSideBars, openSideBar } from '@proton/meet/store/slices/uiStateSlice';
import { deriveEncryptionKeyFromSessionKey, encryptBreakoutLabelWithKey } from '@proton/meet/utils/cryptoUtils';
import { ProtonStoreContext } from '@proton/react-redux-store/ProtonStoreContext';

import { MeetContext, type MeetContextValues } from '../../contexts/MeetContext';
import { BreakoutRoomsSidebar } from './BreakoutRoomsSidebar';

const flags = vi.hoisted(() => ({ enabled: true }));
vi.mock('@proton/unleash/useFlag', () => ({ useFlag: () => flags.enabled }));
const announce = vi.hoisted(() => vi.fn());
vi.mock('@proton/components/components/liveAnnouncer/useAnnounce', () => ({ useAnnounce: () => announce }));
const reportMeetError = vi.hoisted(() => vi.fn());
vi.mock('@proton/meet/hooks/useMeetErrorReporting', () => ({ useMeetErrorReporting: () => ({ reportMeetError }) }));

const MEETING_LINK_NAME = 'ABCDEFGHJK';
const ROOM_A = `${MEETING_LINK_NAME}-0A1B2C`;
const ROOM_B = `${MEETING_LINK_NAME}-3D4E5F`;

let key: CryptoKey;

const apiError = (status: number) => Object.assign(new Error('API error'), { status, data: {} });

const sessionResponse = async (aliceRoomName = ROOM_A) => ({
    Code: 1000,
    Session: {
        State: 'Open',
        Rooms: [
            { RoomName: ROOM_A, EncryptedLabel: await encryptBreakoutLabelWithKey(key, 'Design') },
            { RoomName: ROOM_B, EncryptedLabel: await encryptBreakoutLabelWithKey(key, 'Marketing') },
        ],
        AllowReturnToMain: true,
        ReturnBy: null,
        MyRoomName: null,
        Assignments: [{ ParticipantUUID: 'alice', RoomName: aliceRoomName }],
    },
});

const renderPanel = ({ isHost = true } = {}) => {
    const api = vi.fn();
    const store = configureStore({
        reducer: rootReducer,
        middleware: (getDefaultMiddleware) =>
            getDefaultMiddleware({ serializableCheck: false, thunk: { extraArgument: { api } as never } }),
    });
    store.dispatch(setCurrentMeeting({ meetingLinkName: MEETING_LINK_NAME }));
    store.dispatch(setLocalParticipantIdentity('host'));
    store.dispatch(
        mergeParticipantsMap({
            host: { ParticipantUUID: 'host', EncryptedDisplayName: '', IsHost: isHost ? 1 : 0 },
            alice: { ParticipantUUID: 'alice', EncryptedDisplayName: '' },
            bob: { ParticipantUUID: 'bob', EncryptedDisplayName: '' },
            carol: { ParticipantUUID: 'carol', EncryptedDisplayName: '' },
        })
    );
    store.dispatch(mergeParticipantDecryptedNameMap({ host: 'Hana', alice: 'Alice', bob: 'Bob', carol: 'Carol' }));
    store.dispatch(openSideBar(MeetingSideBars.BreakoutRooms));

    render(
        <Provider context={ProtonStoreContext} store={store}>
            <MeetContext.Provider value={{ getDecryptionKey: () => key } as unknown as MeetContextValues}>
                <BreakoutRoomsSidebar />
            </MeetContext.Provider>
        </Provider>
    );

    return { api, store };
};

const getRoomHeading = (element: HTMLElement) =>
    screen
        .getAllByRole('heading', { level: 3 })
        .filter((heading) => heading.compareDocumentPosition(element) & Node.DOCUMENT_POSITION_FOLLOWING)
        .at(-1)?.textContent;

// A room picker is named by its participant, then the room it shows
const getRoomPicker = (participantName: string) =>
    screen.getByRole('button', { name: new RegExp(`^${participantName} `) });

const pickRoom = async (participantName: string, roomLabel: string, user: Pick<UserEvent, 'click'> = userEvent) => {
    await user.click(getRoomPicker(participantName));
    const roomList = screen.getByRole('dialog');
    await user.click(within(roomList).getByRole('button', { name: roomLabel }));
    // jsdom runs no animation, so the list would never leave
    fireEvent.animationEnd(roomList, { animationName: 'anime-dropdown-out' });
};

const findRequest = (api: Mock, method: string, path: string) =>
    api.mock.calls
        .map(([request]) => request)
        .find((request) => request.method === method && request.url.endsWith(path));

describe('BreakoutRoomsSidebar', () => {
    beforeAll(async () => {
        key = await deriveEncryptionKeyFromSessionKey({
            data: crypto.getRandomValues(new Uint8Array(32)),
            algorithm: 'aes256',
        });
    });

    beforeEach(() => {
        flags.enabled = true;
        announce.mockClear();
        reportMeetError.mockClear();
    });

    afterEach(() => {
        vi.useRealTimers();
    });

    it('renders nothing while the flag is off', () => {
        flags.enabled = false;
        renderPanel();

        expect(screen.queryByRole('complementary', { name: 'Breakout rooms' })).not.toBeInTheDocument();
    });

    it('renders nothing for a participant who is not a host or admin', () => {
        renderPanel({ isHost: false });

        expect(screen.queryByRole('complementary', { name: 'Breakout rooms' })).not.toBeInTheDocument();
    });

    describe('before a session', () => {
        it.each(['0', '21'])('refuses %s rooms', async (count) => {
            renderPanel();
            const roomCount = screen.getByRole('spinbutton', { name: 'Number of rooms' });

            await userEvent.clear(roomCount);
            await userEvent.type(roomCount, count);

            expect(roomCount).toBeInvalid();
            expect(roomCount).toHaveAccessibleDescription(expect.stringContaining('Enter a number from 1 to 20'));
            expect(screen.getByRole('button', { name: 'Open breakout rooms' })).toBeDisabled();
        });

        it('shows one name field per room, from 1 to 20 rooms', async () => {
            renderPanel();
            const roomCount = screen.getByRole('spinbutton', { name: 'Number of rooms' });

            await userEvent.clear(roomCount);
            await userEvent.type(roomCount, '20');
            expect(screen.getAllByRole('textbox', { name: /^Room \d+ name$/ })).toHaveLength(20);

            await userEvent.clear(roomCount);
            await userEvent.type(roomCount, '1');
            expect(screen.getAllByRole('textbox', { name: /^Room \d+ name$/ })).toHaveLength(1);
            expect(screen.getByRole('button', { name: 'Open breakout rooms' })).toBeEnabled();
        });

        it('spreads the participants who are not hosts over the rooms in turn, with the timer and return setting', async () => {
            const { api } = renderPanel();
            api.mockResolvedValue(await sessionResponse());

            await userEvent.type(screen.getByRole('spinbutton', { name: /Timer in minutes/ }), '15');
            await userEvent.click(
                screen.getByRole('checkbox', { name: 'Allow participants to return to the main room' })
            );
            await userEvent.click(screen.getByRole('button', { name: 'Open breakout rooms' }));

            await waitFor(() => expect(findRequest(api, 'post', '/breakouts')).toBeDefined());
            await waitFor(() =>
                expect(announce).toHaveBeenCalledWith('Breakout rooms opened', { politeness: 'polite' })
            );
            expect(findRequest(api, 'post', '/breakouts').data).toMatchObject({
                Assignments: [
                    { ParticipantUUID: 'alice', RoomIndex: 0 },
                    { ParticipantUUID: 'bob', RoomIndex: 1 },
                    { ParticipantUUID: 'carol', RoomIndex: 0 },
                ],
                DurationSeconds: 15 * 60,
                AllowReturnToMain: false,
            });
            expect(findRequest(api, 'post', '/breakouts').data.Rooms).toHaveLength(2);
        });

        it('sends only the rooms picked by hand in manual mode', async () => {
            const { api } = renderPanel();
            api.mockResolvedValue(await sessionResponse());

            await userEvent.click(screen.getByRole('radio', { name: 'Manual' }));
            await pickRoom('Bob', 'Room 2');
            await userEvent.click(screen.getByRole('button', { name: 'Open breakout rooms' }));

            await waitFor(() => expect(findRequest(api, 'post', '/breakouts')).toBeDefined());
            expect(findRequest(api, 'post', '/breakouts').data).toMatchObject({
                Assignments: [{ ParticipantUUID: 'bob', RoomIndex: 1 }],
                DurationSeconds: null,
            });
        });

        it('keeps Open breakout rooms busy until the request ends', async () => {
            const { api } = renderPanel();
            let failRequest!: (error: unknown) => void;
            api.mockReturnValue(
                new Promise((_, reject) => {
                    failRequest = reject;
                })
            );

            const button = screen.getByRole('button', { name: 'Open breakout rooms' });

            await userEvent.click(button);
            expect(button).toHaveAttribute('aria-busy', 'true');

            await act(async () => failRequest(apiError(500)));

            expect(await screen.findByRole('alert')).toHaveTextContent(
                'Breakout rooms could not be opened. Try again.'
            );
            expect(button).toHaveAttribute('aria-busy', 'false');
        });

        it('takes focus from the Open button it replaces to the main room heading', async () => {
            const { api } = renderPanel();
            api.mockResolvedValue(await sessionResponse());

            await userEvent.click(screen.getByRole('button', { name: 'Open breakout rooms' }));

            await waitFor(() => expect(screen.getByRole('heading', { name: 'Main room' })).toHaveFocus());
        });

        it('keeps what the host entered when the panel is closed and opened again', async () => {
            const { store } = renderPanel();
            const roomCount = screen.getByRole('spinbutton', { name: 'Number of rooms' });
            await userEvent.clear(roomCount);
            await userEvent.type(roomCount, '3');
            await userEvent.type(screen.getByRole('textbox', { name: 'Room 3 name' }), ' Sales');
            await userEvent.click(screen.getByRole('radio', { name: 'Manual' }));
            await pickRoom('Bob', 'Room 2');
            await userEvent.type(screen.getByRole('spinbutton', { name: /Timer in minutes/ }), '15');
            await userEvent.click(
                screen.getByRole('checkbox', { name: 'Allow participants to return to the main room' })
            );

            await userEvent.click(screen.getByRole('button', { name: 'Close' }));
            expect(screen.queryByRole('complementary', { name: 'Breakout rooms' })).not.toBeInTheDocument();
            act(() => {
                store.dispatch(openSideBar(MeetingSideBars.BreakoutRooms));
            });

            expect(screen.getByRole('spinbutton', { name: 'Number of rooms' })).toHaveValue(3);
            expect(screen.getByRole('textbox', { name: 'Room 3 name' })).toHaveValue('Room 3 Sales');
            expect(screen.getByRole('radio', { name: 'Manual' })).toBeChecked();
            expect(getRoomPicker('Bob')).toHaveAccessibleName('Bob Room 2');
            expect(screen.getByRole('spinbutton', { name: /Timer in minutes/ })).toHaveValue(15);
            expect(
                screen.getByRole('checkbox', { name: 'Allow participants to return to the main room' })
            ).not.toBeChecked();
        });

        it.each([
            [409, 'Breakout rooms are already open'],
            [429, 'Too many attempts. Wait a moment and try again.'],
            [500, 'Breakout rooms could not be opened. Try again.'],
        ])('explains an HTTP %s when opening', async (status, message) => {
            const { api } = renderPanel();
            api.mockImplementation(async (request) =>
                request.method === 'post' ? Promise.reject(apiError(status)) : { Code: 1000, Session: null }
            );

            await userEvent.click(screen.getByRole('button', { name: 'Open breakout rooms' }));

            expect(await screen.findByRole('alert')).toHaveTextContent(message);
            expect(reportMeetError).not.toHaveBeenCalled();
        });

        it('reports opened rooms whose session it cannot read', async () => {
            const { api } = renderPanel();
            api.mockResolvedValue({ Code: 1000, Session: { State: 'Open' } });

            await userEvent.click(screen.getByRole('button', { name: 'Open breakout rooms' }));

            expect(await screen.findByRole('alert')).toHaveTextContent(
                'Breakout rooms could not be opened. Try again.'
            );
            expect(reportMeetError).toHaveBeenCalledWith('Breakout rooms could not be opened', {
                context: { error: expect.any(Error) },
            });
        });

        it('reports a session it cannot read after the rooms turned out to be open already', async () => {
            const { api } = renderPanel();
            api.mockImplementation(async (request) =>
                request.method === 'post' ? Promise.reject(apiError(409)) : { Code: 1000, Session: { State: 'Open' } }
            );

            await userEvent.click(screen.getByRole('button', { name: 'Open breakout rooms' }));

            expect(await screen.findByRole('alert')).toHaveTextContent('Breakout rooms are already open');
            expect(reportMeetError).toHaveBeenCalledWith('Breakout session could not be fetched after opening', {
                context: { error: expect.any(Error) },
            });
        });
    });

    describe('during a session', () => {
        const renderSession = async () => {
            const rendered = renderPanel();
            rendered.store.dispatch(
                breakoutSessionFetched({
                    state: 'Open',
                    rooms: [
                        { roomName: ROOM_A, label: 'Design' },
                        { roomName: ROOM_B, label: 'Marketing' },
                    ],
                    allowReturnToMain: true,
                    returnBy: null,
                    myRoomName: null,
                    assignments: { alice: ROOM_A },
                })
            );
            await screen.findByRole('heading', { name: 'Design' });
            return rendered;
        };

        it('lists each room under its heading with the participants assigned to it, without a landmark per room', async () => {
            await renderSession();

            const alice = getRoomPicker('Alice');
            expect(getRoomHeading(alice)).toBe('Design');
            expect(alice).toHaveAccessibleName('Alice Design');
            const bob = getRoomPicker('Bob');
            expect(getRoomHeading(bob)).toBe('Main room');
            expect(bob).toHaveAccessibleName('Bob Main room');
            expect(screen.queryAllByRole('region')).toHaveLength(0);
        });

        it('moves nobody until the host presses Move', async () => {
            const { api } = await renderSession();

            await pickRoom('Alice', 'Marketing');
            await pickRoom('Alice', 'Main room');

            expect(findRequest(api, 'put', '/breakouts/assignments')).toBeUndefined();
        });

        it('moves a participant to the room picked, then focuses them in that room and says where they went', async () => {
            const { api } = await renderSession();
            const aliceRoomName = ROOM_B;
            api.mockImplementation(async (request) =>
                request.method === 'get' ? sessionResponse(aliceRoomName) : { Code: 1000 }
            );

            await pickRoom('Alice', 'Marketing');
            await userEvent.click(screen.getByRole('button', { name: 'Move Alice' }));

            await waitFor(() => expect(screen.getByText('Alice moved to Marketing')).toBeInTheDocument());
            expect(findRequest(api, 'put', '/breakouts/assignments').data).toEqual({
                Assignments: [{ ParticipantUUID: 'alice', RoomName: ROOM_B }],
            });
            const alice = getRoomPicker('Alice');
            expect(getRoomHeading(alice)).toBe('Marketing');
            expect(alice).toHaveFocus();
        });

        it('focuses the moved participant even when the panel took the focus while the move was slow', async () => {
            vi.useFakeTimers({ shouldAdvanceTime: true });
            const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
            const { api } = await renderSession();
            let saveAssignments!: (response: unknown) => void;
            api.mockImplementation(async (request) => {
                if (request.method === 'put') {
                    return new Promise((resolve) => {
                        saveAssignments = resolve;
                    });
                }
                return sessionResponse(ROOM_B);
            });

            await pickRoom('Alice', 'Marketing', user);
            await user.click(screen.getByRole('button', { name: 'Move Alice' }));
            // Browsers drop the focus to the body once the focused button is disabled, which jsdom does not do
            act(() => {
                const focusHolder = document.body.appendChild(document.createElement('input'));
                focusHolder.focus();
                focusHolder.remove();
            });
            await act(() => vi.advanceTimersByTimeAsync(150));
            expect(screen.getByRole('heading', { name: 'Breakout rooms' })).toHaveFocus();

            await act(async () => saveAssignments({ Code: 1000 }));

            await waitFor(() => expect(screen.getByText('Alice moved to Marketing')).toBeInTheDocument());
            expect(getRoomPicker('Alice')).toHaveFocus();
        });

        it('locks only the row of the participant being moved until the move is over', async () => {
            const { api } = await renderSession();
            api.mockReturnValue(new Promise(() => {}));

            await pickRoom('Alice', 'Marketing');
            await userEvent.click(screen.getByRole('button', { name: 'Move Alice' }));

            expect(getRoomPicker('Alice')).toBeDisabled();
            expect(screen.getByRole('button', { name: 'Move Alice' })).toBeDisabled();
            expect(getRoomPicker('Bob')).toBeEnabled();
        });

        it('lets the host join a room', async () => {
            const { store } = await renderSession();

            await userEvent.click(screen.getByRole('button', { name: 'Join Marketing' }));

            expect(store.getState().breakoutRooms.hostVisit).toEqual({ roomName: ROOM_B });
        });

        it('explains a message to all rooms that is too long without sending it', async () => {
            const { api } = await renderSession();

            await userEvent.click(screen.getByRole('textbox', { name: 'Message to all rooms' }));
            await userEvent.paste('a'.repeat(2021));
            await userEvent.click(screen.getByRole('button', { name: 'Send to all rooms' }));

            expect(await screen.findByRole('alert')).toHaveTextContent(
                'This message is too long. Shorten it and try again.'
            );
            expect(findRequest(api, 'post', '/breakouts/announcements')).toBeUndefined();
        });

        it.each([
            [422, 'The message could not be sent. Try again.'],
            [429, 'Too many messages. Wait a moment and try again.'],
            [500, 'The message could not be sent. Try again.'],
        ])('explains an HTTP %s when sending a message to all rooms', async (status, message) => {
            const { api } = await renderSession();
            api.mockRejectedValue(apiError(status));

            await userEvent.type(screen.getByRole('textbox', { name: 'Message to all rooms' }), 'Five minutes left');
            await userEvent.click(screen.getByRole('button', { name: 'Send to all rooms' }));

            expect(await screen.findByRole('alert')).toHaveTextContent(message);
        });

        it.each([
            ['Send to all rooms', 'The message could not be sent. Try again.'],
            ['Close breakout rooms', 'Breakout rooms could not be closed. Try again.'],
        ])('keeps %s busy until the request ends', async (name, message) => {
            const { api } = await renderSession();
            let failRequest!: (error: unknown) => void;
            api.mockReturnValue(
                new Promise((_, reject) => {
                    failRequest = reject;
                })
            );

            await userEvent.type(screen.getByRole('textbox', { name: 'Message to all rooms' }), 'Five minutes left');
            const button = screen.getByRole('button', { name });

            await userEvent.click(button);
            expect(button).toHaveAttribute('aria-busy', 'true');

            await act(async () => failRequest(apiError(500)));

            expect(await screen.findByRole('alert')).toHaveTextContent(message);
            expect(button).toHaveAttribute('aria-busy', 'false');
        });

        const sessionActions = {
            move: async () => {
                await pickRoom('Alice', 'Marketing');
                await userEvent.click(screen.getByRole('button', { name: 'Move Alice' }));
            },
            send: async () => {
                await userEvent.type(
                    screen.getByRole('textbox', { name: 'Message to all rooms' }),
                    'Five minutes left'
                );
                await userEvent.click(screen.getByRole('button', { name: 'Send to all rooms' }));
            },
            close: () => userEvent.click(screen.getByRole('button', { name: 'Close breakout rooms' })),
        };

        it.each([
            ['move', 'Breakout participant could not be moved'],
            ['send', 'Breakout announcement could not be sent'],
            ['close', 'Breakout rooms could not be closed'],
        ] as const)('reports a %s refused with HTTP 422', async (action, label) => {
            const { api } = await renderSession();
            api.mockRejectedValue(apiError(422));

            await sessionActions[action]();

            await screen.findByRole('alert');
            expect(reportMeetError).toHaveBeenCalledWith(label, { context: { error: expect.any(Error) } });
        });

        it.each([
            ['move', 500],
            ['send', 500],
            ['close', 429],
        ] as const)('leaves a %s failing with HTTP %s unreported', async (action, status) => {
            const { api } = await renderSession();
            api.mockRejectedValue(apiError(status));

            await sessionActions[action]();

            await screen.findByRole('alert');
            expect(reportMeetError).not.toHaveBeenCalled();
        });

        it('closes the breakout rooms', async () => {
            const { api } = await renderSession();
            api.mockResolvedValue({ Code: 1000 });

            await userEvent.click(screen.getByRole('button', { name: 'Close breakout rooms' }));

            await waitFor(() => expect(findRequest(api, 'post', '/breakouts/close')).toBeDefined());
        });
    });
});
