import type { PayloadAction } from '@reduxjs/toolkit';
import { createSlice } from '@reduxjs/toolkit';

import type { MeetState } from '../rootReducer';
import { selectIsScreenShare, setParticipantScreenShare } from './screenShareStatusSlice';
import { closeWhiteboard, openWhiteboard } from './whiteboardSlice';

export enum ParticipantsLayouts {
    Gallery = 'Gallery',
    Speaker = 'Speaker',
}

export enum SpotlightSources {
    ActiveSpeaker = 'ActiveSpeaker',
    ScreenShare = 'ScreenShare',
    Whiteboard = 'Whiteboard',
}

interface LayoutState {
    participantsLayout: ParticipantsLayouts;
    spotlightSource: SpotlightSources;
    layoutBeforeScreenShare: ParticipantsLayouts | null;
    layoutBeforeWhiteboard: ParticipantsLayouts | null;
    participantSideBarOpen: boolean;
    isWhiteboardOpen: boolean;
}

const initialState: LayoutState = {
    participantsLayout: ParticipantsLayouts.Gallery,
    spotlightSource: SpotlightSources.ActiveSpeaker,
    layoutBeforeScreenShare: null,
    layoutBeforeWhiteboard: null,
    participantSideBarOpen: true,
    isWhiteboardOpen: false,
};

const slice = createSlice({
    name: 'layout',
    initialState,
    reducers: {
        setParticipantsLayout: (state, action: PayloadAction<ParticipantsLayouts>) => {
            state.participantsLayout = action.payload;
            state.layoutBeforeScreenShare = null;
            state.layoutBeforeWhiteboard = null;
        },
        setSpotlightSource: (state, action: PayloadAction<SpotlightSources>) => {
            if (action.payload === SpotlightSources.Whiteboard) {
                state.layoutBeforeWhiteboard ??= state.layoutBeforeScreenShare ?? state.participantsLayout;
            }
            state.spotlightSource = action.payload;
            state.participantsLayout = ParticipantsLayouts.Speaker;
            state.layoutBeforeScreenShare = null;
        },
        toggleParticipantSideBar: (state) => {
            state.participantSideBarOpen = !state.participantSideBarOpen;
        },
        resetLayout: () => initialState,
    },
    extraReducers: (builder) => {
        builder.addCase(setParticipantScreenShare, (state, action) => {
            if (action.payload) {
                if (!state.layoutBeforeScreenShare) {
                    state.layoutBeforeScreenShare = state.participantsLayout;
                }

                state.participantsLayout = ParticipantsLayouts.Speaker;
                state.spotlightSource = SpotlightSources.ScreenShare;
                return;
            }

            if (state.isWhiteboardOpen) {
                state.layoutBeforeWhiteboard ??= state.layoutBeforeScreenShare;
                state.spotlightSource = SpotlightSources.Whiteboard;
            } else {
                state.spotlightSource = SpotlightSources.ActiveSpeaker;
                state.participantsLayout = state.layoutBeforeScreenShare ?? state.participantsLayout;
            }

            state.layoutBeforeScreenShare = null;
        });
        builder.addCase(openWhiteboard, (state) => {
            state.isWhiteboardOpen = true;
            state.layoutBeforeWhiteboard = state.layoutBeforeScreenShare ?? state.participantsLayout;
            state.spotlightSource = SpotlightSources.Whiteboard;
            state.participantsLayout = ParticipantsLayouts.Speaker;
        });
        builder.addCase(closeWhiteboard, (state) => {
            state.isWhiteboardOpen = false;

            if (state.spotlightSource === SpotlightSources.Whiteboard) {
                state.spotlightSource = SpotlightSources.ActiveSpeaker;

                if (state.layoutBeforeWhiteboard) {
                    state.participantsLayout = state.layoutBeforeWhiteboard;
                }
            }

            state.layoutBeforeWhiteboard = null;
        });
    },
});

export const { setParticipantsLayout, setSpotlightSource, toggleParticipantSideBar, resetLayout } = slice.actions;

export const selectParticipantsLayout = (state: MeetState) => state.layout.participantsLayout;
export const selectSpotlightSource = (state: MeetState) => state.layout.spotlightSource;
export const selectParticipantSideBarOpen = (state: MeetState) => state.layout.participantSideBarOpen;
export const selectIsSpotlightLayout = (state: MeetState) =>
    state.layout.participantsLayout === ParticipantsLayouts.Speaker;
export const selectIsWhiteboardShown = (state: MeetState) =>
    selectIsSpotlightLayout(state) && state.layout.spotlightSource === SpotlightSources.Whiteboard;

/** Both the sidebar render and its page size read this, otherwise the extra tile overflows the slots. */
export const selectShowsScreenShareInSidebar = (state: MeetState) =>
    selectIsSpotlightLayout(state) &&
    state.layout.spotlightSource === SpotlightSources.ActiveSpeaker &&
    selectIsScreenShare(state);

export const layoutReducer = { layout: slice.reducer };
