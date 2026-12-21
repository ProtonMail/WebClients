import type { PayloadAction, ThunkAction, UnknownAction } from '@reduxjs/toolkit';
import { createSlice } from '@reduxjs/toolkit';

import type { ProtonThunkArguments } from '@proton/redux-shared-store-types/interface';

import type { MeetState } from '../rootReducer';
import { selectParticipantName } from './participants/participantsSlice';

export interface ScreenShareStatusState {
    participantScreenSharingIdentity: string | null;
    isLocalPreviewVisible: boolean;
}

export const initialState: ScreenShareStatusState = {
    participantScreenSharingIdentity: null,
    isLocalPreviewVisible: false,
};

const slice = createSlice({
    name: 'screenShareStatus',
    initialState,
    reducers: {
        setParticipantScreenShare: (state, action: PayloadAction<string | null>) => {
            state.participantScreenSharingIdentity = action.payload;
            state.isLocalPreviewVisible = false;
        },
        toggleLocalScreenSharePreview: (state) => {
            state.isLocalPreviewVisible = !state.isLocalPreviewVisible;
        },
        resetScreenShareStatus: () => initialState,
    },
});

export const updateParticipantScreenShare =
    (participantIdentity: string | null): ThunkAction<void, MeetState, ProtonThunkArguments, UnknownAction> =>
    (dispatch, getState) => {
        if (getState().screenShareStatus.participantScreenSharingIdentity === participantIdentity) {
            return;
        }

        dispatch(slice.actions.setParticipantScreenShare(participantIdentity));
    };

export const selectIsLocalScreenShare = (state: MeetState) =>
    state.screenShareStatus.participantScreenSharingIdentity !== null &&
    state.screenShareStatus.participantScreenSharingIdentity === state.participants.localParticipantIdentity;
export const selectIsLocalScreenSharePreviewHidden = (state: MeetState) =>
    selectIsLocalScreenShare(state) && !state.screenShareStatus.isLocalPreviewVisible;
export const selectIsScreenShare = (state: MeetState) => !!state.screenShareStatus.participantScreenSharingIdentity;
export const selectScreenSharingParticipantIdentity = (state: MeetState) =>
    state.screenShareStatus.participantScreenSharingIdentity;
export const selectIsParticipantScreenSharing = (meetState: MeetState, participantIdentity: string) =>
    meetState.screenShareStatus.participantScreenSharingIdentity === participantIdentity;
export const selectScreenSharingParticipantName = (state: MeetState) =>
    state.screenShareStatus.participantScreenSharingIdentity
        ? selectParticipantName(state, state.screenShareStatus.participantScreenSharingIdentity)
        : '';

export const { setParticipantScreenShare, toggleLocalScreenSharePreview, resetScreenShareStatus } = slice.actions;

export const screenShareStatusReducer = { screenShareStatus: slice.reducer };
