import { configureStore } from '@reduxjs/toolkit';
import { describe, expect, it } from 'vitest';

import { resetMeetingState } from '../resetMeetingState';
import type { MeetState } from '../rootReducer';
import { currentBreakoutRoomChanged } from './breakoutRoomsSlice';
import { roomJoined, selectJoinedRoom, selectJoiningInProgress, setJoiningInProgress } from './connectionSlice';
import { dismissPermissionsModal, showPermissionsModal } from './deviceManagementSlice';
import { PermissionsModalType } from './deviceManagementSlice/types';
import { meetReducers } from './index';
import {
    MeetingSideBars,
    PermissionPromptStatus,
    PopUpControls,
    clearChatFocusedMessage,
    openChatAtMessage,
    pictureInPictureWindowClosed,
    pictureInPictureWindowOpened,
    resetUiState,
    selectChatFocusedMessageId,
    selectJoinError,
    selectPopupState,
    selectShowsPromptInPictureInPictureWindow,
    selectSideBarState,
    setJoinError,
    setNoDeviceDetected,
    setPermissionPromptStatus,
    setPictureInPictureWindowInUse,
    togglePopupState,
    toggleSideBarState,
    uiStateReducer,
} from './uiStateSlice';
import { closeWhiteboard } from './whiteboardSlice';

const createStore = () => {
    const store = configureStore({
        reducer: {
            ...uiStateReducer,
        },
    });
    return store as unknown as Omit<typeof store, 'getState'> & { getState: () => MeetState };
};

type Store = ReturnType<typeof createStore>;

const getSideBarState = (store: Store) => selectSideBarState(store.getState());
const getChatFocusedMessageId = (store: Store) => selectChatFocusedMessageId(store.getState());

describe('uiStateSlice', () => {
    describe('closeWhiteboard', () => {
        it('should close the keyboard shortcuts side bar, which only applies to the whiteboard', () => {
            const store = createStore();

            store.dispatch(toggleSideBarState(MeetingSideBars.WhiteboardShortcuts));
            expect(getSideBarState(store)[MeetingSideBars.WhiteboardShortcuts]).toBe(true);

            store.dispatch(closeWhiteboard());

            expect(getSideBarState(store)[MeetingSideBars.WhiteboardShortcuts]).toBe(false);
        });

        it('should leave other side bars open', () => {
            const store = createStore();

            store.dispatch(toggleSideBarState(MeetingSideBars.Chat));
            store.dispatch(closeWhiteboard());

            expect(getSideBarState(store)[MeetingSideBars.Chat]).toBe(true);
        });
    });

    describe('openChatAtMessage', () => {
        it('should open the chat side bar and mark the message to land on', () => {
            const store = createStore();

            store.dispatch(openChatAtMessage('message-1'));

            expect(getSideBarState(store)[MeetingSideBars.Chat]).toBe(true);
            expect(getChatFocusedMessageId(store)).toBe('message-1');
        });

        it('should close any other open side bar', () => {
            const store = createStore();
            store.dispatch(toggleSideBarState(MeetingSideBars.Participants));

            store.dispatch(openChatAtMessage('message-1'));

            expect(getSideBarState(store)[MeetingSideBars.Participants]).toBe(false);
            expect(getSideBarState(store)[MeetingSideBars.Chat]).toBe(true);
        });

        it('should keep the chat open when it already was', () => {
            const store = createStore();
            store.dispatch(toggleSideBarState(MeetingSideBars.Chat));

            store.dispatch(openChatAtMessage('message-1'));

            expect(getSideBarState(store)[MeetingSideBars.Chat]).toBe(true);
            expect(getChatFocusedMessageId(store)).toBe('message-1');
        });

        it('should retarget an already open chat at another message', () => {
            const store = createStore();
            store.dispatch(openChatAtMessage('message-1'));

            store.dispatch(openChatAtMessage('message-2'));

            expect(getChatFocusedMessageId(store)).toBe('message-2');
        });
    });

    describe('clearChatFocusedMessage', () => {
        it('should drop the target without closing the chat', () => {
            const store = createStore();
            store.dispatch(openChatAtMessage('message-1'));

            store.dispatch(clearChatFocusedMessage());

            expect(getChatFocusedMessageId(store)).toBeNull();
            expect(getSideBarState(store)[MeetingSideBars.Chat]).toBe(true);
        });
    });

    describe('toggleSideBarState', () => {
        it('should drop the target when the chat is closed again', () => {
            const store = createStore();
            store.dispatch(openChatAtMessage('message-1'));

            store.dispatch(toggleSideBarState(MeetingSideBars.Chat));

            expect(getSideBarState(store)[MeetingSideBars.Chat]).toBe(false);
            expect(getChatFocusedMessageId(store)).toBeNull();
        });

        it('should drop the target when another side bar takes over', () => {
            const store = createStore();
            store.dispatch(openChatAtMessage('message-1'));

            store.dispatch(toggleSideBarState(MeetingSideBars.Settings));

            expect(getChatFocusedMessageId(store)).toBeNull();
        });
    });

    describe('joinError', () => {
        it('survives the ui reset that the failed join’s room disconnect dispatches', () => {
            const store = createStore();
            store.dispatch(setJoinError('connectionOffline'));

            store.dispatch(resetUiState());

            expect(selectJoinError(store.getState())).toBe('connectionOffline');
        });

        it('is cleared when the meeting state is torn down', () => {
            const store = configureStore({ reducer: meetReducers });
            store.dispatch(setJoinError('connectionOffline'));

            store.dispatch(resetMeetingState() as any);

            expect(selectJoinError(store.getState() as MeetState)).toBeNull();
        });

        it('is cleared when a join completes after it was shown', () => {
            const store = configureStore({ reducer: meetReducers });
            store.dispatch(setJoiningInProgress(true));
            store.dispatch(setJoinError('connectionServiceUnreachable'));

            store.dispatch(roomJoined());

            const state = store.getState() as MeetState;
            expect(selectJoinError(state)).toBeNull();
            expect(selectJoinedRoom(state)).toBe(true);
            expect(selectJoiningInProgress(state)).toBe(false);
        });
    });

    describe('popups on a breakout room change', () => {
        it('closes the end meeting confirmation when the participant enters a breakout room, and leaves it closed back in main', () => {
            const store = createStore();
            store.dispatch(togglePopupState(PopUpControls.EndMeeting));

            store.dispatch(currentBreakoutRoomChanged('room-a'));
            expect(selectPopupState(store.getState())[PopUpControls.EndMeeting]).toBe(false);

            store.dispatch(currentBreakoutRoomChanged(null));
            expect(selectPopupState(store.getState())[PopUpControls.EndMeeting]).toBe(false);
        });

        it('keeps the screen share warning open, which becomes a leave confirmation in a breakout room', () => {
            const store = createStore();
            store.dispatch(togglePopupState(PopUpControls.ScreenShareLeaveWarning));

            store.dispatch(currentBreakoutRoomChanged('room-a'));

            expect(selectPopupState(store.getState())[PopUpControls.ScreenShareLeaveWarning]).toBe(true);
        });
    });

    describe('prompts with the picture-in-picture window open', () => {
        const prompts = [
            {
                prompt: 'permissionRequest' as const,
                open: () => setPermissionPromptStatus(PermissionPromptStatus.CAMERA),
                close: () => setPermissionPromptStatus(PermissionPromptStatus.CLOSED),
            },
            {
                prompt: 'noDevice' as const,
                open: () => setNoDeviceDetected(PermissionPromptStatus.MICROPHONE),
                close: () => setNoDeviceDetected(PermissionPromptStatus.CLOSED),
            },
            {
                prompt: 'permissionsModal' as const,
                open: () => showPermissionsModal({ modal: PermissionsModalType.PERMISSIONS_BLOCKED_CAMERA_MODAL }),
                close: () => dismissPermissionsModal(),
            },
        ];
        const promptPairs = prompts.flatMap((first) =>
            prompts
                .filter((second) => second !== first)
                .map((second) => ({
                    first: first.prompt,
                    openFirst: first.open,
                    second: second.prompt,
                    openSecond: second.open,
                }))
        );

        const showsInWindow = (store: Store, prompt: (typeof prompts)[number]['prompt']) =>
            selectShowsPromptInPictureInPictureWindow(store.getState(), prompt);

        it.each(prompts)('should show $prompt in the window when the window is in use', ({ prompt, open }) => {
            const store = createStore();
            store.dispatch(pictureInPictureWindowOpened());
            store.dispatch(setPictureInPictureWindowInUse(true));

            store.dispatch(open());

            expect(showsInWindow(store, prompt)).toBe(true);
        });

        it.each(prompts)('should show $prompt in the call tab when the call tab is in use', ({ prompt, open }) => {
            const store = createStore();
            store.dispatch(pictureInPictureWindowOpened());
            store.dispatch(setPictureInPictureWindowInUse(true));
            store.dispatch(setPictureInPictureWindowInUse(false));

            store.dispatch(open());

            expect(showsInWindow(store, prompt)).toBe(false);
        });

        it.each(prompts)('should keep $prompt where it opened when the user switches windows', ({ prompt, open }) => {
            const store = createStore();
            store.dispatch(pictureInPictureWindowOpened());
            store.dispatch(setPictureInPictureWindowInUse(true));
            store.dispatch(open());

            store.dispatch(setPictureInPictureWindowInUse(false));

            expect(showsInWindow(store, prompt)).toBe(true);
        });

        it.each(promptPairs)(
            'should keep $first in the window when $second opens from the call tab',
            ({ first, openFirst, second, openSecond }) => {
                const store = createStore();
                store.dispatch(pictureInPictureWindowOpened());
                store.dispatch(setPictureInPictureWindowInUse(true));
                store.dispatch(openFirst());

                store.dispatch(setPictureInPictureWindowInUse(false));
                store.dispatch(openSecond());

                expect(showsInWindow(store, first)).toBe(true);
                expect(showsInWindow(store, second)).toBe(false);
            }
        );

        it.each(prompts)('should not move $prompt when it closes', ({ prompt, open, close }) => {
            const store = createStore();
            store.dispatch(pictureInPictureWindowOpened());
            store.dispatch(open());
            store.dispatch(setPictureInPictureWindowInUse(true));

            store.dispatch(close());

            expect(showsInWindow(store, prompt)).toBe(false);
        });

        it.each(prompts)('should show $prompt in the call tab once the window closes', ({ prompt, open }) => {
            const store = createStore();
            store.dispatch(pictureInPictureWindowOpened());
            store.dispatch(setPictureInPictureWindowInUse(true));
            store.dispatch(open());

            store.dispatch(pictureInPictureWindowClosed());
            store.dispatch(setPictureInPictureWindowInUse(true));

            expect(showsInWindow(store, prompt)).toBe(false);
        });
    });
});
