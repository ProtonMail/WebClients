import { createRef } from 'react';
import { Provider } from 'react-redux';

import { configureStore } from '@reduxjs/toolkit';
import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import NotificationsProvider from '@proton/components/containers/notifications/Provider';
import { breakoutRoomsReducer, currentBreakoutRoomChanged } from '@proton/meet/store/slices/breakoutRoomsSlice';
import { chatAndReactionsReducer, raiseHand } from '@proton/meet/store/slices/chatAndReactionsSlice';
import {
    deviceManagementReducer,
    setDeviceList,
    setPermissions,
} from '@proton/meet/store/slices/deviceManagementSlice';
import {
    mergeParticipantsMap,
    participantsReducer,
    setLocalParticipantIdentity,
} from '@proton/meet/store/slices/participants/participantsSlice';
import {
    setSortedParticipantIdentities,
    sortedParticipantsReducer,
} from '@proton/meet/store/slices/participants/sortedParticipantsSlice';
import { screenShareStatusReducer, setParticipantScreenShare } from '@proton/meet/store/slices/screenShareStatusSlice';
import { TelemetryMeetActionsEvents, sendMeetActionsEvent } from '@proton/meet/telemetry/meetTelemetry';
import { ParticipantCapabilityPermission } from '@proton/meet/types/types';
import { ProtonStoreContext } from '@proton/react-redux-store/ProtonStoreContext';

import type { MeetContextValues } from '../../contexts/MeetContext';
import { MeetContext } from '../../contexts/MeetContext';
import { WHITEBOARD_ATTRIBUTE, WHITEBOARD_HOLDER_VALUE } from '../../hooks/whiteboard/whiteboardHolders';
import type { WhiteboardSession } from '../../hooks/whiteboard/whiteboardSession';
import { endWhiteboardSession, setWhiteboardSession } from '../../hooks/whiteboard/whiteboardSession';
import { PictureInPictureControls } from './PictureInPictureControls';

const LOCAL_IDENTITY = 'local';

const handleMicrophoneToggle = vi.fn();

let remoteParticipants = new Map<string, { identity: string; attributes: Record<string, string> }>();

vi.mock('@livekit/components-react', () => ({
    useLocalParticipant: () => ({ isMicrophoneEnabled: true, isCameraEnabled: false }),
    useRoomContext: () => ({ localParticipant: { identity: LOCAL_IDENTITY }, remoteParticipants }),
}));

const drawOnWhiteboard = () =>
    setWhiteboardSession({
        sync: { getElements: () => [{ id: 'shape', isDeleted: false }] },
        dispose: () => {},
    } as unknown as WhiteboardSession);

const remoteHoldsWhiteboard = () => {
    remoteParticipants.set('remote', {
        identity: 'remote',
        attributes: { [WHITEBOARD_ATTRIBUTE]: WHITEBOARD_HOLDER_VALUE },
    });
};

vi.mock('../../contexts/MediaManagementProvider/MediaManagementContext', () => ({
    useMediaManagementContext: () => ({ handleMicrophoneToggle, handleCameraToggle: vi.fn() }),
}));

vi.mock('../../contexts/MeetCoreClientContext', () => ({
    useMeetCoreClient: () => ({}),
}));

vi.mock('@proton/unleash/useFlag', () => ({
    useFlag: () => false,
}));

vi.mock('@proton/meet/telemetry/meetTelemetry', async (importOriginal) => ({
    ...(await importOriginal<object>()),
    sendMeetActionsEvent: vi.fn(),
}));

// ModalTwo renders <dialog> without `open` and shows it through the app's CSS, which happy-dom does not load,
// so happy-dom's default `display: none` for a <dialog> without `open` would hide it from role queries.
beforeAll(() => {
    const style = document.createElement('style');
    style.textContent = 'dialog { display: block; }';
    document.head.appendChild(style);
});

const renderControls = ({
    isHost = false,
    isHandRaised = false,
    isSharing = false,
    isAlone = false,
    breakoutRoomName = null as string | null,
    handleEndMeeting = vi.fn().mockResolvedValue(undefined),
} = {}) => {
    const store = configureStore({
        reducer: {
            ...breakoutRoomsReducer,
            ...participantsReducer,
            ...sortedParticipantsReducer,
            ...screenShareStatusReducer,
            ...deviceManagementReducer,
            ...chatAndReactionsReducer,
        },
    });

    store.dispatch(setPermissions({ microphone: 'granted' }));
    store.dispatch(
        setDeviceList({
            kind: 'audioinput',
            devices: [{ deviceId: 'microphone', groupId: 'group', kind: 'audioinput', label: 'Microphone' }],
        })
    );
    store.dispatch(setLocalParticipantIdentity(LOCAL_IDENTITY));
    store.dispatch(setSortedParticipantIdentities(isAlone ? [LOCAL_IDENTITY] : [LOCAL_IDENTITY, 'remote']));
    store.dispatch(
        mergeParticipantsMap({
            [LOCAL_IDENTITY]: {
                ParticipantUUID: 'local-uuid',
                EncryptedDisplayName: '',
                IsHost: isHost ? ParticipantCapabilityPermission.Allowed : ParticipantCapabilityPermission.NotAllowed,
            },
        })
    );
    if (isHandRaised) {
        store.dispatch(raiseHand(LOCAL_IDENTITY));
    }
    if (isSharing) {
        store.dispatch(setParticipantScreenShare(LOCAL_IDENTITY));
    }
    store.dispatch(currentBreakoutRoomChanged(breakoutRoomName));

    const handleLeave = vi.fn();
    const onOpenChat = vi.fn();

    const meetContextValue: MeetContextValues = {
        handleLeave,
        handleEndMeeting,
        handleMeetingExpired: vi.fn(),
        startScreenShare: vi.fn(),
        stopScreenShare: vi.fn(),
        handleMeetingLockToggle: vi.fn(),
        assignHost: vi.fn(),
        getKeychainIndexInformation: vi.fn(),
        getDecryptionKey: vi.fn(),
        isConnectionLost: false,
        openPictureInPicture: vi.fn(),
    };

    const moreButtonRef = createRef<HTMLButtonElement>();
    const renderTree = (isConnectionLost: boolean) => (
        <Provider context={ProtonStoreContext} store={store}>
            <NotificationsProvider>
                <MeetContext.Provider value={{ ...meetContextValue, isConnectionLost }}>
                    <PictureInPictureControls moreButtonRef={moreButtonRef} onOpenChat={onOpenChat} />
                    <textarea aria-label="Message" />
                </MeetContext.Provider>
            </NotificationsProvider>
        </Provider>
    );

    const { rerender } = render(renderTree(false));

    return {
        store,
        handleLeave,
        handleEndMeeting,
        onOpenChat,
        setConnectionLost: (isConnectionLost: boolean) => rerender(renderTree(isConnectionLost)),
    };
};

describe('PictureInPictureControls', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    afterEach(() => {
        endWhiteboardSession();
        remoteParticipants = new Map();
    });

    it('toggles the microphone', async () => {
        renderControls();

        await userEvent.click(screen.getByRole('button', { name: 'Mute microphone' }));

        expect(handleMicrophoneToggle).toHaveBeenCalledTimes(1);
    });

    it('shows no warning badge on the microphone and camera buttons when their permissions are blocked', () => {
        const { store } = renderControls();

        act(() => {
            store.dispatch(setPermissions({ microphone: 'denied', camera: 'denied' }));
        });

        expect(screen.getByRole('button', { name: 'Microphone blocked' })).not.toHaveTextContent('!');
        expect(screen.getByRole('button', { name: 'Camera blocked' })).not.toHaveTextContent('!');
    });

    it('offers to raise the hand in More options, and moves focus into the menu', async () => {
        renderControls();

        const moreButton = screen.getByRole('button', { name: 'More options' });
        await userEvent.click(moreButton);

        const menu = screen.getByRole('dialog', { name: 'More options' });
        expect(moreButton).toHaveAttribute('aria-expanded', 'true');
        expect(menu).toHaveFocus();
        expect(screen.getByRole('button', { name: 'Raise hand' })).toBeInTheDocument();
    });

    it('offers to lower the hand in More options while it is raised', async () => {
        renderControls({ isHandRaised: true });

        await userEvent.click(screen.getByRole('button', { name: 'More options' }));

        expect(screen.getByRole('button', { name: 'Lower hand' })).toBeInTheDocument();
        expect(screen.queryByRole('button', { name: 'Raise hand' })).not.toBeInTheDocument();
    });

    it('opens the chat from More options', async () => {
        const { onOpenChat } = renderControls();

        await userEvent.click(screen.getByRole('button', { name: 'More options' }));
        await userEvent.click(screen.getByRole('button', { name: 'Chat' }));

        expect(onOpenChat).toHaveBeenCalledTimes(1);
        expect(screen.queryByRole('dialog', { name: 'More options' })).not.toBeInTheDocument();
    });

    it('closes More options with Escape and returns focus to its button', async () => {
        renderControls();

        const moreButton = screen.getByRole('button', { name: 'More options' });
        await userEvent.click(moreButton);
        await userEvent.keyboard('{Escape}');

        expect(screen.queryByRole('dialog', { name: 'More options' })).not.toBeInTheDocument();
        expect(moreButton).toHaveAttribute('aria-expanded', 'false');
        expect(moreButton).toHaveFocus();
    });

    it('offers the host no way to end the meeting for all in a breakout room', async () => {
        renderControls({ isHost: true, breakoutRoomName: 'meeting-link-0A1B2C' });

        await userEvent.click(screen.getByRole('button', { name: 'Leave Meeting' }));

        expect(screen.getByRole('dialog', { name: 'Leave meeting options' })).toBeInTheDocument();
        expect(screen.queryByRole('button', { name: 'End meeting for all' })).not.toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Leave meeting' })).toBeEnabled();
    });

    it('closes the end meeting confirmation when the host is moved to a breakout room', async () => {
        const { store, handleEndMeeting } = renderControls({ isHost: true });

        await userEvent.click(screen.getByRole('button', { name: 'Leave Meeting' }));
        await userEvent.click(screen.getByRole('button', { name: 'End meeting for all' }));
        expect(screen.getByRole('dialog', { name: 'End the meeting for everyone?' })).toBeInTheDocument();
        act(() => {
            store.dispatch(currentBreakoutRoomChanged('meeting-link-0A1B2C'));
        });

        expect(screen.queryByRole('dialog', { name: 'End the meeting for everyone?' })).not.toBeInTheDocument();
        expect(handleEndMeeting).not.toHaveBeenCalled();
    });

    it('turns the end meeting warning of a sharing host into a leave one when moved to a breakout room', async () => {
        const { store, handleLeave, handleEndMeeting } = renderControls({ isHost: true, isSharing: true });

        await userEvent.click(screen.getByRole('button', { name: 'Leave Meeting' }));
        await userEvent.click(screen.getByRole('button', { name: 'End meeting for all' }));
        expect(screen.getByRole('dialog', { name: 'End Meeting for everyone?' })).toBeInTheDocument();
        act(() => {
            store.dispatch(currentBreakoutRoomChanged('meeting-link-0A1B2C'));
        });
        const confirmation = screen.getByRole('dialog', { name: 'Leave meeting and stop sharing?' });
        await userEvent.click(within(confirmation).getByRole('button', { name: 'Leave meeting' }));

        expect(handleEndMeeting).not.toHaveBeenCalled();
        expect(handleLeave).toHaveBeenCalled();
    });

    it('lets the host end the meeting for all from the Leave menu once confirmed', async () => {
        const { handleLeave, handleEndMeeting } = renderControls({ isHost: true });

        await userEvent.click(screen.getByRole('button', { name: 'Leave Meeting' }));

        const menu = screen.getByRole('dialog', { name: 'Leave meeting options' });
        expect(menu).toHaveFocus();
        expect(screen.getByRole('button', { name: 'Leave meeting' })).toBeInTheDocument();

        await userEvent.click(screen.getByRole('button', { name: 'End meeting for all' }));

        const confirmation = screen.getByRole('dialog', { name: 'End the meeting for everyone?' });
        expect(confirmation).toHaveFocus();
        expect(confirmation).toHaveAccessibleDescription('This will end the meeting for all participants.');
        expect(handleEndMeeting).not.toHaveBeenCalled();

        await userEvent.click(within(confirmation).getByRole('button', { name: 'End meeting' }));

        expect(handleEndMeeting).toHaveBeenCalledTimes(1);
        expect(handleLeave).not.toHaveBeenCalled();
    });

    it('keeps the meeting going when the host cancels the end, and returns focus to Leave', async () => {
        const { handleEndMeeting } = renderControls({ isHost: true });

        const leaveButton = screen.getByRole('button', { name: 'Leave Meeting' });
        await userEvent.click(leaveButton);
        await userEvent.click(screen.getByRole('button', { name: 'End meeting for all' }));
        await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));

        expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
        expect(leaveButton).toHaveFocus();
        expect(handleEndMeeting).not.toHaveBeenCalled();
    });

    it('lets the host leave the meeting from the Leave menu once confirmed', async () => {
        const { handleLeave, handleEndMeeting } = renderControls({ isHost: true });

        await userEvent.click(screen.getByRole('button', { name: 'Leave Meeting' }));
        await userEvent.click(screen.getByRole('button', { name: 'Leave meeting' }));

        const confirmation = screen.getByRole('dialog', { name: 'Are you sure you want to leave?' });
        expect(confirmation).toHaveFocus();
        expect(confirmation).toHaveAccessibleDescription('You will leave the meeting. Others will continue.');
        expect(handleLeave).not.toHaveBeenCalled();

        await userEvent.click(within(confirmation).getByRole('button', { name: 'Leave meeting' }));

        expect(handleLeave).toHaveBeenCalledTimes(1);
        expect(handleEndMeeting).not.toHaveBeenCalled();
    });

    it('warns the host who leaves from the Leave menu while sharing that the share stops', async () => {
        const { handleLeave } = renderControls({ isHost: true, isSharing: true });

        await userEvent.click(screen.getByRole('button', { name: 'Leave Meeting' }));
        await userEvent.click(screen.getByRole('button', { name: 'Leave meeting' }));

        const confirmation = screen.getByRole('dialog', { name: 'Leave meeting and stop sharing?' });
        expect(confirmation).toHaveFocus();
        expect(confirmation).toHaveAccessibleDescription('Leaving the meeting will stop your screen sharing.');

        await userEvent.click(within(confirmation).getByRole('button', { name: 'Leave meeting' }));

        expect(handleLeave).toHaveBeenCalledTimes(1);
    });

    it('warns the host who ends the meeting for all while sharing that the share stops', async () => {
        const { handleEndMeeting } = renderControls({ isHost: true, isSharing: true });

        await userEvent.click(screen.getByRole('button', { name: 'Leave Meeting' }));
        await userEvent.click(screen.getByRole('button', { name: 'End meeting for all' }));

        const confirmation = screen.getByRole('dialog', { name: 'End Meeting for everyone?' });
        expect(confirmation).toHaveFocus();
        expect(confirmation).toHaveAccessibleDescription(
            'This will end the meeting for all participants and stop your screen sharing.'
        );

        await userEvent.click(within(confirmation).getByRole('button', { name: 'End meeting' }));

        expect(handleEndMeeting).toHaveBeenCalledTimes(1);
    });

    it('closes the Leave menu with Close and returns focus to the Leave button', async () => {
        renderControls({ isHost: true });

        const leaveButton = screen.getByRole('button', { name: 'Leave Meeting' });
        await userEvent.click(leaveButton);
        await userEvent.click(screen.getByRole('button', { name: 'Close' }));

        expect(screen.queryByRole('dialog', { name: 'Leave meeting options' })).not.toBeInTheDocument();
        expect(leaveButton).toHaveFocus();
    });

    it('asks a participant who is not the host to confirm leaving', async () => {
        const { handleLeave } = renderControls();

        const leaveButton = screen.getByRole('button', { name: 'Leave Meeting' });
        await userEvent.click(leaveButton);

        const confirmation = screen.getByRole('dialog', { name: 'Are you sure you want to leave?' });
        expect(confirmation).toHaveFocus();
        expect(leaveButton).toHaveAttribute('aria-expanded', 'true');
        expect(handleLeave).not.toHaveBeenCalled();

        await userEvent.click(within(confirmation).getByRole('button', { name: 'Leave meeting' }));

        expect(handleLeave).toHaveBeenCalledTimes(1);
    });

    it('keeps a participant in the meeting who cancels leaving, and returns focus to Leave', async () => {
        const { handleLeave } = renderControls();

        const leaveButton = screen.getByRole('button', { name: 'Leave Meeting' });
        await userEvent.click(leaveButton);
        await userEvent.click(screen.getByRole('button', { name: 'Stay in meeting' }));

        expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
        expect(leaveButton).toHaveAttribute('aria-expanded', 'false');
        expect(leaveButton).toHaveFocus();
        expect(handleLeave).not.toHaveBeenCalled();
    });

    it.each([
        { who: 'a participant', isHost: false, open: [] as string[] },
        { who: 'the host ending the meeting', isHost: true, open: ['End meeting for all'] },
    ])('closes the confirmation of $who with Escape and returns focus to Leave', async ({ isHost, open }) => {
        const { handleLeave, handleEndMeeting } = renderControls({ isHost });

        const leaveButton = screen.getByRole('button', { name: 'Leave Meeting' });
        await userEvent.click(leaveButton);
        for (const name of open) {
            await userEvent.click(screen.getByRole('button', { name }));
        }
        expect(screen.getByRole('dialog')).toBeInTheDocument();
        await userEvent.keyboard('{Escape}');

        expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
        expect(leaveButton).toHaveFocus();
        expect(handleLeave).not.toHaveBeenCalled();
        expect(handleEndMeeting).not.toHaveBeenCalled();
    });

    it('warns a participant who leaves while sharing that the share stops', async () => {
        const { handleLeave } = renderControls({ isSharing: true });

        await userEvent.click(screen.getByRole('button', { name: 'Leave Meeting' }));

        const confirmation = screen.getByRole('dialog', { name: 'Leave meeting and stop sharing?' });
        expect(confirmation).toHaveFocus();
        expect(confirmation).toHaveAccessibleDescription('Leaving the meeting will stop your screen sharing.');

        await userEvent.click(within(confirmation).getByRole('button', { name: 'Leave meeting' }));

        expect(handleLeave).toHaveBeenCalledTimes(1);
    });

    it('asks a participant alone in the meeting to confirm leaving without the screen share warning, as the call does', async () => {
        renderControls({ isSharing: true, isAlone: true });

        await userEvent.click(screen.getByRole('button', { name: 'Leave Meeting' }));

        expect(screen.getByRole('dialog', { name: 'Are you sure you want to leave?' })).toHaveFocus();
    });

    it('shows in the window that the meeting could not be ended, and returns focus to Leave', async () => {
        const { handleLeave } = renderControls({
            isHost: true,
            handleEndMeeting: vi.fn().mockRejectedValue(new Error('offline')),
        });

        const leaveButton = screen.getByRole('button', { name: 'Leave Meeting' });
        await userEvent.click(leaveButton);
        await userEvent.click(screen.getByRole('button', { name: 'End meeting for all' }));
        const confirmation = screen.getByRole('dialog', { name: 'End the meeting for everyone?' });
        await userEvent.click(within(confirmation).getByRole('button', { name: 'End meeting' }));

        expect(screen.getByRole('alert')).toHaveTextContent(
            'The meeting could not be ended. Check your connection and try again.'
        );
        expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
        expect(leaveButton).toHaveFocus();
        expect(handleLeave).not.toHaveBeenCalled();
    });

    describe('the end meeting error', () => {
        type Controls = ReturnType<typeof renderControls>;

        const alertTexts = {
            blocked: 'You can end the meeting for everyone once you’re reconnected.',
            failed: 'The meeting could not be ended. Check your connection and try again.',
            no: null,
        };

        const focusTargets = {
            body: () => document.body,
            leave: () => screen.getByRole('button', { name: 'Leave Meeting' }),
            close: () => screen.getByRole('button', { name: 'Close' }),
            more: () => screen.getByRole('button', { name: 'More options' }),
            composer: () => screen.getByRole('textbox', { name: 'Message' }),
            'More menu': () => screen.getByRole('dialog', { name: 'More options' }),
            'Leave menu': () => screen.getByRole('dialog', { name: 'Leave meeting options' }),
        };

        const focus = (target: keyof typeof focusTargets) => act(() => focusTargets[target]().focus());

        const openEndConfirmation = async () => {
            await userEvent.click(screen.getByRole('button', { name: 'Leave Meeting' }));
            await userEvent.click(screen.getByRole('button', { name: 'End meeting for all' }));
        };

        const endMeeting = async () => {
            await openEndConfirmation();
            await userEvent.click(screen.getByRole('button', { name: 'End meeting' }));
        };

        const endMeetingAfterConnectionLost = async ({ setConnectionLost }: Controls) => {
            await openEndConfirmation();
            setConnectionLost(true);
            await userEvent.click(screen.getByRole('button', { name: 'End meeting' }));
        };

        let failPendingEnd = () => {};

        const endMeetingThenCancel = async ({ handleEndMeeting }: Controls) => {
            handleEndMeeting.mockImplementationOnce(
                () =>
                    new Promise<void>((_, reject) => {
                        failPendingEnd = () => reject(new Error('offline'));
                    })
            );
            await endMeeting();
            await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));
        };

        const states = {
            'no error': async () => {},
            'blocked shown': endMeetingAfterConnectionLost,
            'failed shown': async ({ handleEndMeeting }: Controls) => {
                handleEndMeeting.mockRejectedValueOnce(new Error('offline'));
                await endMeeting();
            },
            'More open with a failed end pending': async (controls: Controls) => {
                await endMeetingThenCancel(controls);
                await userEvent.click(screen.getByRole('button', { name: 'More options' }));
                await act(async () => failPendingEnd());
            },
        };

        const events = {
            'end blocked by lost connection': endMeetingAfterConnectionLost,
            'end request fails': async ({ handleEndMeeting }: Controls) => {
                handleEndMeeting.mockRejectedValueOnce(new Error('offline'));
                await endMeeting();
            },
            'end fails after the host cancelled': async (controls: Controls) => {
                await endMeetingThenCancel(controls);
                await act(async () => failPendingEnd());
            },
            Close: () => userEvent.click(screen.getByRole('button', { name: 'Close' })),
            'Escape with focus in the panel': async () => {
                focus('close');
                await userEvent.keyboard('{Escape}');
            },
            'Escape with focus on Leave': async () => {
                focus('leave');
                await userEvent.keyboard('{Escape}');
            },
            'Escape with focus in the chat composer': async () => {
                focus('composer');
                await userEvent.keyboard('{Escape}');
            },
            'click More': () => userEvent.click(screen.getByRole('button', { name: 'More options' })),
            'click Leave': () => userEvent.click(screen.getByRole('button', { name: 'Leave Meeting' })),
            'connection back': async ({ setConnectionLost }: Controls) => setConnectionLost(false),
            'connection lost again': async ({ setConnectionLost }: Controls) => {
                setConnectionLost(false);
                setConnectionLost(true);
            },
            'reconnect while Close is focused': async ({ setConnectionLost }: Controls) => {
                focus('close');
                setConnectionLost(true);
                setConnectionLost(false);
            },
        };

        const transitions: [
            keyof typeof states,
            keyof typeof events,
            keyof typeof alertTexts,
            keyof typeof focusTargets,
        ][] = [
            ['no error', 'end blocked by lost connection', 'blocked', 'leave'],
            ['no error', 'end request fails', 'failed', 'leave'],
            ['no error', 'end fails after the host cancelled', 'failed', 'leave'],
            ['no error', 'Escape with focus on Leave', 'no', 'leave'],
            ['no error', 'Escape with focus in the chat composer', 'no', 'composer'],
            ['no error', 'click More', 'no', 'More menu'],
            ['no error', 'click Leave', 'no', 'Leave menu'],
            ['no error', 'connection lost again', 'no', 'body'],

            ['blocked shown', 'Close', 'no', 'leave'],
            ['blocked shown', 'Escape with focus in the panel', 'no', 'leave'],
            ['blocked shown', 'Escape with focus on Leave', 'no', 'leave'],
            ['blocked shown', 'Escape with focus in the chat composer', 'blocked', 'composer'],
            ['blocked shown', 'click More', 'no', 'More menu'],
            ['blocked shown', 'click Leave', 'no', 'Leave menu'],
            ['blocked shown', 'connection back', 'no', 'leave'],
            ['blocked shown', 'connection lost again', 'no', 'leave'],
            ['blocked shown', 'reconnect while Close is focused', 'no', 'leave'],

            ['failed shown', 'end blocked by lost connection', 'blocked', 'leave'],
            ['failed shown', 'end request fails', 'failed', 'leave'],
            ['failed shown', 'end fails after the host cancelled', 'failed', 'leave'],
            ['failed shown', 'Close', 'no', 'leave'],
            ['failed shown', 'Escape with focus in the panel', 'no', 'leave'],
            ['failed shown', 'Escape with focus on Leave', 'no', 'leave'],
            ['failed shown', 'Escape with focus in the chat composer', 'failed', 'composer'],
            ['failed shown', 'click More', 'no', 'More menu'],
            ['failed shown', 'click Leave', 'no', 'Leave menu'],
            ['failed shown', 'connection lost again', 'failed', 'leave'],
            ['failed shown', 'reconnect while Close is focused', 'failed', 'close'],

            ['More open with a failed end pending', 'end blocked by lost connection', 'blocked', 'leave'],
            ['More open with a failed end pending', 'end request fails', 'failed', 'leave'],
            ['More open with a failed end pending', 'end fails after the host cancelled', 'failed', 'leave'],
            ['More open with a failed end pending', 'Escape with focus on Leave', 'failed', 'more'],
            ['More open with a failed end pending', 'Escape with focus in the chat composer', 'failed', 'more'],
            ['More open with a failed end pending', 'click More', 'failed', 'more'],
            ['More open with a failed end pending', 'click Leave', 'no', 'Leave menu'],
            ['More open with a failed end pending', 'connection lost again', 'no', 'More menu'],
        ];

        it.each(transitions)('%s, then %s: %s alert, focus on %s', async (state, event, alert, focused) => {
            const controls = renderControls({ isHost: true });
            await states[state](controls);

            await events[event](controls);

            expect(screen.queryByRole('alert')?.textContent ?? null).toBe(alertTexts[alert]);
            expect(focusTargets[focused]()).toHaveFocus();
        });
    });

    it('stops saying the meeting can be ended once reconnected when the connection is back', async () => {
        const { handleEndMeeting, setConnectionLost } = renderControls({ isHost: true });

        await userEvent.click(screen.getByRole('button', { name: 'Leave Meeting' }));
        await userEvent.click(screen.getByRole('button', { name: 'End meeting for all' }));
        setConnectionLost(true);
        await userEvent.click(screen.getByRole('button', { name: 'End meeting' }));
        expect(screen.getByRole('alert')).toHaveTextContent(
            'You can end the meeting for everyone once you’re reconnected.'
        );

        setConnectionLost(false);

        expect(screen.queryByRole('alert')).not.toBeInTheDocument();
        expect(handleEndMeeting).not.toHaveBeenCalled();
    });

    it('ends the meeting once when the sharing host clicks End meeting again while it is ending', async () => {
        const handleEndMeeting = vi.fn(() => new Promise<void>(() => {}));
        renderControls({ isHost: true, isSharing: true, handleEndMeeting });

        await userEvent.click(screen.getByRole('button', { name: 'Leave Meeting' }));
        await userEvent.click(screen.getByRole('button', { name: 'End meeting for all' }));
        const confirmation = screen.getByRole('dialog', { name: 'End Meeting for everyone?' });
        const endMeetingButton = within(confirmation).getByRole('button', { name: 'End meeting' });
        await userEvent.click(endMeetingButton);
        await userEvent.click(endMeetingButton);

        expect(handleEndMeeting).toHaveBeenCalledTimes(1);
    });

    it('lets the sharing host leave from the share warning while a cancelled end is still pending', async () => {
        const { handleLeave } = renderControls({
            isHost: true,
            isSharing: true,
            handleEndMeeting: vi.fn(() => new Promise<void>(() => {})),
        });

        const leaveButton = screen.getByRole('button', { name: 'Leave Meeting' });
        await userEvent.click(leaveButton);
        await userEvent.click(screen.getByRole('button', { name: 'End meeting for all' }));
        await userEvent.click(screen.getByRole('button', { name: 'End meeting' }));
        await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));
        await userEvent.click(leaveButton);
        await userEvent.click(screen.getByRole('button', { name: 'Leave meeting' }));
        const confirmation = screen.getByRole('dialog', { name: 'Leave meeting and stop sharing?' });
        await userEvent.click(within(confirmation).getByRole('button', { name: 'Leave meeting' }));

        expect(handleLeave).toHaveBeenCalledTimes(1);
    });

    it('records the cancel answer when the share warning is closed with Escape', async () => {
        const { handleLeave } = renderControls({ isSharing: true });

        await userEvent.click(screen.getByRole('button', { name: 'Leave Meeting' }));
        expect(screen.getByRole('dialog', { name: 'Leave meeting and stop sharing?' })).toHaveFocus();
        await userEvent.keyboard('{Escape}');

        expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
        expect(sendMeetActionsEvent).toHaveBeenCalledTimes(1);
        expect(sendMeetActionsEvent).toHaveBeenCalledWith(
            TelemetryMeetActionsEvents.screen_share_leave_warning_answered,
            {
                action: 'cancel',
            }
        );
        expect(handleLeave).not.toHaveBeenCalled();
    });

    describe('with content on the whiteboard', () => {
        beforeEach(() => {
            drawOnWhiteboard();
        });

        it('asks the host to confirm that ending the meeting deletes the whiteboard', async () => {
            const { handleEndMeeting } = renderControls({ isHost: true });
            remoteHoldsWhiteboard();

            await userEvent.click(screen.getByRole('button', { name: 'Leave Meeting' }));
            await userEvent.click(screen.getByRole('button', { name: 'End meeting for all' }));

            const confirmation = screen.getByRole('dialog', { name: 'End meeting for everyone?' });
            expect(confirmation).toHaveFocus();
            expect(confirmation).toHaveAccessibleDescription(
                'The meeting will end for all participants, and the whiteboard will be deleted.'
            );
            expect(handleEndMeeting).not.toHaveBeenCalled();

            await userEvent.click(within(confirmation).getByRole('button', { name: 'End meeting' }));

            expect(handleEndMeeting).toHaveBeenCalledTimes(1);
        });

        it('asks the host who leaves last with the whiteboard to confirm its deletion', async () => {
            const { handleLeave } = renderControls({ isHost: true });

            const leaveButton = screen.getByRole('button', { name: 'Leave Meeting' });
            await userEvent.click(leaveButton);
            await userEvent.click(screen.getByRole('button', { name: 'Leave meeting' }));

            const confirmation = screen.getByRole('dialog', { name: 'Leave and delete the whiteboard?' });
            expect(confirmation).toHaveFocus();
            expect(confirmation).toHaveAccessibleDescription(
                'You’re the last one with the whiteboard. When you leave, it will be deleted.'
            );

            await userEvent.click(within(confirmation).getByRole('button', { name: 'Stay in meeting' }));

            expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
            expect(leaveButton).toHaveFocus();
            expect(handleLeave).not.toHaveBeenCalled();
        });

        it('asks a participant who leaves last with the whiteboard to confirm its deletion', async () => {
            const { handleLeave } = renderControls();

            const leaveButton = screen.getByRole('button', { name: 'Leave Meeting' });
            await userEvent.click(leaveButton);

            const confirmation = screen.getByRole('dialog', { name: 'Leave and delete the whiteboard?' });
            expect(confirmation).toHaveFocus();
            expect(leaveButton).toHaveAttribute('aria-expanded', 'true');
            expect(handleLeave).not.toHaveBeenCalled();

            await userEvent.click(within(confirmation).getByRole('button', { name: 'Leave meeting' }));

            expect(handleLeave).toHaveBeenCalledTimes(1);
        });

        it('does not warn a participant about the whiteboard while someone else holds it', async () => {
            renderControls();
            remoteHoldsWhiteboard();

            await userEvent.click(screen.getByRole('button', { name: 'Leave Meeting' }));

            expect(screen.getByRole('dialog', { name: 'Are you sure you want to leave?' })).toHaveFocus();
        });

        it('warns a participant who leaves last with the whiteboard while sharing about the whiteboard instead of the share', async () => {
            renderControls({ isSharing: true });

            await userEvent.click(screen.getByRole('button', { name: 'Leave Meeting' }));

            expect(screen.getByRole('dialog', { name: 'Leave and delete the whiteboard?' })).toHaveFocus();
        });

        it('warns the host who ends the meeting while sharing about the whiteboard instead of the share', async () => {
            renderControls({ isHost: true, isSharing: true });

            await userEvent.click(screen.getByRole('button', { name: 'Leave Meeting' }));
            await userEvent.click(screen.getByRole('button', { name: 'End meeting for all' }));

            expect(screen.getByRole('dialog', { name: 'End meeting for everyone?' })).toHaveFocus();
        });

        it('warns the host who leaves from the Leave menu while sharing about the share when someone else holds the whiteboard', async () => {
            renderControls({ isHost: true, isSharing: true });
            remoteHoldsWhiteboard();

            await userEvent.click(screen.getByRole('button', { name: 'Leave Meeting' }));
            await userEvent.click(screen.getByRole('button', { name: 'Leave meeting' }));

            expect(screen.getByRole('dialog', { name: 'Leave meeting and stop sharing?' })).toHaveFocus();
        });
    });
});
