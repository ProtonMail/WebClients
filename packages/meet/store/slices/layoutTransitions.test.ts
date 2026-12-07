import type { UnknownAction } from '@reduxjs/toolkit';
import { combineReducers } from '@reduxjs/toolkit';
import { describe, expect, it } from 'vitest';

import type { MeetState } from '../rootReducer';
import {
    ParticipantsLayouts,
    SpotlightSources,
    layoutReducer,
    selectIsWhiteboardShown,
    setParticipantsLayout,
    setSpotlightSource,
} from './layoutSlice';
import { screenShareStatusReducer, setParticipantScreenShare } from './screenShareStatusSlice';
import { MeetingSideBars, toggleSideBarState, uiStateReducer } from './uiStateSlice';
import { closeWhiteboard, openWhiteboard, whiteboardReducer } from './whiteboardSlice';

const reduce = combineReducers({
    ...layoutReducer,
    ...screenShareStatusReducer,
    ...whiteboardReducer,
    ...uiStateReducer,
});

type World = ReturnType<typeof reduce>;

const play = (world: World, actions: UnknownAction[]) => actions.reduce(reduce, world);

const isBoardOpen = (world: World) => world.whiteboard.isOpen;
const isSharing = (world: World) => world.screenShareStatus.participantScreenSharingIdentity !== null;
const isBoardShown = (world: World) => selectIsWhiteboardShown(world as unknown as MeetState);
const isShortcutsPanelOpen = (world: World) => world.uiState.sideBarState[MeetingSideBars.WhiteboardShortcuts];

const GALLERY = 'Gallery';
type Stage = SpotlightSources | typeof GALLERY;

/** What people see: the gallery, or the speaker layout with this on stage. */
const stageOf = (world: World): Stage =>
    world.layout.participantsLayout === ParticipantsLayouts.Gallery ? GALLERY : world.layout.spotlightSource;

const startingLayouts = {
    [ParticipantsLayouts.Gallery]: { actions: [], stage: GALLERY },
    [ParticipantsLayouts.Speaker]: {
        actions: [setSpotlightSource(SpotlightSources.ActiveSpeaker)],
        stage: SpotlightSources.ActiveSpeaker,
    },
} satisfies Record<ParticipantsLayouts, { actions: UnknownAction[]; stage: Stage }>;

const states = {
    nothing: [],
    presentation: [setParticipantScreenShare('A')],
    board: [openWhiteboard()],
    boardDuringPresentation: [openWhiteboard(), setParticipantScreenShare('A')],
    boardOffStage: [openWhiteboard(), setSpotlightSource(SpotlightSources.ActiveSpeaker)],
    presentationViewedFromBoard: [
        openWhiteboard(),
        setParticipantScreenShare('A'),
        setSpotlightSource(SpotlightSources.ScreenShare),
    ],
} satisfies Record<string, UnknownAction[]>;

/** Each event, and whether the UI offers it in a state. */
const events = {
    openWhiteboard: { action: openWhiteboard(), offered: (world: World) => !isBoardOpen(world) },
    closeWhiteboard: { action: closeWhiteboard(), offered: isBoardOpen },
    shareStarts: { action: setParticipantScreenShare('A'), offered: (world: World) => !isSharing(world) },
    handOff: { action: setParticipantScreenShare('B'), offered: isSharing },
    shareStops: { action: setParticipantScreenShare(null), offered: isSharing },
    viewPresentation: { action: setSpotlightSource(SpotlightSources.ScreenShare), offered: isSharing },
    viewWhiteboard: { action: setSpotlightSource(SpotlightSources.Whiteboard), offered: isBoardOpen },
    viewActiveSpeaker: { action: setSpotlightSource(SpotlightSources.ActiveSpeaker), offered: () => true },
    pickGallery: { action: setParticipantsLayout(ParticipantsLayouts.Gallery), offered: () => true },
};

type StateName = keyof typeof states;
type EventName = keyof typeof events;

/** Stands for the starting layout's stage, or the starting layout once everything ended. */
const START = 'start';

const { ActiveSpeaker, ScreenShare, Whiteboard } = SpotlightSources;
const { Gallery, Speaker } = ParticipantsLayouts;

/** [state, event, stage right after the event, layout once the board is closed and the presentation is over] */
const table: [StateName, EventName, Stage | typeof START, ParticipantsLayouts | typeof START][] = [
    ['nothing', 'openWhiteboard', Whiteboard, START],
    ['nothing', 'shareStarts', ScreenShare, START],
    ['nothing', 'viewActiveSpeaker', ActiveSpeaker, Speaker],
    ['nothing', 'pickGallery', GALLERY, Gallery],

    ['presentation', 'openWhiteboard', Whiteboard, START],
    ['presentation', 'handOff', ScreenShare, START],
    ['presentation', 'shareStops', START, START],
    ['presentation', 'viewPresentation', ScreenShare, START],
    ['presentation', 'viewActiveSpeaker', ActiveSpeaker, Speaker],
    ['presentation', 'pickGallery', GALLERY, Gallery],

    ['board', 'closeWhiteboard', START, START],
    ['board', 'shareStarts', Whiteboard, START],
    ['board', 'viewWhiteboard', Whiteboard, START],
    ['board', 'viewActiveSpeaker', ActiveSpeaker, Speaker],
    ['board', 'pickGallery', GALLERY, Gallery],

    ['boardDuringPresentation', 'closeWhiteboard', ScreenShare, START],
    ['boardDuringPresentation', 'handOff', Whiteboard, START],
    ['boardDuringPresentation', 'shareStops', Whiteboard, START],
    ['boardDuringPresentation', 'viewPresentation', ScreenShare, START],
    ['boardDuringPresentation', 'viewWhiteboard', Whiteboard, START],
    ['boardDuringPresentation', 'viewActiveSpeaker', ActiveSpeaker, Speaker],
    ['boardDuringPresentation', 'pickGallery', GALLERY, Gallery],

    ['boardOffStage', 'closeWhiteboard', ActiveSpeaker, Speaker],
    ['boardOffStage', 'shareStarts', ScreenShare, START],
    ['boardOffStage', 'viewWhiteboard', Whiteboard, START],
    ['boardOffStage', 'viewActiveSpeaker', ActiveSpeaker, Speaker],
    ['boardOffStage', 'pickGallery', GALLERY, Gallery],

    ['presentationViewedFromBoard', 'closeWhiteboard', ScreenShare, START],
    ['presentationViewedFromBoard', 'handOff', ScreenShare, START],
    ['presentationViewedFromBoard', 'shareStops', Whiteboard, START],
    ['presentationViewedFromBoard', 'viewPresentation', ScreenShare, START],
    ['presentationViewedFromBoard', 'viewWhiteboard', Whiteboard, START],
    ['presentationViewedFromBoard', 'viewActiveSpeaker', ActiveSpeaker, Speaker],
    ['presentationViewedFromBoard', 'pickGallery', GALLERY, Gallery],
];

const initialWorld = reduce(undefined, { type: 'init' });

/** The state, with the keyboard shortcuts panel opened when the board is on stage, as its Help button allows. */
const reach = (startingLayout: ParticipantsLayouts, state: StateName) => {
    const world = play(initialWorld, [...startingLayouts[startingLayout].actions, ...states[state]]);

    return isBoardShown(world) ? reduce(world, toggleSideBarState(MeetingSideBars.WhiteboardShortcuts)) : world;
};

const endEverything = (world: World, boardClosesFirst: boolean) => {
    const closeBoard = isBoardOpen(world) ? [closeWhiteboard()] : [];
    const stopShare = isSharing(world) ? [setParticipantScreenShare(null)] : [];

    return play(world, boardClosesFirst ? [...closeBoard, ...stopShare] : [...stopShare, ...closeBoard]);
};

describe('layout transitions: board and presentation on the stage', () => {
    describe.each(Object.values(ParticipantsLayouts))('starting in %s', (startingLayout) => {
        it.each(table)('%s, then %s: stage %s, and once everything ends %s', (state, event, stage, endLayout) => {
            const before = reach(startingLayout, state);
            const after = reduce(before, events[event].action);

            expect(stageOf(after)).toBe(stage === START ? startingLayouts[startingLayout].stage : stage);
            expect(isShortcutsPanelOpen(after)).toBe(isBoardShown(before) && isBoardShown(after));

            for (const boardClosesFirst of [true, false]) {
                const ended = endEverything(after, boardClosesFirst);

                expect(ended.layout.spotlightSource).toBe(ActiveSpeaker);
                expect(ended.layout.participantsLayout).toBe(endLayout === START ? startingLayout : endLayout);
                expect(play(ended, [setParticipantScreenShare('C'), setParticipantScreenShare(null)]).layout).toEqual(
                    ended.layout
                );
            }
        });
    });

    it('has a row for every event the UI offers in every state', () => {
        const offered = Object.keys(states).flatMap((state) => {
            const world = reach(Gallery, state as StateName);
            return Object.entries(events)
                .filter(([, { offered }]) => offered(world))
                .map(([event]) => `${state} ${event}`);
        });

        expect(table.map(([state, event]) => `${state} ${event}`).sort()).toEqual(offered.sort());
    });
});
