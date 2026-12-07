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
    /** The layout from before the whiteboard or a presentation took the stage, kept while either is still there. */
    layoutToRestore: ParticipantsLayouts | null;
    participantSideBarOpen: boolean;
    isWhiteboardOpen: boolean;
    isScreenShareOn: boolean;
}

const isWhiteboardOnStage = (layout: LayoutState) =>
    layout.participantsLayout === ParticipantsLayouts.Speaker && layout.spotlightSource === SpotlightSources.Whiteboard;

const initialState: LayoutState = {
    participantsLayout: ParticipantsLayouts.Gallery,
    spotlightSource: SpotlightSources.ActiveSpeaker,
    layoutToRestore: null,
    participantSideBarOpen: true,
    isWhiteboardOpen: false,
    isScreenShareOn: false,
};

const putOnStage = (state: LayoutState, source: SpotlightSources) => {
    state.layoutToRestore ??= state.participantsLayout;
    state.spotlightSource = source;
    state.participantsLayout = ParticipantsLayouts.Speaker;
};

/** After the whiteboard closed or the presentation ended: the other one takes its place, or the earlier layout comes back. */
const leaveStage = (state: LayoutState, endedSource: SpotlightSources) => {
    const isEndedSourceOnStage = state.spotlightSource === endedSource;

    if (state.isWhiteboardOpen || state.isScreenShareOn) {
        if (isEndedSourceOnStage) {
            state.spotlightSource = state.isWhiteboardOpen ? SpotlightSources.Whiteboard : SpotlightSources.ScreenShare;
        }
        return;
    }

    if (isEndedSourceOnStage) {
        state.spotlightSource = SpotlightSources.ActiveSpeaker;
        state.participantsLayout = state.layoutToRestore ?? state.participantsLayout;
    }
    state.layoutToRestore = null;
};

const slice = createSlice({
    name: 'layout',
    initialState,
    reducers: {
        setParticipantsLayout: (state, action: PayloadAction<ParticipantsLayouts>) => {
            state.participantsLayout = action.payload;
            state.layoutToRestore = null;
        },
        setSpotlightSource: (state, action: PayloadAction<SpotlightSources>) => {
            if (action.payload === SpotlightSources.ActiveSpeaker) {
                state.spotlightSource = action.payload;
                state.participantsLayout = ParticipantsLayouts.Speaker;
                return;
            }

            putOnStage(state, action.payload);
        },
        toggleParticipantSideBar: (state) => {
            state.participantSideBarOpen = !state.participantSideBarOpen;
        },
        resetLayout: () => initialState,
    },
    extraReducers: (builder) => {
        builder.addCase(setParticipantScreenShare, (state, action) => {
            state.isScreenShareOn = action.payload !== null;

            if (!state.isScreenShareOn) {
                leaveStage(state, SpotlightSources.ScreenShare);
            } else if (!isWhiteboardOnStage(state)) {
                putOnStage(state, SpotlightSources.ScreenShare);
            }
        });
        builder.addCase(openWhiteboard, (state) => {
            state.isWhiteboardOpen = true;
            putOnStage(state, SpotlightSources.Whiteboard);
        });
        builder.addCase(closeWhiteboard, (state) => {
            state.isWhiteboardOpen = false;
            leaveStage(state, SpotlightSources.Whiteboard);
        });
    },
});

export const { setParticipantsLayout, setSpotlightSource, toggleParticipantSideBar, resetLayout } = slice.actions;

export const selectParticipantsLayout = (state: MeetState) => state.layout.participantsLayout;
export const selectSpotlightSource = (state: MeetState) => state.layout.spotlightSource;
export const selectParticipantSideBarOpen = (state: MeetState) => state.layout.participantSideBarOpen;
export const selectIsSpotlightLayout = (state: MeetState) =>
    state.layout.participantsLayout === ParticipantsLayouts.Speaker;
export const selectIsWhiteboardShown = (state: MeetState) => isWhiteboardOnStage(state.layout);

export type SwitchTileSource = SpotlightSources.ScreenShare | SpotlightSources.Whiteboard;

/** The one of the whiteboard and the presentation that is not on stage. The sidebar page size reads it too, like selectShowsScreenShareInSidebar. */
export const selectSwitchTileSource = (state: MeetState): SwitchTileSource | null => {
    if (!state.layout.isWhiteboardOpen || !selectIsScreenShare(state) || !selectIsSpotlightLayout(state)) {
        return null;
    }

    if (state.layout.spotlightSource === SpotlightSources.Whiteboard) {
        return SpotlightSources.ScreenShare;
    }

    if (state.layout.spotlightSource === SpotlightSources.ScreenShare) {
        return SpotlightSources.Whiteboard;
    }

    return null;
};

/** Both the sidebar render and its page size read this, otherwise the extra tile overflows the slots. */
export const selectShowsScreenShareInSidebar = (state: MeetState) =>
    selectIsSpotlightLayout(state) &&
    state.layout.spotlightSource === SpotlightSources.ActiveSpeaker &&
    selectIsScreenShare(state);

export const layoutReducer = { layout: slice.reducer };
