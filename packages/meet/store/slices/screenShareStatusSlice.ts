import type { PayloadAction, ThunkAction, UnknownAction } from '@reduxjs/toolkit';
import { createSlice } from '@reduxjs/toolkit';

import type { ProtonThunkArguments } from '@proton/redux-shared-store-types/interface';

import type { MeetState } from '../rootReducer';
import { selectParticipantName } from './participants/participantsSlice';

interface LocalCapture {
    trackId: string;
    isTab: boolean;
}

export interface ScreenShareStatusState {
    participantScreenSharingIdentity: string | null;
    lastLocalTrackId: string | null;
    localPreview: 'alwaysVisible' | 'visible' | 'hidden';
}

export const initialState: ScreenShareStatusState = {
    participantScreenSharingIdentity: null,
    lastLocalTrackId: null,
    localPreview: 'hidden',
};

const slice = createSlice({
    name: 'screenShareStatus',
    initialState,
    reducers: {
        setParticipantScreenShare: (state, action: PayloadAction<string | null>) => {
            state.participantScreenSharingIdentity = action.payload;
        },
        setLocalCapture: (state, action: PayloadAction<LocalCapture>) => {
            state.lastLocalTrackId = action.payload.trackId;
            state.localPreview = action.payload.isTab ? 'alwaysVisible' : 'hidden';
        },
        toggleLocalScreenSharePreview: (state) => {
            if (state.localPreview !== 'alwaysVisible') {
                state.localPreview = state.localPreview === 'hidden' ? 'visible' : 'hidden';
            }
        },
        resetScreenShareStatus: () => initialState,
    },
});

export const updateParticipantScreenShare =
    (
        participantIdentity: string | null,
        localCapture: LocalCapture | undefined
    ): ThunkAction<void, MeetState, ProtonThunkArguments, UnknownAction> =>
    (dispatch, getState) => {
        const { participantScreenSharingIdentity, lastLocalTrackId } = getState().screenShareStatus;
        if (localCapture && localCapture.trackId !== lastLocalTrackId) {
            dispatch(slice.actions.setLocalCapture(localCapture));
        }
        if (participantScreenSharingIdentity !== participantIdentity) {
            dispatch(slice.actions.setParticipantScreenShare(participantIdentity));
        }
    };

export const selectIsLocalScreenShare = (state: MeetState) =>
    state.screenShareStatus.participantScreenSharingIdentity !== null &&
    state.screenShareStatus.participantScreenSharingIdentity === state.participants.localParticipantIdentity;
export const selectIsLocalScreenSharePreviewHidden = (state: MeetState) =>
    selectIsLocalScreenShare(state) && state.screenShareStatus.localPreview === 'hidden';
export const selectCanToggleLocalScreenSharePreview = (state: MeetState) =>
    selectIsLocalScreenShare(state) && state.screenShareStatus.localPreview !== 'alwaysVisible';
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
