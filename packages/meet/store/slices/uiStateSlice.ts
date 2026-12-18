import type { PayloadAction, UnknownAction } from '@reduxjs/toolkit';
import { createSlice } from '@reduxjs/toolkit';

import type { MeetState } from '../rootReducer';
import { currentBreakoutRoomChanged } from './breakoutRoomsSlice';
import { roomJoined } from './connectionSlice';
import { showPermissionsModal } from './deviceManagementSlice';
import { PermissionsModalType } from './deviceManagementSlice/types';
import { ParticipantsLayouts, SpotlightSources, setParticipantsLayout, setSpotlightSource } from './layoutSlice';
import { closeWhiteboard } from './whiteboardSlice';

export enum MeetingSideBars {
    Participants = 'Participants',
    AssignHost = 'AssignHost',
    Settings = 'Settings',
    Chat = 'Chat',
    MeetingDetails = 'MeetingDetails',
    Backgrounds = 'Backgrounds',
    WhiteboardShortcuts = 'WhiteboardShortcuts',
    BreakoutRooms = 'BreakoutRooms',
}

export enum PopUpControls {
    Microphone = 'Microphone',
    Camera = 'Camera',
    LeaveMeetingParticipant = 'LeaveMeetingParticipant',
    LeaveMeeting = 'LeaveMeeting',
    EndMeeting = 'EndMeeting',
    ScreenShareLeaveWarning = 'ScreenShareLeaveWarning',
}

export enum PermissionPromptStatus {
    CAMERA = 'CAMERA',
    MICROPHONE = 'MICROPHONE',
    CLOSED = 'CLOSED',
}

export type JoinError =
    | 'joinFailed'
    | 'startFailed'
    | 'meetingOutdated'
    | 'deviceClock'
    | 'wrongPassword'
    | 'connectionOffline'
    | 'connectionServiceUnreachable'
    | 'connectionMediaBlocked'
    | 'meetingNotAllowed'
    | 'meetingLocked'
    | 'webRtcUnsupported';

enum ParticipantListTabs {
    WaitingRoom = 0,
    AllParticipants = 1,
}

export interface ParticipantCountMismatch {
    since: number;
    isHostInCall: boolean;
}

interface UIState {
    meetingReadyPopupOpen: boolean;
    showDuration: boolean;
    sideBarState: {
        [MeetingSideBars.Participants]: boolean;
        [MeetingSideBars.AssignHost]: boolean;
        [MeetingSideBars.Settings]: boolean;
        [MeetingSideBars.Chat]: boolean;
        [MeetingSideBars.MeetingDetails]: boolean;
        [MeetingSideBars.Backgrounds]: boolean;
        [MeetingSideBars.WhiteboardShortcuts]: boolean;
        [MeetingSideBars.BreakoutRooms]: boolean;
    };
    popupState: Record<PopUpControls, boolean>;
    permissionPromptStatus: PermissionPromptStatus;
    noDeviceDetected: PermissionPromptStatus;
    participantListTab: ParticipantListTabs;
    chatFocusedMessageId: string | null;
    participantCountMismatch: ParticipantCountMismatch | null;
    participantCountMismatchBannerDismissed: boolean;
    transcriptionEnabled: boolean;
    joinError: JoinError | null;
    /**
     * The Document picture-in-picture window while it is open, null while it is closed. `inUse` is whether the
     * user last pointed, typed or clicked in it rather than the call tab; `promptsInWindow` holds, per prompt,
     * its value when that prompt last opened, so each prompt stays in the window it opened in.
     */
    pictureInPictureWindow: {
        chatOpen: boolean;
        inUse: boolean;
        promptsInWindow: Record<PictureInPictureWindowPrompt, boolean>;
    } | null;
    screenShareWarningEndsMeeting: boolean;
}

type PictureInPictureWindowPrompt = 'permissionRequest' | 'noDevice' | 'permissionsModal';

const initialState: UIState = {
    meetingReadyPopupOpen: false,
    showDuration: true,
    sideBarState: {
        [MeetingSideBars.Participants]: false,
        [MeetingSideBars.AssignHost]: false,
        [MeetingSideBars.Settings]: false,
        [MeetingSideBars.Chat]: false,
        [MeetingSideBars.MeetingDetails]: false,
        [MeetingSideBars.Backgrounds]: false,
        [MeetingSideBars.WhiteboardShortcuts]: false,
        [MeetingSideBars.BreakoutRooms]: false,
    },
    popupState: {
        [PopUpControls.Microphone]: false,
        [PopUpControls.Camera]: false,
        [PopUpControls.LeaveMeeting]: false,
        [PopUpControls.LeaveMeetingParticipant]: false,
        [PopUpControls.ScreenShareLeaveWarning]: false,
        [PopUpControls.EndMeeting]: false,
    },
    permissionPromptStatus: PermissionPromptStatus.CLOSED,
    noDeviceDetected: PermissionPromptStatus.CLOSED,
    participantListTab: ParticipantListTabs.AllParticipants,
    chatFocusedMessageId: null,
    participantCountMismatch: null,
    participantCountMismatchBannerDismissed: false,
    transcriptionEnabled: false,
    joinError: null,
    pictureInPictureWindow: null,
    screenShareWarningEndsMeeting: false,
};

const placePrompt = (state: UIState, prompt: PictureInPictureWindowPrompt) => {
    if (state.pictureInPictureWindow) {
        state.pictureInPictureWindow.promptsInWindow[prompt] = state.pictureInPictureWindow.inUse;
    }
};

const takesWhiteboardOffStage = (action: UnknownAction) =>
    closeWhiteboard.match(action) ||
    (setSpotlightSource.match(action) && action.payload !== SpotlightSources.Whiteboard) ||
    (setParticipantsLayout.match(action) && action.payload === ParticipantsLayouts.Gallery);

const slice = createSlice({
    name: 'uiState',
    initialState,
    reducers: {
        toggleShowDuration: (state) => {
            state.showDuration = !state.showDuration;
        },
        setMeetingReadyPopupOpen: (state, action: PayloadAction<boolean>) => {
            state.meetingReadyPopupOpen = action.payload;
        },
        toggleSideBarState: (state, action: PayloadAction<MeetingSideBars>) => {
            const sidebar = action.payload;
            const wasOpen = state.sideBarState[sidebar];

            Object.keys(state.sideBarState).forEach((key) => {
                state.sideBarState[key as MeetingSideBars] = false;
            });

            state.sideBarState[sidebar] = !wasOpen;
            state.chatFocusedMessageId = null;
        },
        openChatAtMessage: (state, action: PayloadAction<string>) => {
            Object.keys(state.sideBarState).forEach((key) => {
                state.sideBarState[key as MeetingSideBars] = false;
            });

            state.sideBarState[MeetingSideBars.Chat] = true;
            state.chatFocusedMessageId = action.payload;
        },
        clearChatFocusedMessage: (state) => {
            state.chatFocusedMessageId = null;
        },
        openSideBar: (state, action: PayloadAction<MeetingSideBars>) => {
            Object.keys(state.sideBarState).forEach((key) => {
                state.sideBarState[key as MeetingSideBars] = false;
            });

            state.sideBarState[action.payload] = true;
        },
        closeSideBar: (state, action: PayloadAction<MeetingSideBars>) => {
            state.sideBarState[action.payload] = false;
        },
        closeAllSideBars: (state) => {
            Object.keys(state.sideBarState).forEach((key) => {
                state.sideBarState[key as MeetingSideBars] = false;
            });
        },
        togglePopupState: (state, action: PayloadAction<PopUpControls>) => {
            const popup = action.payload;
            const wasOpen = state.popupState[popup];

            Object.keys(state.popupState).forEach((key) => {
                state.popupState[key as PopUpControls] = false;
            });

            state.popupState[popup] = !wasOpen;
        },
        setPopupStateValue: (state, action: PayloadAction<{ popup: PopUpControls; value: boolean }>) => {
            const { popup, value } = action.payload;
            state.popupState[popup] = value;
        },
        closeAllPopups: (state) => {
            Object.keys(state.popupState).forEach((key) => {
                state.popupState[key as PopUpControls] = false;
            });
        },
        setPermissionPromptStatus: (state, action: PayloadAction<PermissionPromptStatus>) => {
            state.permissionPromptStatus = action.payload;
            if (action.payload !== PermissionPromptStatus.CLOSED) {
                placePrompt(state, 'permissionRequest');
            }
        },
        setNoDeviceDetected: (state, action: PayloadAction<PermissionPromptStatus>) => {
            state.noDeviceDetected = action.payload;
            if (action.payload !== PermissionPromptStatus.CLOSED) {
                placePrompt(state, 'noDevice');
            }
        },
        setParticipantListTab: (state, action: PayloadAction<ParticipantListTabs>) => {
            state.participantListTab = action.payload;
        },
        setParticipantCountMismatch: (state, action: PayloadAction<ParticipantCountMismatch | null>) => {
            state.participantCountMismatch = action.payload;
            // A dismissal only covers the mismatch it was made for, so a later one is surfaced again.
            state.participantCountMismatchBannerDismissed = false;
        },
        dismissParticipantCountMismatchBanner: (state) => {
            state.participantCountMismatchBannerDismissed = true;
        },
        toggleTranscription: (state) => {
            state.transcriptionEnabled = !state.transcriptionEnabled;
        },
        openWaitingRoomSideBar: (state) => {
            Object.keys(state.sideBarState).forEach((key) => {
                state.sideBarState[key as MeetingSideBars] = false;
            });
            state.sideBarState[MeetingSideBars.Participants] = true;
            state.participantListTab = ParticipantListTabs.WaitingRoom;
        },
        setJoinError: (state, action: PayloadAction<JoinError | null>) => {
            state.joinError = action.payload;
        },
        pictureInPictureWindowOpened: (state) => {
            state.pictureInPictureWindow = {
                chatOpen: false,
                inUse: false,
                promptsInWindow: { permissionRequest: false, noDevice: false, permissionsModal: false },
            };
        },
        pictureInPictureWindowClosed: (state) => {
            state.pictureInPictureWindow = null;
        },
        setPictureInPictureChatOpen: (state, action: PayloadAction<boolean>) => {
            if (state.pictureInPictureWindow) {
                state.pictureInPictureWindow.chatOpen = action.payload;
            }
        },
        setScreenShareWarningEndsMeeting: (state, action: PayloadAction<boolean>) => {
            state.screenShareWarningEndsMeeting = action.payload;
        },
        setPictureInPictureWindowInUse: (state, action: PayloadAction<boolean>) => {
            if (state.pictureInPictureWindow) {
                state.pictureInPictureWindow.inUse = action.payload;
            }
        },
        resetUiState: (state) => {
            state.meetingReadyPopupOpen = initialState.meetingReadyPopupOpen;
            state.showDuration = initialState.showDuration;
            state.sideBarState = initialState.sideBarState;
            state.popupState = initialState.popupState;
            state.permissionPromptStatus = initialState.permissionPromptStatus;
            state.noDeviceDetected = initialState.noDeviceDetected;
            state.participantListTab = initialState.participantListTab;
            state.chatFocusedMessageId = initialState.chatFocusedMessageId;
            state.participantCountMismatch = initialState.participantCountMismatch;
            state.participantCountMismatchBannerDismissed = initialState.participantCountMismatchBannerDismissed;
            state.transcriptionEnabled = initialState.transcriptionEnabled;
            state.screenShareWarningEndsMeeting = initialState.screenShareWarningEndsMeeting;
            // Not joinError: a failed join's room disconnect also resets the ui, and its modal must stay up
            // (resetMeetingState clears it on leave).
        },
    },
    extraReducers: (builder) => {
        builder.addCase(roomJoined, (state) => {
            state.joinError = null;
        });
        // The meeting can only be ended from the main room: entering a breakout room closes a confirmation to end it,
        // so it does not come back on return, and turns a screen share warning opened to end it into a leave one
        builder.addCase(currentBreakoutRoomChanged, (state, action) => {
            if (action.payload !== null) {
                state.popupState[PopUpControls.EndMeeting] = false;
                state.screenShareWarningEndsMeeting = false;
            }
        });
        builder.addCase(showPermissionsModal, (state, action) => {
            if (action.payload.modal !== PermissionsModalType.NONE) {
                placePrompt(state, 'permissionsModal');
            }
        });
        builder.addMatcher(takesWhiteboardOffStage, (state) => {
            state.sideBarState[MeetingSideBars.WhiteboardShortcuts] = false;
        });
    },
});

export const {
    setMeetingReadyPopupOpen,
    toggleShowDuration,
    toggleSideBarState,
    openChatAtMessage,
    clearChatFocusedMessage,
    setParticipantListTab,
    openSideBar,
    openWaitingRoomSideBar,
    togglePopupState,
    setPopupStateValue,
    setPermissionPromptStatus,
    setNoDeviceDetected,
    setParticipantCountMismatch,
    dismissParticipantCountMismatchBanner,
    toggleTranscription,
    setJoinError,
    setScreenShareWarningEndsMeeting,
    resetUiState,
    pictureInPictureWindowOpened,
    pictureInPictureWindowClosed,
    setPictureInPictureChatOpen,
    setPictureInPictureWindowInUse,
} = slice.actions;

// Selectors
export const selectMeetingReadyPopupOpen = (state: MeetState) => state.uiState.meetingReadyPopupOpen;
export const selectSideBarState = (state: MeetState) => state.uiState.sideBarState;
export const selectPopupState = (state: MeetState) => state.uiState.popupState;
export const selectPermissionPromptStatus = (state: MeetState) => state.uiState.permissionPromptStatus;
export const selectNoDeviceDetected = (state: MeetState) => state.uiState.noDeviceDetected;
export const selectShowDuration = (state: MeetState) => state.uiState.showDuration;
export const selectParticipantListTab = (state: MeetState) => state.uiState.participantListTab;
export const selectChatFocusedMessageId = (state: MeetState) => state.uiState.chatFocusedMessageId;
export const selectParticipantCountMismatch = (state: MeetState) => state.uiState.participantCountMismatch;
export const selectParticipantCountMismatchBannerDismissed = (state: MeetState) =>
    state.uiState.participantCountMismatchBannerDismissed;
export const selectTranscriptionEnabled = (state: MeetState) => state.uiState.transcriptionEnabled;
export const selectJoinError = (state: MeetState) => state.uiState.joinError;
export const selectScreenShareWarningEndsMeeting = (state: MeetState) => state.uiState.screenShareWarningEndsMeeting;
export const selectIsSideBarOpen = (state: MeetState) =>
    Object.values(state.uiState.sideBarState).some((value) => value);
export const selectShowsPromptInPictureInPictureWindow = (state: MeetState, prompt: PictureInPictureWindowPrompt) =>
    state.uiState.pictureInPictureWindow?.promptsInWindow[prompt] ?? false;
export const selectPictureInPictureChatOpen = (state: MeetState) =>
    state.uiState.pictureInPictureWindow?.chatOpen ?? false;
/** The chat the user sees: the picture-in-picture window's while it is open, the call's side bar otherwise. */
export const selectIsVisibleChatOpen = (state: MeetState) =>
    state.uiState.pictureInPictureWindow
        ? state.uiState.pictureInPictureWindow.chatOpen
        : state.uiState.sideBarState[MeetingSideBars.Chat];

export const uiStateReducer = { uiState: slice.reducer };
